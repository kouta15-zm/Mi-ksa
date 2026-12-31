// Membresía del hogar: dueño + como máximo un miembro que entra con un código.
// Las reglas de Firestore hacen cumplir todo esto en el servidor; aquí solo se arma la operación.
import { db, auth, doc, getDoc, setDoc, onSnapshot, serverTimestamp, writeBatch, Timestamp } from "./firebase.js";
import { DUENIO_UID, HORAS_CODIGO } from "./config.js";
import { b64url, aleatorio } from "./webauthn.js";
import { calendarIdValido } from "./calendario-logica.js";

export const refConfig = () => doc(db, "hogar", "config");
const refCodigo = c => doc(db, "hogar", "config", "codigos", c);
const yo = () => auth.currentUser?.uid;
const firma = () => ({ modificado: serverTimestamp(), modificadoPor: yo() });

export const duenioConfigurado = !DUENIO_UID.startsWith("PEGAR");
export const soyDuenio = () => !!yo() && yo() === DUENIO_UID;

/** Lee la configuración. Si soy el dueño y no existe, crea el hogar. Lanza permission-denied a terceros. */
export async function asegurarConfig(nombreSugerido) {
  const snap = await getDoc(refConfig());
  if (snap.exists()) return snap.data();
  if (!soyDuenio()) { const e = new Error("sin hogar"); e.code = "permission-denied"; throw e; }
  const datos = { duenio: DUENIO_UID, miembro: null, codigo: null, codigoExpira: null,
    nombres: { [DUENIO_UID]: limpiarNombre(nombreSugerido) || "Dueño" }, creado: serverTimestamp(), ...firma() };
  await setDoc(refConfig(), datos);
  return datos;
}

export function escucharConfig(alCambiar, alError) {
  return onSnapshot(refConfig(), s => alCambiar(s.exists() ? s.data({ serverTimestamps: "estimate" }) : null), alError);
}

export const limpiarNombre = n => String(n || "").replace(/\s+/g, " ").trim().slice(0, 40);

/** Código aleatorio de 32 bytes (43 caracteres), válido 48 h. Anula el anterior si había. */
export async function generarCodigo(config) {
  if (config.miembro) throw new Error("El hogar ya tiene su segundo integrante.");
  const codigo = b64url(aleatorio(32));
  const expira = Timestamp.fromMillis(Date.now() + HORAS_CODIGO * 3600e3 - 60e3);
  const lote = writeBatch(db);
  if (config.codigo) lote.update(refCodigo(config.codigo), { estado: "anulado" });
  lote.set(refCodigo(codigo), { estado: "vigente", creado: serverTimestamp(), expira });
  lote.update(refConfig(), { codigo, codigoExpira: expira, ...firma() });
  await lote.commit();
  return { codigo, expira };
}

export async function anularCodigo(config) {
  if (!config.codigo) return;
  const lote = writeBatch(db);
  lote.update(refCodigo(config.codigo), { estado: "anulado" });
  lote.update(refConfig(), { codigo: null, codigoExpira: null, ...firma() });
  await lote.commit();
}

/** El invitado se une con el código: se pone como miembro y marca el código como usado, todo junto. */
export async function unirse(codigo, nombre) {
  codigo = String(codigo || "").trim().replace(/^.*[?&]inv=/, "").replace(/[^A-Za-z0-9_-]/g, "");
  if (codigo.length < 32) { const e = new Error("código corto"); e.code = "codigo-invalido"; throw e; }
  const uid = yo();
  const lote = writeBatch(db);
  lote.update(refConfig(), { miembro: uid, codigo: null, codigoExpira: null, [`nombres.${uid}`]: limpiarNombre(nombre) || "Miembro", ...firma() });
  lote.update(refCodigo(codigo), { estado: "usado", usadoPor: uid, usadoEn: serverTimestamp() });
  await lote.commit();
}

export async function quitarMiembro(config) {
  const lote = writeBatch(db);
  const cambios = { miembro: null, codigo: null, codigoExpira: null, ...firma() };
  if (config.codigo) lote.update(refCodigo(config.codigo), { estado: "anulado" });
  lote.update(refConfig(), cambios);
  await lote.commit();
}

export async function salirDelHogar() {
  const lote = writeBatch(db);
  lote.update(refConfig(), { miembro: null, ...firma() });
  await lote.commit();
}

export async function cambiarNombre(nombre) {
  const n = limpiarNombre(nombre);
  if (!n) throw new Error("Nombre vacío");
  const lote = writeBatch(db);
  lote.update(refConfig(), { [`nombres.${yo()}`]: n, ...firma() });
  await lote.commit();
}

/** Solo el dueño (lo exigen las reglas): guarda el calendario elegido, o null para quitarlo. */
export async function guardarCalendario(id) {
  if (id !== null && !calendarIdValido(id)) throw new Error("Ese calendario no es válido.");
  const lote = writeBatch(db);
  lote.update(refConfig(), { calendarId: id, ...firma() });
  await lote.commit();
}

export function enlaceInvitacion(codigo) {
  return `${location.origin}${location.pathname}?inv=${encodeURIComponent(codigo)}`;
}
