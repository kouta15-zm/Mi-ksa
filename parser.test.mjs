// Pruebas del intérprete de frases. Ejecutar: node --test
// Fecha de referencia fija: miércoles 6 de enero de 2027, 10:00 (hora de Chile).
import { test } from "node:test";
import assert from "node:assert/strict";
import { parsear } from "./public/js/parser.js";

const AHORA = { y: 2027, m: 1, d: 6, hh: 10, mm: 0 };
const p = (frase, extra = {}) => parsear(frase, { ahora: AHORA, yo: "Dany", otro: "Ana", ...extra });

const casos = [
  ["el viernes a las 8 cena con mis papás", { tipo: "evento", titulo: "Cena con mis papás", fecha: "2027-01-08", hora: "20:00", responsable: "ambos" }],
  ["mañana arreglar la llave del baño", { tipo: "tarea", titulo: "Arreglar la llave del baño", fecha: "2027-01-07", hora: null }],
  ["Mañana arreglar la llave del baño.", { tipo: "tarea", titulo: "Arreglar la llave del baño", fecha: "2027-01-07" }],
  ["pasado mañana a las 19:30 reunión", { tipo: "evento", titulo: "Reunión", fecha: "2027-01-08", hora: "19:30" }],
  ["el 15 de enero pagar el gas", { tipo: "tarea", titulo: "Pagar el gas", fecha: "2027-01-15" }],
  ["el 15 de enero a las 10 dentista", { tipo: "evento", titulo: "Dentista", fecha: "2027-01-15", hora: "10:00" }],
  ["a las 8 llamar a la abuela", { tipo: "evento", fecha: "2027-01-06", hora: "20:00", titulo: "Llamar a la abuela" }],
  ["mañana a las 8 trotar", { fecha: "2027-01-07", hora: "08:00", titulo: "Trotar" }],
  ["hoy a las 3 comprar pan", { fecha: "2027-01-06", hora: "15:00", titulo: "Comprar pan" }],
  ["el sábado a las 7 y media de la tarde reunión de congregación", { fecha: "2027-01-09", hora: "19:30", congregacion: true, titulo: "Reunión de congregación" }],
  ["el domingo a las 10 de la mañana predicación", { fecha: "2027-01-10", hora: "10:00", congregacion: true, titulo: "Predicación" }],
  ["lavar los platos", { tipo: "tarea", fecha: "2027-01-06", titulo: "Lavar los platos", responsable: "ambos" }],
  ["el 3 de febrero cumpleaños de la tía", { tipo: "tarea", fecha: "2027-02-03", titulo: "Cumpleaños de la tía" }],
  ["el 2 de enero devolver el taladro", { fecha: "2028-01-02", titulo: "Devolver el taladro" }],
  ["el miércoles sacar la basura", { fecha: "2027-01-13", titulo: "Sacar la basura" }],
  ["este miércoles a las 21 hrs estudio", { fecha: "2027-01-06", hora: "21:00", titulo: "Estudio" }],
  ["en 3 días revisar el calefón", { tipo: "tarea", fecha: "2027-01-09", titulo: "Revisar el calefón" }],
  ["para ella mañana regar las plantas", { responsable: "otro", fecha: "2027-01-07", titulo: "Regar las plantas" }],
  ["le toca a Ana barrer el patio", { responsable: "otro", titulo: "Barrer el patio" }],
  ["me toca lavar el auto el lunes", { responsable: "yo", fecha: "2027-01-11", titulo: "Lavar el auto" }],
  ["el 20/01 a las 18:45 junta de vecinos", { tipo: "evento", fecha: "2027-01-20", hora: "18:45", titulo: "Junta de vecinos" }],
  ["todos los lunes sacar la basura", { tipo: "tarea", repeticion: "semanal", fecha: "2027-01-11", titulo: "Sacar la basura" }],
  ["cada mes pagar el agua rotando", { repeticion: "mensual", rota: true, titulo: "Pagar el agua" }],
  ["a las 12 almuerzo con Juan", { fecha: "2027-01-06", hora: "12:00", titulo: "Almuerzo con Juan" }],
  ["el viernes a las ocho cena", { fecha: "2027-01-08", hora: "20:00", titulo: "Cena" }],
  ["esta noche a las 9 película", { fecha: "2027-01-06", hora: "21:00", titulo: "Película" }],
  ["el viernes de la próxima semana a las 9 de la mañana médico", { fecha: "2027-01-15", hora: "09:00", titulo: "Médico" }],
  ["el 18 pagar la luz", { tipo: "tarea", fecha: "2027-01-18", titulo: "Pagar la luz" }],
  ["el 4 cambiar el balde de gas", { fecha: "2027-02-04", titulo: "Cambiar el balde de gas" }],
  ["recuérdame mañana a la una almorzar con Dany", { fecha: "2027-01-07", hora: "13:00" }],
];

for (const [frase, esperado] of casos) {
  test(frase, () => {
    const r = p(frase);
    for (const [k, v] of Object.entries(esperado)) assert.deepEqual(r[k], v, `${k} en "${frase}": ${JSON.stringify(r)}`);
  });
}

test("sin fecha y la hora ya pasó: queda para mañana", () => {
  const r = parsear("a las 8 llamar al gásfiter", { ahora: { ...AHORA, hh: 22, mm: 0 }, yo: "Dany", otro: "Ana" });
  assert.equal(r.fecha, "2027-01-07"); assert.equal(r.hora, "08:00");
});

test("fecha imposible avisa en vez de inventar", () => {
  const r = p("el 31 de febrero x");
  assert.equal(r.fecha, "2027-01-06");
  assert.ok(r.avisos.length > 0);
});

test("quien habla es Ana: 'para Dany' es el otro y 'me toca' es ella", () => {
  assert.equal(parsear("para Dany comprar pan", { ahora: AHORA, yo: "Ana", otro: "Dany" }).responsable, "otro");
  assert.equal(parsear("me toca cocinar", { ahora: AHORA, yo: "Ana", otro: "Dany" }).responsable, "yo");
});

test("'para el viernes' no se confunde con 'para él'", () => {
  const r = p("para el viernes comprar regalo");
  assert.equal(r.responsable, "ambos"); assert.equal(r.fecha, "2027-01-08"); assert.equal(r.titulo, "Comprar regalo");
});
