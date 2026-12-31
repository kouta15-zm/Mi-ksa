// Utilidades de fecha puras (sin DOM ni Firebase). Fechas como texto "AAAA-MM-DD"
// y horas como "HH:MM", siempre en hora de Chile (America/Santiago).

export const ZONA_CL = "America/Santiago";
export const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
export const DIAS_CORTOS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
export const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio",
  "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
export const MESES_CORTOS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

const pad = n => String(n).padStart(2, "0");
export const iso = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
export const horaTexto = (h, min) => `${pad(h)}:${pad(min)}`;

/** Partes de fecha y hora "ahora" en la zona dada: {y,m,d,hh,mm}. */
export function partesAhora(fecha = new Date(), zona = ZONA_CL) {
  const f = new Intl.DateTimeFormat("en-CA", {
    timeZone: zona, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  });
  const p = Object.fromEntries(f.formatToParts(fecha).map(x => [x.type, x.value]));
  return { y: +p.year, m: +p.month, d: +p.day, hh: (+p.hour) % 24, mm: +p.minute };
}

export function hoyISO(zona = ZONA_CL) { const p = partesAhora(new Date(), zona); return iso(p.y, p.m, p.d); }

export function desdeISO(s) { const [y, m, d] = s.split("-").map(Number); return { y, m, d }; }

export function esFechaValida(y, m, d) {
  return Number.isInteger(y) && m >= 1 && m <= 12 && d >= 1 && d <= diasEnMes(y, m);
}

export function diasEnMes(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }

export function sumarDias(s, n) {
  const { y, m, d } = desdeISO(s);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return iso(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

/** Suma meses respetando el día preferido (31 -> 28/29/30 en meses cortos). */
export function sumarMeses(s, n, diaPreferido) {
  const { y, m, d } = desdeISO(s);
  const total = (m - 1) + n;
  const yy = y + Math.floor(total / 12);
  const mm = ((total % 12) + 12) % 12 + 1;
  return iso(yy, mm, Math.min(diaPreferido || d, diasEnMes(yy, mm)));
}

/** 0 = domingo … 6 = sábado */
export function diaSemana(s) { const { y, m, d } = desdeISO(s); return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); }

/** Días desde a hasta b (b - a). */
export function diferenciaDias(a, b) {
  const A = desdeISO(a), B = desdeISO(b);
  return Math.round((Date.UTC(B.y, B.m - 1, B.d) - Date.UTC(A.y, A.m - 1, A.d)) / 86400000);
}

/** Suma minutos a una fecha+hora local (sin cambios de zona): {fecha, hora}. */
export function sumarMinutos(fecha, hora, minutos) {
  const [h, mi] = hora.split(":").map(Number);
  let total = h * 60 + mi + minutos;
  const dias = Math.floor(total / 1440);
  total = ((total % 1440) + 1440) % 1440;
  return { fecha: sumarDias(fecha, dias), hora: horaTexto(Math.floor(total / 60), total % 60) };
}

/** "viernes 8 de enero" (largo) o "vie 8 ene" (corto). Siempre con día de la semana. */
export function formatoFecha(s, { corto = false, hoy = null, anio = false } = {}) {
  if (!s) return "";
  const { y, m, d } = desdeISO(s);
  const ds = diaSemana(s);
  let txt = corto ? `${DIAS_CORTOS[ds]} ${d} ${MESES_CORTOS[m - 1]}` : `${DIAS[ds]} ${d} de ${MESES[m - 1]}`;
  if (anio || (hoy && desdeISO(hoy).y !== y)) txt += corto ? ` ${y}` : ` de ${y}`;
  if (hoy) {
    const dif = diferenciaDias(hoy, s);
    const rel = dif === 0 ? "Hoy" : dif === 1 ? "Mañana" : dif === -1 ? "Ayer" : null;
    if (rel) txt = `${rel}, ${txt}`;
  }
  return txt;
}

/** Desfase de la zona para una fecha, p. ej. "-03:00". */
export function desfaseZona(fechaISO, zona = ZONA_CL) {
  try {
    const { y, m, d } = desdeISO(fechaISO);
    const f = new Intl.DateTimeFormat("en-US", { timeZone: zona, timeZoneName: "longOffset" });
    const nombre = f.formatToParts(new Date(Date.UTC(y, m - 1, d, 12))).find(p => p.type === "timeZoneName")?.value || "";
    const mt = nombre.match(/GMT([+-]\d{2}):?(\d{2})?/);
    if (mt) return `${mt[1]}:${mt[2] || "00"}`;
    if (nombre === "GMT") return "+00:00";
  } catch { /* navegador antiguo */ }
  return "-03:00";
}
