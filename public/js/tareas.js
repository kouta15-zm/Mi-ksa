// Tareas e invitaciones en Firestore (hogar/datos/...), con registro de quién y cuándo.
import { db, auth, doc, collection, addDoc, updateDoc, deleteDoc, onSnapshot, query, where, orderBy, limit,
  serverTimestamp, runTransaction } from "./firebase.js";
import { datosSiguiente } from "./tareas-logica.js";

const col = nombre => collection(db, "hogar", "datos", nombre);
const yo = () => auth.currentUser.uid;
const alta = () => ({ creadoPor: yo(), modificadoPor: yo(), creado: serverTimestamp(), modificado: serverTimestamp() });
const cambio = () => ({ modificadoPor: yo(), modificado: serverTimestamp() });
const leer = s => s.docs.map(d => ({ id: d.id, ...d.data({ serverTimestamps: "estimate" }) }));

// ---------- Escuchas en tiempo real ----------
export function escucharTareas(alPendientes, alHechas, alError) {
  const u1 = onSnapshot(query(col("tareas"), where("hecha", "==", false)), s => alPendientes(leer(s)), alError);
  const u2 = onSnapshot(query(col("tareas"), orderBy("hechaEn", "desc"), limit(40)), s => alHechas(leer(s).filter(t => t.hecha)), alError);
  return () => { u1(); u2(); };
}
export function escucharInvitaciones(alCambiar, alError) {
  return onSnapshot(query(col("invitaciones"), orderBy("creado", "desc"), limit(100)), s => alCambiar(leer(s)), alError);
}

// ---------- Tareas ----------
const limpiarTarea = t => ({
  titulo: String(t.titulo || "").trim().slice(0, 140) || "Tarea",
  notas: String(t.notas || "").trim().slice(0, 1000),
  fecha: t.fecha,
  responsable: t.responsable || "ambos",
  repeticion: t.repeticion || "no",
  rota: !!t.rota && t.repeticion !== "no" && t.responsable !== "ambos",
  diaMes: t.repeticion === "mensual" ? (t.diaMes || +String(t.fecha).slice(8, 10)) : null
});

export async function crearTarea(t) {
  const ref = await addDoc(col("tareas"), { ...limpiarTarea(t), hecha: false, hechaPor: null, hechaEn: null, siguienteId: null, ...alta() });
  return ref.id;
}
export function editarTarea(id, t) { return updateDoc(doc(col("tareas"), id), { ...limpiarTarea(t), ...cambio() }); }
export function borrarTarea(id) { return deleteDoc(doc(col("tareas"), id)); }

/** Completar en transacción: si se repite, crea la siguiente (con rotación). Evita duplicados si ambos tocan a la vez. */
export async function completarTarea(id, { hoy, duenio, miembro }) {
  const ref = doc(col("tareas"), id);
  return runTransaction(db, async tx => {
    const s = await tx.get(ref);
    if (!s.exists()) throw new Error("La tarea ya no existe.");
    const t = s.data();
    if (t.hecha) return null;
    let siguienteId = null;
    const sig = datosSiguiente(t, { hoy, duenio, miembro, idAnterior: id });
    if (sig) {
      const nueva = doc(col("tareas"));
      siguienteId = nueva.id;
      tx.set(nueva, { ...sig, hechaPor: null, hechaEn: null, siguienteId: null, ...alta() });
    }
    tx.update(ref, { hecha: true, hechaPor: yo(), hechaEn: serverTimestamp(), siguienteId, ...cambio() });
    return siguienteId;
  });
}

/** Deshacer: vuelve a pendiente y borra la repetición creada si nadie la completó. */
export async function deshacerTarea(id) {
  const ref = doc(col("tareas"), id);
  return runTransaction(db, async tx => {
    const s = await tx.get(ref);
    if (!s.exists()) return;
    const t = s.data();
    let sigRef = null, sig = null;
    if (t.siguienteId) { sigRef = doc(col("tareas"), t.siguienteId); sig = await tx.get(sigRef); }
    if (sig?.exists() && !sig.data().hecha) tx.delete(sigRef);
    tx.update(ref, { hecha: false, hechaPor: null, hechaEn: null, siguienteId: null, ...cambio() });
  });
}

// ---------- Invitaciones ----------
// {tipo: "tarea"|"evento", refId, titulo, fecha, hora, de, para, estado, fechaPropuesta, horaPropuesta, nota}
export function invitar({ tipo, refId, titulo, fecha, hora = null, para }) {
  return addDoc(col("invitaciones"), {
    tipo, refId, titulo: String(titulo).slice(0, 140), fecha, hora, de: yo(), para,
    estado: "pendiente", fechaPropuesta: null, horaPropuesta: null, nota: "", ...alta()
  });
}
export function responderInvitacion(id, estado, { fechaPropuesta = null, horaPropuesta = null, nota = "" } = {}) {
  return updateDoc(doc(col("invitaciones"), id), { estado, fechaPropuesta, horaPropuesta, nota: String(nota).slice(0, 300), ...cambio() });
}
/** El invitador acepta la nueva fecha: la invitación queda aceptada con la fecha propuesta. */
export function confirmarPropuesta(inv) {
  return updateDoc(doc(col("invitaciones"), inv.id), { estado: "aceptada", fecha: inv.fechaPropuesta, hora: inv.horaPropuesta ?? inv.hora, ...cambio() });
}
export function rechazarPropuesta(inv) {
  return updateDoc(doc(col("invitaciones"), inv.id), { estado: "propuesta_rechazada", ...cambio() });
}
export function borrarInvitacion(id) { return deleteDoc(doc(col("invitaciones"), id)); }
export function moverFechaTarea(id, fecha) { return updateDoc(doc(col("tareas"), id), { fecha, ...cambio() }); }
