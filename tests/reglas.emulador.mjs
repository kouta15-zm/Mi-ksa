// Pruebas de las reglas de Firestore contra el emulador (no corre en `node --test` normal).
// Ejecutar (necesita Java y Node):  npm install  &&  npm run test:reglas
import { test, before, after, beforeEach } from "node:test";
import { readFileSync } from "node:fs";
import { initializeTestEnvironment, assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import { doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, writeBatch, serverTimestamp, Timestamp } from "firebase/firestore";

const DUENO = "uid-duenio", ANA = "uid-ana", TERCERO = "uid-tercero";
const reglas = readFileSync(new URL("../firestore.rules", import.meta.url), "utf8").replace(/PEGAR_UID_DEL_DUENIO/g, DUENO);
let env;
const CODIGO = "c".repeat(43), CODIGO2 = "d".repeat(43);

before(async () => {
  const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8080").split(":");
  env = await initializeTestEnvironment({ projectId: "demo-hogar", firestore: { rules: reglas, host, port: +port } });
});
after(async () => { await env?.cleanup(); });
beforeEach(async () => { await env.clearFirestore(); });

const db = uid => (uid ? env.authenticatedContext(uid) : env.unauthenticatedContext()).firestore();
const firma = uid => ({ modificado: serverTimestamp(), modificadoPor: uid });
const cfg = d => doc(d, "hogar", "config");
const cod = (d, c) => doc(d, "hogar", "config", "codigos", c);

async function crearHogar() {
  await assertSucceeds(setDoc(cfg(db(DUENO)), { duenio: DUENO, miembro: null, codigo: null, codigoExpira: null, nombres: { [DUENO]: "Leo" }, creado: serverTimestamp(), ...firma(DUENO) }));
}
async function generar(c = CODIGO, horas = 47.9) {
  const d = db(DUENO);
  const expira = Timestamp.fromMillis(Date.now() + horas * 3600e3);
  const b = writeBatch(d);
  b.set(cod(d, c), { estado: "vigente", creado: serverTimestamp(), expira });
  b.update(cfg(d), { codigo: c, codigoExpira: expira, ...firma(DUENO) });
  return b.commit();
}
function unirse(uid, c = CODIGO, nombre = "Ana") {
  const d = db(uid);
  const b = writeBatch(d);
  b.update(cfg(d), { miembro: uid, codigo: null, codigoExpira: null, [`nombres.${uid}`]: nombre, ...firma(uid) });
  b.update(cod(d, c), { estado: "usado", usadoPor: uid, usadoEn: serverTimestamp() });
  return b.commit();
}
const tarea = uid => ({ titulo: "Lavar", fecha: "2027-01-06", responsable: "ambos", hecha: false, creadoPor: uid, modificadoPor: uid, creado: serverTimestamp(), modificado: serverTimestamp() });

test("solo el dueño crea el hogar; terceros y sin sesión no ven nada", async () => {
  await assertFails(setDoc(cfg(db(TERCERO)), { duenio: DUENO, miembro: null, codigo: null, codigoExpira: null, nombres: { [TERCERO]: "X" }, creado: serverTimestamp(), ...firma(TERCERO) }));
  await crearHogar();
  await assertSucceeds(getDoc(cfg(db(DUENO))));
  await assertFails(getDoc(cfg(db(TERCERO))));
  await assertFails(getDoc(cfg(db(null))));
  await assertSucceeds(setDoc(doc(db(DUENO), "hogar/datos/tareas/t1"), tarea(DUENO)));
  await assertFails(getDoc(doc(db(TERCERO), "hogar/datos/tareas/t1")));
  await assertFails(getDocs(collection(db(TERCERO), "hogar/datos/tareas")));
  await assertFails(getDocs(collection(db(null), "hogar/datos/tareas")));
  await assertFails(setDoc(doc(db(TERCERO), "hogar/datos/tareas/t2"), tarea(TERCERO)));
  await assertFails(getDoc(doc(db(TERCERO), "otra/cosa")));
});

test("dueño no puede agregar a nadie a mano", async () => {
  await crearHogar();
  await assertFails(updateDoc(cfg(db(DUENO)), { miembro: TERCERO, ...firma(DUENO) }));
});

test("códigos: ni legibles ni listables por terceros ni por el invitado", async () => {
  await crearHogar(); await generar();
  await assertSucceeds(getDoc(cod(db(DUENO), CODIGO)));
  await assertFails(getDoc(cod(db(ANA), CODIGO)));
  await assertFails(getDocs(collection(db(TERCERO), "hogar/config/codigos")));
});

test("código corto o de más de 48 h se rechaza", async () => {
  await crearHogar();
  await assertFails(generar("corto"));
  await assertFails(generar(CODIGO, 60));
});

test("unirse: código falso no sirve; el bueno sí, una sola vez; después nadie más", async () => {
  await crearHogar(); await generar();
  await assertFails(unirse(ANA, "x".repeat(43)));
  await assertSucceeds(unirse(ANA));
  await assertSucceeds(getDoc(cfg(db(ANA))));
  await assertSucceeds(getDoc(doc(db(DUENO), "hogar", "config")));
  // Ana ya trabaja con los datos, con registro correcto
  await assertSucceeds(setDoc(doc(db(ANA), "hogar/datos/tareas/a1"), tarea(ANA)));
  await assertFails(setDoc(doc(db(ANA), "hogar/datos/tareas/a2"), tarea(DUENO))); // no puede firmar como otro
  await assertSucceeds(updateDoc(doc(db(DUENO), "hogar/datos/tareas/a1"), { hecha: true, modificadoPor: DUENO }));
  await assertFails(updateDoc(doc(db(DUENO), "hogar/datos/tareas/a1"), { creadoPor: DUENO, modificadoPor: DUENO }));
  // el mismo código no sirve otra vez y el lugar está ocupado
  await assertFails(unirse(TERCERO));
  // con miembro no se pueden generar códigos
  await assertFails(generar(CODIGO2));
  await assertFails(getDoc(cfg(db(TERCERO))));
});

test("invitado no puede usarlo para otro, ni sin marcar el código, ni cambiar nombres ajenos", async () => {
  await crearHogar(); await generar();
  const d = db(ANA);
  await assertFails(updateDoc(cfg(d), { miembro: ANA, codigo: null, codigoExpira: null, [`nombres.${ANA}`]: "Ana", ...firma(ANA) })); // sin marcar código
  const b = writeBatch(d);
  b.update(cfg(d), { miembro: TERCERO, codigo: null, codigoExpira: null, [`nombres.${ANA}`]: "Ana", ...firma(ANA) });
  b.update(cod(d, CODIGO), { estado: "usado", usadoPor: ANA, usadoEn: serverTimestamp() });
  await assertFails(b.commit());
  const b2 = writeBatch(d);
  b2.update(cfg(d), { miembro: ANA, codigo: null, codigoExpira: null, [`nombres.${ANA}`]: "Ana", [`nombres.${DUENO}`]: "X", ...firma(ANA) });
  b2.update(cod(d, CODIGO), { estado: "usado", usadoPor: ANA, usadoEn: serverTimestamp() });
  await assertFails(b2.commit());
});

test("código anulado o vencido no sirve", async () => {
  await crearHogar(); await generar();
  const d = db(DUENO); const b = writeBatch(d);
  b.update(cod(d, CODIGO), { estado: "anulado" });
  b.update(cfg(d), { codigo: null, codigoExpira: null, ...firma(DUENO) });
  await assertSucceeds(b.commit());
  await assertFails(unirse(ANA));
  // vencido (se fuerza sin reglas)
  await env.withSecurityRulesDisabled(async c => {
    const x = c.firestore();
    await setDoc(cod(x, CODIGO2), { estado: "vigente", creado: Timestamp.now(), expira: Timestamp.fromMillis(Date.now() - 1000) });
    await updateDoc(cfg(x), { codigo: CODIGO2 });
  });
  await assertFails(unirse(ANA, CODIGO2));
});

test("un código reemplazado por otro nuevo ya no sirve", async () => {
  await crearHogar(); await generar(CODIGO);
  const d = db(DUENO); const b = writeBatch(d);
  const expira = Timestamp.fromMillis(Date.now() + 47 * 3600e3);
  b.update(cod(d, CODIGO), { estado: "anulado" });
  b.set(cod(d, CODIGO2), { estado: "vigente", creado: serverTimestamp(), expira });
  b.update(cfg(d), { codigo: CODIGO2, codigoExpira: expira, ...firma(DUENO) });
  await assertSucceeds(b.commit());
  await assertFails(unirse(ANA, CODIGO));
  await assertSucceeds(unirse(ANA, CODIGO2));
});

test("dueño quita al miembro: pierde acceso al instante; miembro puede salir", async () => {
  await crearHogar(); await generar(); await assertSucceeds(unirse(ANA));
  await assertSucceeds(updateDoc(cfg(db(DUENO)), { miembro: null, ...firma(DUENO) }));
  await assertFails(getDoc(cfg(db(ANA))));
  await assertFails(getDocs(collection(db(ANA), "hogar/datos/tareas")));
  // nuevo código, entra de nuevo y sale sola
  await generar(CODIGO2); await assertSucceeds(unirse(ANA, CODIGO2));
  await assertFails(updateDoc(cfg(db(ANA)), { miembro: TERCERO, ...firma(ANA) }));
  await assertSucceeds(updateDoc(cfg(db(ANA)), { [`nombres.${ANA}`]: "Anita", ...firma(ANA) }));
  await assertSucceeds(updateDoc(cfg(db(ANA)), { miembro: null, ...firma(ANA) }));
  await assertFails(getDoc(cfg(db(ANA))));
});

test("nadie borra la configuración", async () => {
  await crearHogar();
  await assertFails(deleteDoc(cfg(db(DUENO))));
});

// ---------- calendarId (calendario Google elegido en Ajustes) ----------
const CAL = "calendario-de-prueba@group.calendar.google.com", CAL2 = "otro-calendario-de-prueba@group.calendar.google.com";

test("calendarId: solo el dueño lo elige, cambia o quita; los integrantes lo leen", async () => {
  await crearHogar();
  await assertSucceeds(updateDoc(cfg(db(DUENO)), { calendarId: CAL, ...firma(DUENO) }));
  await generar(); await assertSucceeds(unirse(ANA));
  const leido = await assertSucceeds(getDoc(cfg(db(ANA))));
  if (leido.data().calendarId !== CAL) throw new Error("el miembro debería leer calendarId");
  await assertFails(getDoc(cfg(db(TERCERO))));
  await assertFails(getDoc(cfg(db(null))));
  // miembro no lo cambia ni lo borra, ni junto con su nombre
  await assertFails(updateDoc(cfg(db(ANA)), { calendarId: CAL2, ...firma(ANA) }));
  await assertFails(updateDoc(cfg(db(ANA)), { calendarId: null, ...firma(ANA) }));
  await assertFails(updateDoc(cfg(db(ANA)), { calendarId: CAL2, [`nombres.${ANA}`]: "Anita", ...firma(ANA) }));
  // tercero tampoco
  await assertFails(updateDoc(cfg(db(TERCERO)), { calendarId: CAL2, ...firma(TERCERO) }));
  // dueño cambia y quita (con miembro adentro)
  await assertSucceeds(updateDoc(cfg(db(DUENO)), { calendarId: CAL2, ...firma(DUENO) }));
  await assertSucceeds(updateDoc(cfg(db(DUENO)), { calendarId: null, ...firma(DUENO) }));
  // el miembro sigue pudiendo cambiar su nombre y salir
  await assertSucceeds(updateDoc(cfg(db(ANA)), { [`nombres.${ANA}`]: "Anita", ...firma(ANA) }));
  await assertSucceeds(updateDoc(cfg(db(ANA)), { miembro: null, ...firma(ANA) }));
});

test("calendarId: valores inválidos se rechazan y no se cuela con otros cambios", async () => {
  await crearHogar();
  await assertFails(updateDoc(cfg(db(DUENO)), { calendarId: "", ...firma(DUENO) }));
  await assertFails(updateDoc(cfg(db(DUENO)), { calendarId: "con espacio", ...firma(DUENO) }));
  await assertFails(updateDoc(cfg(db(DUENO)), { calendarId: "x".repeat(301), ...firma(DUENO) }));
  await assertFails(updateDoc(cfg(db(DUENO)), { calendarId: 123, ...firma(DUENO) }));
  await assertFails(updateDoc(cfg(db(DUENO)), { calendarId: CAL })); // sin firma
  await assertFails(updateDoc(cfg(db(DUENO)), { calendarId: CAL, miembro: TERCERO, ...firma(DUENO) })); // no puede meter a nadie
  await assertSucceeds(updateDoc(cfg(db(DUENO)), { calendarId: "x".repeat(300), ...firma(DUENO) }));
});

test("calendarId: el invitado no lo puede poner al unirse; con calendario elegido, unirse y códigos siguen funcionando", async () => {
  await crearHogar();
  await assertSucceeds(updateDoc(cfg(db(DUENO)), { calendarId: CAL, ...firma(DUENO) }));
  await generar();
  const d = db(ANA); const b = writeBatch(d);
  b.update(cfg(d), { miembro: ANA, codigo: null, codigoExpira: null, calendarId: CAL2, [`nombres.${ANA}`]: "Ana", ...firma(ANA) });
  b.update(cod(d, CODIGO), { estado: "usado", usadoPor: ANA, usadoEn: serverTimestamp() });
  await assertFails(b.commit());
  await assertSucceeds(unirse(ANA));
  const x = await getDoc(cfg(db(DUENO)));
  if (x.data().calendarId !== CAL) throw new Error("calendarId debería seguir igual");
});

test("calendarId al crear el hogar: opcional y validado", async () => {
  const base = { duenio: DUENO, miembro: null, codigo: null, codigoExpira: null, nombres: { [DUENO]: "Leo" }, creado: serverTimestamp(), ...firma(DUENO) };
  await assertFails(setDoc(cfg(db(DUENO)), { ...base, calendarId: "con espacio" }));
  await assertSucceeds(setDoc(cfg(db(DUENO)), { ...base, calendarId: null }));
});
