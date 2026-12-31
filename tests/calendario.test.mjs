// Lógica pura del calendario: permisos pedidos, validación del ID y opciones de calendarList.
import { test } from "node:test";
import assert from "node:assert/strict";
import { SCOPE_EVENTOS, SCOPE_LISTA, permisosPedidos, calendarIdValido, opcionesCalendarios } from "../public/js/calendario-logica.js";

test("permisos: eventos siempre; lista de calendarios solo si se pide (dueño)", () => {
  assert.deepEqual(permisosPedidos(), [SCOPE_EVENTOS]);
  assert.deepEqual(permisosPedidos({ lista: true }), [SCOPE_EVENTOS, SCOPE_LISTA]);
  assert.equal(SCOPE_LISTA, "https://www.googleapis.com/auth/calendar.calendarlist.readonly");
});

test("calendarIdValido: mismo criterio que firestore.rules", () => {
  assert.ok(calendarIdValido("primary"));
  assert.ok(calendarIdValido("abc123@group.calendar.google.com"));
  assert.ok(calendarIdValido("x".repeat(300)));
  for (const malo of ["", " ", "a b", "a\nb", "x".repeat(301), null, undefined, 42, {}]) assert.equal(calendarIdValido(malo), false, String(malo));
});

test("opcionesCalendarios: solo donde se puede escribir, principal primero, nombre propio", () => {
  const items = [
    { id: "lectura@group.calendar.google.com", summary: "Feriados", accessRole: "reader" },
    { id: "zeta@group.calendar.google.com", summary: "Zeta", accessRole: "writer", backgroundColor: "#16a765" },
    { id: "familia@group.calendar.google.com", summary: "Grupo", summaryOverride: "Familia", accessRole: "owner" },
    { id: "principal@example.test", summary: "Yo", accessRole: "owner", primary: true },
    { id: "borrado@group.calendar.google.com", summary: "Viejo", accessRole: "owner", deleted: true },
    { id: "libre", summary: "Libre", accessRole: "freeBusyReader" }
  ];
  const r = opcionesCalendarios(items);
  assert.deepEqual(r.map(c => c.id), ["principal@example.test", "familia@group.calendar.google.com", "zeta@group.calendar.google.com"]);
  assert.equal(r[1].nombre, "Familia");
  assert.equal(r[0].principal, true);
  assert.equal(r[2].color, "#16a765");
  assert.deepEqual(opcionesCalendarios(), []);
});
