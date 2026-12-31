import { test } from "node:test";
import assert from "node:assert/strict";
import { siguienteFecha, siguienteResponsable, datosSiguiente } from "../public/js/tareas-logica.js";
import { formatoFecha, sumarMinutos, sumarMeses } from "../public/js/fechas.js";

const HOY = "2027-01-06";
test("diaria, semanal y mensual", () => {
  assert.equal(siguienteFecha("2027-01-06", "diaria", HOY), "2027-01-07");
  assert.equal(siguienteFecha("2027-01-06", "semanal", HOY), "2027-01-13");
  assert.equal(siguienteFecha("2027-01-06", "mensual", HOY), "2027-02-06");
  assert.equal(siguienteFecha("2027-01-06", "no", HOY), null);
});
test("atrasada no deja copias vencidas", () => {
  assert.equal(siguienteFecha("2027-01-01", "diaria", HOY), "2027-01-06");
  assert.equal(siguienteFecha("2026-12-20", "semanal", HOY), "2027-01-10");
});
test("mensual del 31 respeta meses cortos y vuelve al 31", () => {
  assert.equal(siguienteFecha("2027-01-31", "mensual", "2027-01-31", 31), "2027-02-28");
  assert.equal(siguienteFecha("2027-02-28", "mensual", "2027-02-28", 31), "2027-03-31");
  assert.equal(sumarMeses("2027-12-15", 1), "2028-01-15");
});
test("rotación entre dueño y miembro", () => {
  assert.equal(siguienteResponsable("A", true, "A", "B"), "B");
  assert.equal(siguienteResponsable("B", true, "A", "B"), "A");
  assert.equal(siguienteResponsable("ambos", true, "A", "B"), "ambos");
  assert.equal(siguienteResponsable("A", false, "A", "B"), "A");
  assert.equal(siguienteResponsable("A", true, "A", null), "A");
});
test("datosSiguiente arma la tarea siguiente", () => {
  const s = datosSiguiente({ titulo: "Basura", fecha: HOY, responsable: "A", repeticion: "semanal", rota: true }, { hoy: HOY, duenio: "A", miembro: "B", idAnterior: "x" });
  assert.deepEqual(s, { titulo: "Basura", notas: "", fecha: "2027-01-13", responsable: "B", repeticion: "semanal", rota: true, diaMes: null, hecha: false, anteriorId: "x" });
});
test("fechas con día de la semana", () => {
  assert.equal(formatoFecha("2027-01-08"), "viernes 8 de enero");
  assert.equal(formatoFecha("2027-01-07", { hoy: HOY, corto: true }), "Mañana, jue 7 ene");
  assert.deepEqual(sumarMinutos("2027-01-06", "23:30", 60), { fecha: "2027-01-07", hora: "00:30" });
});
