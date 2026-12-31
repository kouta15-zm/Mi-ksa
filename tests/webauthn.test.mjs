// Prueba la verificación del bloqueo biométrico con un "autenticador" simulado.
import { test } from "node:test";
import assert from "node:assert/strict";
import { verificarRegistro, verificarAsercion, b64url, sha256, aleatorio } from "../public/js/webauthn.js";

const te = new TextEncoder();
const ORIGEN = "https://hogar.web.app", RPID = "hogar.web.app";

// CBOR mínimo para armar los datos del autenticador simulado
function cbor(v) {
  const cab = (mayor, n) => n < 24 ? [mayor << 5 | n] : n < 256 ? [mayor << 5 | 24, n] : [mayor << 5 | 25, n >> 8, n & 255];
  if (typeof v === "number") return Uint8Array.from(v >= 0 ? cab(0, v) : cab(1, -1 - v));
  if (typeof v === "string") { const b = te.encode(v); return Uint8Array.from([...cab(3, b.length), ...b]); }
  if (v instanceof Uint8Array) return Uint8Array.from([...cab(2, v.length), ...v]);
  if (v instanceof Map) { const partes = [...cab(5, v.size)]; for (const [k, x] of v) partes.push(...cbor(k), ...cbor(x)); return Uint8Array.from(partes); }
  throw new Error("tipo");
}
const unir = (...xs) => { const t = new Uint8Array(xs.reduce((a, x) => a + x.length, 0)); let p = 0; for (const x of xs) { t.set(x, p); p += x.length; } return t; };
function rawADer(raw) {
  const int = b => { let i = 0; while (i < b.length - 1 && b[i] === 0) i++; b = b.slice(i); if (b[0] & 0x80) b = unir(Uint8Array.of(0), b); return unir(Uint8Array.of(2, b.length), b); };
  const cuerpo = unir(int(raw.slice(0, 32)), int(raw.slice(32)));
  return unir(Uint8Array.of(0x30, cuerpo.length), cuerpo);
}

async function autenticador(tipo) {
  const par = tipo === "ES256"
    ? await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])
    : await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: Uint8Array.of(1, 0, 1), hash: "SHA-256" }, true, ["sign", "verify"]);
  const jwk = await crypto.subtle.exportKey("jwk", par.publicKey);
  const d = s => Uint8Array.from(Buffer.from(s, "base64url"));
  const cose = tipo === "ES256"
    ? new Map([[1, 2], [3, -7], [-1, 1], [-2, d(jwk.x)], [-3, d(jwk.y)]])
    : new Map([[1, 3], [3, -257], [-1, d(jwk.n)], [-2, d(jwk.e)]]);
  const credId = aleatorio(16);
  const rpHash = await sha256(te.encode(RPID));
  let contador = 0;
  return {
    async crear(challenge) {
      const authData = unir(rpHash, Uint8Array.of(0x45), new Uint8Array(4), new Uint8Array(16), Uint8Array.of(0, 16), credId, cbor(cose));
      const attestationObject = cbor(new Map([["fmt", "none"], ["attStmt", new Map()], ["authData", authData]]));
      const clientDataJSON = te.encode(JSON.stringify({ type: "webauthn.create", challenge: b64url(challenge), origin: ORIGEN }));
      return { attestationObject, clientDataJSON };
    },
    async firmar(challenge, { flags = 0x05, origen = ORIGEN, rp = RPID } = {}) {
      contador++;
      const authenticatorData = unir(await sha256(te.encode(rp)), Uint8Array.of(flags), Uint8Array.of(0, 0, 0, contador));
      const clientDataJSON = te.encode(JSON.stringify({ type: "webauthn.get", challenge: b64url(challenge), origin: origen }));
      const datos = unir(authenticatorData, await sha256(clientDataJSON));
      const alg = tipo === "ES256" ? { name: "ECDSA", hash: "SHA-256" } : { name: "RSASSA-PKCS1-v1_5" };
      let sig = new Uint8Array(await crypto.subtle.sign(alg, par.privateKey, datos));
      if (tipo === "ES256") sig = rawADer(sig);
      return { authenticatorData, clientDataJSON, signature: sig };
    }
  };
}

for (const tipo of ["ES256", "RS256"]) {
  test(`${tipo}: registro y desbloqueo válidos`, async () => {
    const a = await autenticador(tipo);
    const c1 = aleatorio();
    const guardado = await verificarRegistro({ ...(await a.crear(c1)), challenge: c1, origen: ORIGEN, rpId: RPID });
    assert.equal(guardado.alg, tipo === "ES256" ? -7 : -257);
    const c2 = aleatorio();
    const r = await verificarAsercion({ ...(await a.firmar(c2)), challenge: c2, origen: ORIGEN, rpId: RPID, jwk: guardado.jwk, alg: guardado.alg });
    assert.equal(r.signCount, 1);
  });
}

test("rechaza desafío distinto, sin UV, otro rpId, otro origen, firma alterada y contador repetido", async () => {
  const a = await autenticador("ES256");
  const c1 = aleatorio();
  const g = await verificarRegistro({ ...(await a.crear(c1)), challenge: c1, origen: ORIGEN, rpId: RPID });
  const base = { origen: ORIGEN, rpId: RPID, jwk: g.jwk, alg: g.alg };
  const c = aleatorio();
  await assert.rejects(verificarAsercion({ ...(await a.firmar(c)), ...base, challenge: aleatorio() }), /desafío/);
  await assert.rejects(verificarAsercion({ ...(await a.firmar(c, { flags: 0x01 })), ...base, challenge: c }), /verificación/);
  await assert.rejects(verificarAsercion({ ...(await a.firmar(c, { rp: "otro.web.app" })), ...base, challenge: c }), /rpId/);
  await assert.rejects(verificarAsercion({ ...(await a.firmar(c, { origen: "https://malo.com" })), ...base, challenge: c }), /Origen/);
  const f = await a.firmar(c); f.authenticatorData = Uint8Array.from(f.authenticatorData); f.authenticatorData[36] ^= 0xff;
  await assert.rejects(verificarAsercion({ ...f, ...base, challenge: c }), /Firma/);
  const ok = await a.firmar(c);
  await assert.rejects(verificarAsercion({ ...ok, ...base, challenge: c, signCountAnterior: 99 }), /Contador/);
});

test("registro sin verificación de usuario se rechaza", async () => {
  const a = await autenticador("ES256");
  const c = aleatorio();
  const r = await a.crear(c);
  await assert.rejects(verificarRegistro({ ...r, challenge: c, origen: ORIGEN, rpId: "otro.app" }), /rpId/);
});
