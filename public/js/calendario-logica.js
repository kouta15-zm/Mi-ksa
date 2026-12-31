// Lógica pura del calendario (sin red ni DOM), probada en tests/calendario.test.mjs.
// El ID del calendario NUNCA va en el repo: el dueño lo elige en Ajustes y se guarda en
// hogar/config.calendarId (Firestore, solo lo leen los integrantes del hogar).

export const SCOPE_EVENTOS = "https://www.googleapis.com/auth/calendar.events";
export const SCOPE_LISTA = "https://www.googleapis.com/auth/calendar.calendarlist.readonly";

/** Permisos a pedir: eventos siempre; la lista de calendarios solo para quien elige el calendario (el dueño). */
export const permisosPedidos = ({ lista = false } = {}) => lista ? [SCOPE_EVENTOS, SCOPE_LISTA] : [SCOPE_EVENTOS];

/** Mismo límite que firestore.rules: texto de 1 a 300 caracteres, sin espacios ni caracteres de control. */
export function calendarIdValido(id) {
  return typeof id === "string" && id.length >= 1 && id.length <= 300 && !/[\s\u0000-\u001f\u007f]/.test(id);
}

/**
 * Items de calendarList -> opciones para elegir. Solo calendarios donde la cuenta puede escribir
 * (owner/writer), sin los eliminados. El principal primero, después por nombre.
 */
export function opcionesCalendarios(items = []) {
  return items
    .filter(c => c && calendarIdValido(c.id) && !c.deleted && (c.accessRole === "owner" || c.accessRole === "writer"))
    .map(c => ({ id: c.id, nombre: String(c.summaryOverride || c.summary || "(Sin nombre)"), principal: !!c.primary, color: c.backgroundColor || null, rol: c.accessRole }))
    .sort((a, b) => (b.principal - a.principal) || a.nombre.localeCompare(b.nombre, "es"));
}
