// Google Calendar (calendario Familia) con Google Identity Services (token client).
// El token vive SOLO en memoria: nunca en localStorage, IndexedDB, cookies ni el service worker.
// Vence en ~1 hora; entonces se muestra "Reconectar con Google" y las operaciones que no
// alcanzaron a guardarse quedan en una cola en memoria y se reintentan al reconectar.
// El ID del calendario no está en el código: lo elige el dueño en Ajustes (hogar/config.calendarId)
// y la app lo entrega con usarCalendario().
import { GOOGLE_CLIENT_ID, COLOR_CONGRE, ZONA } from "./config.js";
import { sumarDias, sumarMinutos, desfaseZona, hoyISO, diferenciaDias } from "./fechas.js";
import { SCOPE_EVENTOS, SCOPE_LISTA, permisosPedidos, calendarIdValido, opcionesCalendarios } from "./calendario-logica.js";

export const calendarioConfigurado = !GOOGLE_CLIENT_ID.startsWith("PEGAR");
const API = "https://www.googleapis.com/calendar/v3";
const MARCA = "— Hogar · Responsable: ";

let token = null, expira = 0, cliente = null, cargaGis = null, temporizador = null, huboConexion = false, listaPermitida = false;
let calendarId = "";
const cola = []; // [{descripcion, fn}]
const oyentes = new Set();

const vigente = () => !!token && Date.now() < expira - 60e3;
export const estado = () => ({ configurado: calendarioConfigurado, calendario: !!calendarId, conectado: vigente(), huboConexion, listaPermitida: vigente() && listaPermitida, pendientes: cola.map(p => p.descripcion) });
export function alCambiarEstado(fn) { oyentes.add(fn); return () => oyentes.delete(fn); }
const emitir = () => { const e = estado(); oyentes.forEach(f => { try { f(e); } catch { /* vista ya cerrada */ } }); };

/** Calendario elegido por el dueño (hogar/config.calendarId). Devuelve true si cambió. */
export function usarCalendario(id) {
  const nuevo = calendarIdValido(id) ? id : "";
  if (nuevo === calendarId) return false;
  calendarId = nuevo;
  emitir();
  return true;
}

function cargarGis() {
  if (globalThis.google?.accounts?.oauth2) return Promise.resolve();
  if (!cargaGis) cargaGis = new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client"; s.async = true;
    s.onload = res; s.onerror = () => { cargaGis = null; rej(new Error("No se pudo cargar Google. Revisá la conexión.")); };
    document.head.append(s);
  });
  return cargaGis;
}

/** Precarga GIS para que el botón Conectar abra la ventana al instante (sin bloqueo de ventanas emergentes). */
export async function preparar() {
  if (!calendarioConfigurado) return;
  await cargarGis();
  if (!cliente) cliente = google.accounts.oauth2.initTokenClient({ client_id: GOOGLE_CLIENT_ID, scope: SCOPE_EVENTOS, callback: () => {} });
}

/**
 * Debe llamarse directo desde un toque del usuario. Con {lista:true} (dueño) también pide
 * leer la lista de calendarios, para elegir el calendario Familia en Ajustes.
 */
export function conectar({ lista = false } = {}) {
  return new Promise(async (res, rej) => {
    try {
      if (!calendarioConfigurado) throw new Error("Falta configurar el ID de cliente de Google (LEEME, paso 10).");
      if (!cliente) await preparar();
      cliente.callback = async resp => {
        if (resp.error) { rej(new Error(resp.error === "access_denied" ? "No diste permiso al calendario." : "Google no dio acceso.")); return; }
        if (!google.accounts.oauth2.hasGrantedAllScopes(resp, SCOPE_EVENTOS)) { rej(new Error("Falta marcar el permiso de calendario.")); return; }
        listaPermitida = google.accounts.oauth2.hasGrantedAllScopes(resp, SCOPE_LISTA);
        token = resp.access_token;
        expira = Date.now() + (Number(resp.expires_in) || 3599) * 1000;
        huboConexion = true;
        clearTimeout(temporizador);
        temporizador = setTimeout(emitir, Math.max(0, expira - 60e3 - Date.now()) + 500);
        emitir();
        await procesarCola();
        res();
      };
      cliente.error_callback = err => rej(new Error(err?.type === "popup_closed" ? "Se cerró la ventana de Google." :
        err?.type === "popup_failed_to_open" ? "El navegador bloqueó la ventana de Google. Tocá el botón de nuevo." : "No se pudo conectar con Google."));
      cliente.requestAccessToken({ prompt: "", scope: permisosPedidos({ lista }).join(" ") });
    } catch (e) { rej(e); }
  });
}

export function desconectar() {
  const t = token;
  olvidar();
  if (t && globalThis.google?.accounts?.oauth2) google.accounts.oauth2.revoke(t, () => {});
}
/** Al cerrar sesión: borra token y cola de la memoria. */
export function olvidar() { token = null; expira = 0; cola.length = 0; huboConexion = false; listaPermitida = false; calendarId = ""; clearTimeout(temporizador); emitir(); }

