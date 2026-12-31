// Bloqueo biométrico local con WebAuthn (autenticador del propio teléfono).
// La huella/rostro nunca sale del equipo. En localStorage de ESTE teléfono se guarda solo
// el id de la credencial y la clave pública (ningún dato del hogar ni contraseña), con clave "hogar:bloqueo:<uid>".
// rpId = location.hostname (en GitHub Pages: kouta15-zm.github.io). Si cambia el dominio, hay que activarlo de nuevo.
import { verificarRegistro, verificarAsercion, b64url, desdeB64url, aleatorio } from "./webauthn.js";

const CLAVE = uid => `hogar:bloqueo:${uid}`;
const RECHAZO = uid => `hogar:bloqueo-no-ofrecer:${uid}`;

export async function bloqueoDisponible() {
  try {
    return !!globalThis.PublicKeyCredential && window.isSecureContext &&
      await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch { return false; }
}

export function leerBloqueo(uid) {
  try {
    const d = JSON.parse(localStorage.getItem(CLAVE(uid)) || "null");
    return d && d.credId && d.jwk && d.rpId === location.hostname ? d : null;
  } catch { return null; }
}
export const bloqueoActivo = uid => !!leerBloqueo(uid);
export function borrarBloqueo(uid) { try { localStorage.removeItem(CLAVE(uid)); } catch { /* sin almacenamiento */ } }
export const ofrecerBloqueo = uid => { try { return !localStorage.getItem(RECHAZO(uid)); } catch { return false; } };
export function noOfrecerMas(uid) { try { localStorage.setItem(RECHAZO(uid), "1"); } catch { /* sin almacenamiento */ } }

export async function activarBloqueo(uid, nombre) {
  const challenge = aleatorio(32);
  const cred = await navigator.credentials.create({ publicKey: {
    rp: { name: "Hogar", id: location.hostname },
    user: { id: aleatorio(16), name: nombre || "Hogar", displayName: nombre || "Hogar" },
    challenge,
    pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
    authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "discouraged", requireResidentKey: false },
    attestation: "none",
    timeout: 60000
  } });
  if (!cred) throw new Error("No se creó la credencial.");
  const datos = await verificarRegistro({
    attestationObject: new Uint8Array(cred.response.attestationObject),
    clientDataJSON: new Uint8Array(cred.response.clientDataJSON),
    challenge, origen: location.origin, rpId: location.hostname
  });
  if (datos.credId !== b64url(cred.rawId)) throw new Error("Credencial inconsistente.");
  localStorage.setItem(CLAVE(uid), JSON.stringify({ ...datos, rpId: location.hostname, creado: Date.now() }));
}

/** Pide huella/rostro/PIN con un desafío nuevo y verifica firma, UV, rpIdHash y challenge. */
export async function desbloquear(uid) {
  const g = leerBloqueo(uid);
  if (!g) throw new Error("Este teléfono no tiene bloqueo registrado.");
  const challenge = aleatorio(32);
  const a = await navigator.credentials.get({ publicKey: {
    challenge, rpId: g.rpId, userVerification: "required", timeout: 60000,
    allowCredentials: [{ type: "public-key", id: desdeB64url(g.credId), transports: ["internal", "hybrid"] }]
  } });
  if (!a || b64url(a.rawId) !== g.credId) throw new Error("Credencial desconocida.");
  const r = await verificarAsercion({
    authenticatorData: new Uint8Array(a.response.authenticatorData),
    clientDataJSON: new Uint8Array(a.response.clientDataJSON),
    signature: new Uint8Array(a.response.signature),
    challenge, origen: location.origin, rpId: g.rpId, jwk: g.jwk, alg: g.alg, signCountAnterior: g.signCount || 0
  });
  if (r.signCount) localStorage.setItem(CLAVE(uid), JSON.stringify({ ...g, signCount: r.signCount }));
  return true;
}
