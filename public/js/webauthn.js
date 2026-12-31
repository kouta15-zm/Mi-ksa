// Verificación WebAuthn en el cliente para el bloqueo local (sin servidor).
// Pura: usa solo WebCrypto (crypto.subtle), así se prueba en Node (tests/webauthn.test.mjs).
//
// Límite: verificar en el propio navegador impide que otra persona abra la app en tu
// teléfono, pero no protege contra quien pueda modificar el código del navegador.
// La seguridad de los datos está en las reglas de Firestore.

const te = new TextEncoder();
const subtle = () => globalThis.crypto.subtle;

export function b64url(buf) {
  const bytes = new Uint8Array(buf instanceof ArrayBuffer ? buf : buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  let s = ""; for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export function desdeB64url(s) {
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
  return Uint8Array.from(b, c => c.charCodeAt(0));
}
const u8 = x => x instanceof Uint8Array ? x : new Uint8Array(x);
const iguales = (a, b) => { a = u8(a); b = u8(b); if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i]; return d === 0; };
export const sha256 = async data => new Uint8Array(await subtle().digest("SHA-256", data));
export const aleatorio = (n = 32) => globalThis.crypto.getRandomValues(new Uint8Array(n));

// ---------- CBOR mínimo (lo justo para attestationObject y claves COSE) ----------
export function cborDecodificar(bytes, pos = 0) {
  bytes = u8(bytes);
  const ini = bytes[pos++], mayor = ini >> 5, menor = ini & 31;
  let largo = menor;
  if (menor === 24) largo = bytes[pos++];
  else if (menor === 25) { largo = (bytes[pos] << 8) | bytes[pos + 1]; pos += 2; }
  else if (menor === 26) { largo = ((bytes[pos] << 24) >>> 0) + (bytes[pos + 1] << 16) + (bytes[pos + 2] << 8) + bytes[pos + 3]; pos += 4; }
  else if (menor === 27) { let v = 0; for (let i = 0; i < 8; i++) v = v * 256 + bytes[pos + i]; largo = v; pos += 8; }
  else if (menor > 27) throw new Error("CBOR no soportado");
  switch (mayor) {
    case 0: return [largo, pos];
    case 1: return [-1 - largo, pos];
    case 2: return [bytes.slice(pos, pos + largo), pos + largo];
    case 3: return [new TextDecoder().decode(bytes.slice(pos, pos + largo)), pos + largo];
    case 4: { const arr = []; for (let i = 0; i < largo; i++) { const [v, p] = cborDecodificar(bytes, pos); arr.push(v); pos = p; } return [arr, pos]; }
    case 5: { const m = new Map(); for (let i = 0; i < largo; i++) { const [k, p1] = cborDecodificar(bytes, pos); const [v, p2] = cborDecodificar(bytes, p1); m.set(k, v); pos = p2; } return [m, pos]; }
    case 7: return [menor === 20 ? false : menor === 21 ? true : null, pos];
    default: throw new Error("CBOR no soportado");
  }
}

// ---------- authenticatorData ----------
export function leerAuthData(ad) {
  ad = u8(ad);
  if (ad.length < 37) throw new Error("authData corto");
  const flags = ad[32];
  const r = {
    rpIdHash: ad.slice(0, 32), flags,
    up: !!(flags & 0x01), uv: !!(flags & 0x04), at: !!(flags & 0x40),
    signCount: ((ad[33] << 24) >>> 0) + (ad[34] << 16) + (ad[35] << 8) + ad[36]
  };
  if (r.at) {
    let p = 37 + 16;
    const largo = (ad[p] << 8) | ad[p + 1]; p += 2;
    r.credId = ad.slice(p, p + largo); p += largo;
    const [cose] = cborDecodificar(ad, p);
    r.cose = cose;
  }
  return r;
}

/** Clave COSE -> {jwk, alg} para WebCrypto. Solo ES256 (-7) y RS256 (-257). */
export function coseAJwk(cose) {
  const kty = cose.get(1), alg = cose.get(3);
  if (kty === 2 && alg === -7 && cose.get(-1) === 1) {
    return { alg: -7, jwk: { kty: "EC", crv: "P-256", x: b64url(cose.get(-2)), y: b64url(cose.get(-3)), ext: true } };
  }
  if (kty === 3 && alg === -257) {
    return { alg: -257, jwk: { kty: "RSA", n: b64url(cose.get(-1)), e: b64url(cose.get(-2)), alg: "RS256", ext: true } };
  }
  throw new Error("Algoritmo de clave no soportado");
}

/** Firma ECDSA en DER -> r||s de 64 bytes (formato que pide WebCrypto). */
export function derARaw(der) {
  der = u8(der);
  if (der[0] !== 0x30) throw new Error("Firma no es DER");
  let p = 2; if (der[1] & 0x80) p = 2 + (der[1] & 0x7f);
  const leerInt = () => {
    if (der[p++] !== 0x02) throw new Error("DER inválido");
    const largo = der[p++]; let v = der.slice(p, p + largo); p += largo;
    while (v.length > 32 && v[0] === 0) v = v.slice(1);
    if (v.length > 32) throw new Error("DER inválido");
    const out = new Uint8Array(32); out.set(v, 32 - v.length); return out;
  };
  const r = leerInt(), s = leerInt();
  const raw = new Uint8Array(64); raw.set(r, 0); raw.set(s, 32); return raw;
}

function revisarClientData(cdjBytes, tipo, challenge, origen) {
  let cd;
  try { cd = JSON.parse(new TextDecoder().decode(u8(cdjBytes))); } catch { throw new Error("clientDataJSON ilegible"); }
  if (cd.type !== tipo) throw new Error("Tipo de operación incorrecto");
  if (!iguales(te.encode(cd.challenge || ""), te.encode(b64url(challenge)))) throw new Error("El desafío no coincide");
  if (cd.origin !== origen) throw new Error("Origen incorrecto");
  return cd;
}

/** Revisa el registro y devuelve lo que se guarda en el teléfono: {credId, jwk, alg}. */
export async function verificarRegistro({ attestationObject, clientDataJSON, challenge, origen, rpId }) {
  revisarClientData(clientDataJSON, "webauthn.create", challenge, origen);
  const [att] = cborDecodificar(attestationObject);
  const ad = leerAuthData(att.get("authData"));
  if (!iguales(ad.rpIdHash, await sha256(te.encode(rpId)))) throw new Error("rpId no coincide");
  if (!ad.up || !ad.uv) throw new Error("Falta la verificación del usuario");
  if (!ad.at || !ad.cose) throw new Error("Sin clave pública");
  const { jwk, alg } = coseAJwk(ad.cose);
  await importar(jwk, alg); // valida que la clave sirva
  return { credId: b64url(ad.credId), jwk, alg, signCount: ad.signCount };
}

async function importar(jwk, alg) {
  if (alg === -7) return subtle().importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
  if (alg === -257) return subtle().importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  throw new Error("Algoritmo no soportado");
}

/** Comprueba un desbloqueo: desafío, origen, rpIdHash, UP+UV, contador y firma. Lanza error si algo falla. */
export async function verificarAsercion({ authenticatorData, clientDataJSON, signature, challenge, origen, rpId, jwk, alg, signCountAnterior = 0 }) {
  revisarClientData(clientDataJSON, "webauthn.get", challenge, origen);
  const ad = leerAuthData(authenticatorData);
  if (!iguales(ad.rpIdHash, await sha256(te.encode(rpId)))) throw new Error("rpId no coincide");
  if (!ad.up) throw new Error("Falta presencia del usuario");
  if (!ad.uv) throw new Error("Falta la verificación del usuario (huella, rostro o PIN)");
  if (signCountAnterior > 0 && ad.signCount !== 0 && ad.signCount <= signCountAnterior) throw new Error("Contador de firmas sospechoso");
  const hashCd = await sha256(u8(clientDataJSON));
  const datos = new Uint8Array(u8(authenticatorData).length + 32);
  datos.set(u8(authenticatorData), 0); datos.set(hashCd, u8(authenticatorData).length);
  const clave = await importar(jwk, alg);
  const ok = alg === -7
    ? await subtle().verify({ name: "ECDSA", hash: "SHA-256" }, clave, derARaw(signature), datos)
    : await subtle().verify({ name: "RSASSA-PKCS1-v1_5" }, clave, u8(signature), datos);
  if (!ok) throw new Error("Firma inválida");
  return { signCount: ad.signCount };
}