async function procesarCola() {
  while (cola.length && vigente()) {
    const op = cola[0];
    try { await op.fn(); cola.shift(); op.ok?.(); }
    catch (e) { if (e.code === "reconectar") break; cola.shift(); op.fallo?.(e); }
  }
  emitir();
}

async function api(metodo, ruta, cuerpo, params) {
  if (!vigente()) { const e = new Error("Conexión con Google vencida"); e.code = "reconectar"; throw e; }
  const url = new URL(API + ruta);
  if (params) for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  let r;
  try {
    r = await fetch(url, { method: metodo, headers: { Authorization: `Bearer ${token}`, ...(cuerpo ? { "Content-Type": "application/json" } : {}) },
      body: cuerpo ? JSON.stringify(cuerpo) : undefined, cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer" });
  } catch { const e = new Error("Sin conexión con Google Calendar."); e.code = "red"; throw e; }
  if (r.status === 401) { token = null; emitir(); const e = new Error("La conexión con Google venció."); e.code = "reconectar"; throw e; }
  if (r.status === 403) { const e = new Error(ruta.startsWith("/users/me/calendarList") ? "Falta el permiso para ver tu lista de calendarios: tocá Conectar con Google y marcalo." : "Tu cuenta de Google no tiene permiso para editar el calendario Familia."); e.code = "permiso"; throw e; }
  if (metodo === "DELETE" && (r.status === 404 || r.status === 410)) return null;
  if (r.status === 404 && !/\/events\/[^/]+$/.test(ruta) && !ruta.startsWith("/users/")) { const e = new Error("No se encontró el calendario elegido (o tu cuenta no lo ve). El dueño puede elegirlo de nuevo en Ajustes."); e.code = "sin-calendario"; throw e; }
  if (!r.ok) { const e = new Error(`Google Calendar respondió ${r.status}.`); e.code = "api"; throw e; }
  return r.status === 204 ? null : r.json();
}

/**
 * Ejecuta una escritura. Si no hay token vigente (o vence en el camino), la deja en la cola
 * en memoria y devuelve {pendiente:true}; se guarda sola al tocar "Reconectar con Google".
 */
function escribir(descripcion, fn) {
  return new Promise((res, rej) => {
    if (!calendarId) { const e = new Error("Falta elegir el calendario Familia en Ajustes."); e.code = "sin-calendario"; rej(e); return; }
    const op = { descripcion, fn, ok: () => res({ pendiente: false, guardadoTarde: true }), fallo: rej };
    if (!vigente()) { cola.push(op); emitir(); res({ pendiente: true }); return; }
    fn().then(v => res({ pendiente: false, evento: v })).catch(e => {
      if (e.code === "reconectar") { cola.push(op); emitir(); res({ pendiente: true }); } else rej(e);
    });
  });
}

// ---------- Conversión ----------
const limpiarHtml = s => {
  if (!s) return "";
  if (!/[<&]/.test(s)) return s;
  return new DOMParser().parseFromString(s.replace(/<br\s*\/?>/gi, "\n"), "text/html").body.textContent || "";
};

export function desdeGoogle(ev) {
  const todoElDia = !!ev.start?.date;
  const fecha = todoElDia ? ev.start.date : (ev.start?.dateTime || "").slice(0, 10);
  const hora = todoElDia ? null : (ev.start?.dateTime || "").slice(11, 16);
  const fechaFin = todoElDia ? sumarDias(ev.end?.date || fecha, -1) : (ev.end?.dateTime || "").slice(0, 10);
  const horaFin = todoElDia ? null : (ev.end?.dateTime || "").slice(11, 16);
  const priv = ev.extendedProperties?.private || {};
  const desc = limpiarHtml(ev.description || "");
  return {
    id: ev.id, titulo: ev.summary || "(Sin título)", fecha, hora, fechaFin, horaFin, todoElDia,
    colorId: ev.colorId || null, congregacion: ev.colorId === COLOR_CONGRE,
    responsable: priv.hogarResponsable || "ambos",
    notas: desc.split("\n").filter(l => !l.startsWith(MARCA)).join("\n").trim(),
    enlace: ev.htmlLink || null, recurrente: !!ev.recurringEventId, lugar: ev.location || ""
  };
}

function aGoogle(d, { nuevo }) {
  const desc = [d.notas?.trim(), `${MARCA}${d.responsableNombre || "Ambos"}`].filter(Boolean).join("\n\n");
  const cuerpo = {
    summary: String(d.titulo || "Evento").slice(0, 200),
    description: desc,
    reminders: { useDefault: true },
    extendedProperties: { private: { hogarResponsable: d.responsable || "ambos", hogarResponsableNombre: d.responsableNombre || "Ambos", hogarApp: "1" } },
    colorId: d.congregacion ? COLOR_CONGRE : (nuevo ? undefined : null)
  };
  if (d.todoElDia) {
    cuerpo.start = { date: d.fecha, dateTime: null }; cuerpo.end = { date: sumarDias(d.fecha, 1), dateTime: null };
    if (nuevo) { delete cuerpo.start.dateTime; delete cuerpo.end.dateTime; }
  } else {
    const fin = d.horaFin && d.horaFin > d.hora ? { fecha: d.fecha, hora: d.horaFin } : sumarMinutos(d.fecha, d.hora, Number(d.duracion) || 60);
    cuerpo.start = { dateTime: `${d.fecha}T${d.hora}:00`, timeZone: ZONA };
    cuerpo.end = { dateTime: `${fin.fecha}T${fin.hora}:00`, timeZone: ZONA };
    if (!nuevo) { cuerpo.start.date = null; cuerpo.end.date = null; }
  }
  const RR = { diaria: "DAILY", semanal: "WEEKLY", mensual: "MONTHLY" };
  if (nuevo && RR[d.repeticion]) cuerpo.recurrence = [`RRULE:FREQ=${RR[d.repeticion]}`];
  if (cuerpo.colorId === undefined) delete cuerpo.colorId;
  return cuerpo;
}

// ---------- Operaciones ----------
function ruta(id) {
  if (!calendarId) { const e = new Error("Falta elegir el calendario Familia en Ajustes."); e.code = "sin-calendario"; throw e; }
  return `/calendars/${encodeURIComponent(calendarId)}/events${id ? "/" + encodeURIComponent(id) : ""}`;
}

/** Calendarios donde la cuenta conectada puede escribir (para que el dueño elija uno en Ajustes). */
export async function listarCalendarios() {
  const params = { minAccessRole: "writer", showDeleted: "false", maxResults: "250" };
  const items = [];
  for (let i = 0; i < 4; i++) {
    const r = await api("GET", "/users/me/calendarList", null, params);
    items.push(...(r.items || []));
    if (!r.nextPageToken) break;
    params.pageToken = r.nextPageToken;
  }
  return opcionesCalendarios(items);
}

/** Próximos `dias` días desde hoy (incluye lo que ya pasó hoy). */
export async function listarEventos(dias = 30) {
  const hoy = hoyISO(ZONA);
  const fin = sumarDias(hoy, dias);
  const params = {
    timeMin: `${hoy}T00:00:00${desfaseZona(hoy, ZONA)}`, timeMax: `${fin}T23:59:59${desfaseZona(fin, ZONA)}`,
    singleEvents: "true", orderBy: "startTime", timeZone: ZONA, maxResults: "250"
  };
  const todos = [];
  for (let i = 0; i < 4; i++) {
    const r = await api("GET", ruta(), null, params);
    todos.push(...(r.items || []).filter(e => e.status !== "cancelled").map(desdeGoogle));
    if (!r.nextPageToken) break;
    params.pageToken = r.nextPageToken;
  }
  return todos;
}

export const crearEvento = d => escribir(`Crear "${d.titulo}" (${d.fecha}${d.hora ? " " + d.hora : ""})`,
  () => api("POST", ruta(), aGoogle(d, { nuevo: true })).then(desdeGoogle));
export const editarEvento = (id, d) => escribir(`Guardar cambios en "${d.titulo}"`,
  () => api("PATCH", ruta(id), aGoogle(d, { nuevo: false })).then(desdeGoogle));
export const borrarEvento = (id, titulo = "evento") => escribir(`Borrar "${titulo}"`, () => api("DELETE", ruta(id)));

/** Mueve un evento a otra fecha (y hora opcional) conservando su duración. */
export const moverEvento = (ev, fecha, hora) => escribir(`Cambiar fecha de "${ev.titulo}"`, async () => {
  const actual = desdeGoogle(await api("GET", ruta(ev.id)));
  const d = { ...actual, fecha, hora: hora || actual.hora, responsableNombre: null };
  if (!actual.todoElDia && actual.hora && actual.horaFin) {
    const durMin = (diferenciaDias(actual.fecha, actual.fechaFin) * 1440) +
      (+actual.horaFin.slice(0, 2) * 60 + +actual.horaFin.slice(3)) - (+actual.hora.slice(0, 2) * 60 + +actual.hora.slice(3));
    d.duracion = durMin > 0 ? durMin : 60; d.horaFin = null;
  }
  const cuerpo = { start: aGoogle(d, { nuevo: false }).start, end: aGoogle(d, { nuevo: false }).end };
  return desdeGoogle(await api("PATCH", ruta(ev.id), cuerpo));
});

export const COLORES_GOOGLE = { 1: "#7986cb", 2: "#33b679", 3: "#8e24aa", 4: "#e67c73", 5: "#f6bf26", 6: "#f4511e",
  7: "#039be5", 8: "#616161", 9: "#3f51b5", 10: "#0b8043", 11: "#d50000" };
