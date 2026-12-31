// Entiende frases en español de Chile y devuelve un borrador de tarea o evento.
// Puro: sin DOM ni red, así se prueba en Node (parser.test.mjs).
//
// parsear("el viernes a las 8 cena con mis papás", { ahora: {y,m,d,hh,mm}, yo: "Dany", otro: "Ana" })
//  -> { tipo: "evento", titulo: "Cena con mis papás", fecha: "2027-01-08", hora: "20:00",
//       responsable: "ambos", congregacion: false, repeticion: "no", rota: false, avisos: [] }
// responsable es relativo a quien habla: "yo" | "otro" | "ambos".

import { iso, desdeISO, sumarDias, diaSemana, diasEnMes, esFechaValida, horaTexto, MESES } from "./fechas.js";

const PAL_NUM = {
  un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9,
  diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, "dieciséis": 16,
  diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20, veintiuno: 21, "veintiún": 21, veintidos: 22,
  "veintidós": 22, veintitres: 23, "veintitrés": 23, veinticuatro: 24, veinticinco: 25, veintiseis: 26,
  "veintiséis": 26, veintisiete: 27, veintiocho: 28, veintinueve: 29, treinta: 30, "treinta y uno": 31,
  "media hora": 0
};
delete PAL_NUM["media hora"];
const PALABRAS = Object.keys(PAL_NUM).sort((a, b) => b.length - a.length).map(p => p.replace(/ /g, "\\s+")).join("|");
const NUM = `(\\d{1,2}|${PALABRAS})`;
const DIAS_RE = "(lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo)";
const MESES_RE = `(${MESES.join("|")}|setiembre)`;
const MARCA = "(a\\.?\\s?m\\.?|p\\.?\\s?m\\.?|de\\s+la\\s+(?:mañana|manana|tarde|noche|madrugada))";
const LETRA = "[\\p{L}\\d]";
const B = `(?:(?<!${LETRA})(?=${LETRA})|(?<=${LETRA})(?!${LETRA}))`; // \b que entiende tildes y ñ

const rx = src => new RegExp(src.replace(/\\b/g, B), "iu");
const sinTilde = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const num = t => {
  if (t == null) return null;
  if (/^\d+$/.test(t)) return +t;
  const k = t.toLowerCase().replace(/\s+/g, " ");
  return PAL_NUM[k] ?? PAL_NUM[sinTilde(k)] ?? null;
};
const DIA_IDX = d => ["domingo", "lunes", "martes", "miercoles", "jueves", "viernes", "sabado"].indexOf(sinTilde(d.toLowerCase()));

const PALABRAS_CONGRE = /congregaci[oó]n|\bcongre\b|predica|servicio del campo|asignaci[oó]n|atalaya|discurso|asamblea|\bldc\b|vida y ministerio|estudio b[ií]blico|exhibidor|carrito|betel|superintendente|precursor|salida (?:a|de) predic/iu;

export function parsear(texto, opciones = {}) {
  const ahora = opciones.ahora;
  if (!ahora) throw new Error("parsear necesita opciones.ahora");
  const hoy = iso(ahora.y, ahora.m, ahora.d);
  const minutosAhora = ahora.hh * 60 + ahora.mm;
  const nombres = {
    yo: [opciones.yo, ...(opciones.aliasYo || [])].filter(Boolean).map(s => s.toLowerCase()),
    otro: [opciones.otro, ...(opciones.aliasOtro || [])].filter(Boolean).map(s => s.toLowerCase())
  };
  const NOMBRES = [...nombres.yo, ...nombres.otro].map(n => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");

  let original = String(texto || "").replace(/\s+/g, " ").trim().replace(/^[¿¡]+/, "").replace(/[.!?¡¿…]+$/, "").trim();
  let trabajo = original.toLowerCase();
  if (trabajo.length !== original.length) original = trabajo;

  const r = { tipo: "tarea", titulo: "", fecha: null, hora: null, todoElDia: false, responsable: "ambos",
    congregacion: false, repeticion: "no", rota: false, avisos: [] };

  // Busca un patrón; si es válido, lo "tacha" del texto para que no quede en el título.
  const tomar = (patron, valido = () => true) => {
    const re = rx(patron);
    const m = re.exec(trabajo);
    if (!m || !valido(m)) return null;
    trabajo = trabajo.slice(0, m.index) + " ".repeat(m[0].length) + trabajo.slice(m.index + m[0].length);
    return m;
  };

  // ---------- Repetición ----------
  let fechaRep = null;
  if (tomar("\\b(?:todos\\s+los\\s+d[ií]as|cada\\s+d[ií]a|diariamente|a\\s+diario)\\b")) r.repeticion = "diaria";
  let m = tomar(`\\b(?:todos\\s+los|cada)\\s+${DIAS_RE}\\b`);
  if (m) { r.repeticion = "semanal"; const dif = (DIA_IDX(m[1]) - diaSemana(hoy) + 7) % 7; fechaRep = sumarDias(hoy, dif); }
  if (tomar("\\b(?:todas\\s+las\\s+semanas|cada\\s+semana|semanalmente)\\b")) r.repeticion = "semanal";
  if (tomar("\\b(?:todos\\s+los\\s+meses|cada\\s+mes|mensualmente)\\b")) r.repeticion = "mensual";
  m = tomar(`\\b(?:todos\\s+los|cada)\\s+(?:d[ií]as\\s+)?${NUM}(?:\\s+de\\s+cada\\s+mes)?\\b`, x => { const n = num(x[1]); return n >= 1 && n <= 31; });
  if (m) {
    r.repeticion = "mensual";
    const d = num(m[1]);
    const este = iso(ahora.y, ahora.m, Math.min(d, diasEnMes(ahora.y, ahora.m)));
    if (este >= hoy) fechaRep = este;
    else { const ny = ahora.m === 12 ? ahora.y + 1 : ahora.y, nm = ahora.m === 12 ? 1 : ahora.m + 1; fechaRep = iso(ny, nm, Math.min(d, diasEnMes(ny, nm))); }
  }
  if (tomar("\\b(?:rotando|rotar|turn[aá]ndonos|por\\s+turnos|alternando)\\b")) r.rota = true;

  // ---------- Hora ----------
  let h = null, min = 0, marca = null, pista = null;
  const leerMarca = t => {
    if (!t) return null;
    const s = sinTilde(t.toLowerCase());
    if (/^a/.test(s) || /manana|madrugada/.test(s)) return "am";
    return "pm";
  };
  if (tomar("\\btodo\\s+el\\s+d[ií]a\\b")) r.todoElDia = true;
  m = tomar(`\\b(?:(?:a|para|desde)\\s+las?\\s+|tipo\\s+|como\\s+a\\s+las?\\s+)?(\\d{1,2})[:.h](\\d{2})\\s*(?:hrs?\\.?|horas)?\\s*${MARCA}?`,
    x => +x[1] < 24 && +x[2] < 60);
  if (m) { h = +m[1]; min = +m[2]; marca = leerMarca(m[3]); }
  if (h == null) {
    m = tomar(`\\b(?:(?:a|para|desde)\\s+las?|tipo|como\\s+a\\s+las?|a\\s+eso\\s+de\\s+las?)\\s+${NUM}(?:\\s+(y\\s+media|y\\s+cuarto|menos\\s+cuarto|en\\s+punto|y\\s+(\\d{1,2})))?\\b\\s*(?:hrs?\\.?|horas)?\\s*${MARCA}?`,
      x => { const n = num(x[1]); return n != null && n <= 24; });
    if (m) {
      h = num(m[1]) % 24; marca = leerMarca(m[4]);
      const extra = (m[2] || "").toLowerCase();
      if (/media/.test(extra)) min = 30;
      else if (/menos/.test(extra)) { min = 45; h = (h + 23) % 24; }
      else if (/cuarto/.test(extra)) min = 15;
      else if (m[3]) min = Math.min(59, +m[3]);
    }
  }
  if (h == null) {
    m = tomar("\\b(\\d{1,2})\\s*(am|pm|a\\.\\s?m\\.|p\\.\\s?m\\.|hrs\\.?|horas)(?![\\p{L}])", x => +x[1] < 24);
    if (m) { h = +m[1]; marca = /hrs|horas/i.test(m[2]) ? null : leerMarca(m[2]); }
  }
  if (h == null && tomar("\\b(?:al\\s+|a\\s+)?mediod[ií]a\\b")) { h = 12; marca = "pm"; }
  if (h == null && tomar("\\b(?:a\\s+la\\s+)?medianoche\\b")) { h = 0; marca = "am"; }

  // Momento del día ("en la noche", "esta tarde"…): ayuda a decidir am/pm.
  let esHoyPorPeriodo = false;
  m = tomar("\\b(esta|en\\s+la|por\\s+la|en\\s+las|de)\\s+(noche|tarde|madrugada)\\b");
  if (m) { pista = /madrugada/i.test(m[2]) ? "am" : "pm"; if (/esta/i.test(m[1])) esHoyPorPeriodo = true; }
  m = tomar("\\b(esta|en\\s+la|por\\s+la|en\\s+las)\\s+ma(?:ñ|n)ana\\b");
  if (m) { pista = "am"; if (/esta/i.test(m[1])) esHoyPorPeriodo = true; }
  if (!pista) {
    const t = trabajo;
    if (/\b(?:cena|cenar|comida|noche|tomar once|la once|tarde|almuerzo|almorzar)\b/u.test(sinTilde(t))) pista = "pm";
    else if (/\b(?:desayuno|desayunar|madrugada)\b/u.test(sinTilde(t))) pista = "am";
  }

  // ---------- Fecha ----------
  let fecha = null;
  if (tomar("\\bpasado\\s+ma(?:ñ|n)ana\\b")) fecha = sumarDias(hoy, 2);
  if (!fecha && tomar("\\bma(?:ñ|n)ana\\b")) fecha = sumarDias(hoy, 1);
  if (!fecha && tomar("\\bhoy\\b")) fecha = hoy;
  if (!fecha) {
    m = tomar(`\\b(?:en|dentro\\s+de)\\s+${NUM}\\s+(d[ií]as?|semanas?|mes(?:es)?)\\b`);
    if (m) {
      const n = num(m[1]) ?? 1, u = sinTilde(m[2].toLowerCase());
      if (u.startsWith("dia")) fecha = sumarDias(hoy, n);
      else if (u.startsWith("semana")) fecha = sumarDias(hoy, 7 * n);
      else { const t = ahora.m - 1 + n; const y = ahora.y + Math.floor(t / 12), mm = t % 12 + 1; fecha = iso(y, mm, Math.min(ahora.d, diasEnMes(y, mm))); }
    }
  }
  if (!fecha) {
    m = tomar(`\\b(?:(el\\s+pr[oó]ximo|pr[oó]ximo|el\\s+otro|para\\s+el|este|esta|el)\\s+)?${DIAS_RE}(?:\\s+(que\\s+viene|pr[oó]ximo|de\\s+la\\s+(?:pr[oó]xima|otra)\\s+semana|subsiguiente))?\\b`);
    if (m) {
      const pre = (m[1] || "").toLowerCase(), post = (m[3] || "").toLowerCase();
      const objetivo = DIA_IDX(m[2]), dow = diaSemana(hoy);
      let dif = (objetivo - dow + 7) % 7;
      if (/otro/.test(pre) || /semana|subsiguiente/.test(post)) {
        const lunesProx = ((8 - dow) % 7) || 7;
        dif = lunesProx + (objetivo + 6) % 7;
      } else if (dif === 0 && !/^est/.test(pre)) dif = 7;
      fecha = sumarDias(hoy, dif);
    }
  }
  const anioPara = (mes, dia, anioTexto) => {
    if (anioTexto) return anioTexto.length === 2 ? 2000 + +anioTexto : +anioTexto;
    return iso(ahora.y, mes, dia) < hoy ? ahora.y + 1 : ahora.y;
  };
  const ponerFecha = (y, mes, dia, explicito) => {
    if (!esFechaValida(y, mes, dia)) { r.avisos.push(`La fecha ${dia} de ${MESES[mes - 1] || "?"} no existe; revisala.`); return null; }
    const f = iso(y, mes, dia);
    if (explicito && f < hoy) r.avisos.push("Esa fecha ya pasó; revisala.");
    return f;
  };
  if (!fecha) {
    m = tomar(`\\b(?:el\\s+)?(?:d[ií]a\\s+)?${NUM}\\s+de\\s+${MESES_RE}(?:\\s+(?:de|del)\\s+(\\d{4}))?\\b`, x => num(x[1]) != null);
    if (m) {
      const dia = num(m[1]);
      let mes = MESES.indexOf(m[2].toLowerCase()) + 1; if (!mes) mes = 9;
      fecha = ponerFecha(anioPara(mes, dia, m[3]), mes, dia, !!m[3]);
    }
  }
  if (!fecha) {
    m = tomar("\\b(?:el\\s+)?(\\d{1,2})[\\/-](\\d{1,2})(?:[\\/-](\\d{4}|\\d{2}))?\\b");
    if (m) fecha = ponerFecha(anioPara(+m[2], +m[1], m[3]), +m[2], +m[1], !!m[3]);
  }
  if (!fecha) {
    m = tomar(`\\bel\\s+(?:d[ií]a\\s+)?${NUM}\\b`, x => { const n = num(x[1]); return n >= 1 && n <= 31; });
    if (m) {
      const dia = num(m[1]);
      let y = ahora.y, mes = ahora.m;
      if (dia < ahora.d) { mes++; if (mes > 12) { mes = 1; y++; } }
      fecha = ponerFecha(y, mes, dia, false);
    }
  }
  if (!fecha && tomar("\\b(?:la\\s+)?(?:pr[oó]xima\\s+semana|semana\\s+que\\s+viene|otra\\s+semana)\\b")) {
    fecha = sumarDias(hoy, ((8 - diaSemana(hoy)) % 7) || 7);
  }
  if (!fecha && tomar("\\b(?:a\\s+|para\\s+)?fin\\s+de\\s+mes\\b")) fecha = iso(ahora.y, ahora.m, diasEnMes(ahora.y, ahora.m));
  if (!fecha && esHoyPorPeriodo) fecha = hoy;
  if (!fecha && fechaRep) fecha = fechaRep;

  // ---------- Resolver am/pm con el contexto de la fecha ----------
  if (h != null) {
    let hora = null;
    if (h > 12 || h === 0) hora = h;
    else if (marca === "pm" || (!marca && pista === "pm")) hora = h === 12 ? 12 : h + 12;
    else if (marca === "am" || (!marca && pista === "am")) hora = h === 12 ? 0 : h;
    const candidatas = hora != null ? [hora] : (h === 12 ? [12] : h <= 6 ? [h + 12] : [h, h + 12]);
    if (fecha) {
      if (fecha === hoy && candidatas.length > 1) hora = candidatas.find(c => c * 60 + min > minutosAhora) ?? candidatas[1];
      else hora = candidatas[0];
    } else {
      // Sin fecha: la próxima vez que llega esa hora.
      const futura = candidatas.find(c => c * 60 + min > minutosAhora);
      if (futura != null) { fecha = hoy; hora = futura; } else { fecha = sumarDias(hoy, 1); hora = candidatas[0]; }
    }
    r.hora = horaTexto(hora, min);
  }
  r.fecha = fecha || hoy;

  // ---------- Responsable ----------
  const quien = t => {
    const s = t.toLowerCase().replace(/\s+/g, " ");
    if (/^(m[ií]|yo)$/.test(s)) return "yo";
    if (/^(ambos|ambas|los dos|las dos|nosotros|nosotras)$/.test(s)) return "ambos";
    if (s === "ella" || s === "él") return "otro";
    if (nombres.yo.includes(s)) return "yo";
    if (nombres.otro.includes(s)) return "otro";
    return null;
  };
  const objetivoQuien = `(m[ií]|yo|ella|él|ambos|ambas|los\\s+dos|las\\s+dos|nosotros|nosotras${NOMBRES ? "|" + NOMBRES : ""})`;
  m = tomar(`\\b(?:para|le\\s+toca\\s+a|me\\s+toca\\s+a|responsable:?|encargad[oa]:?|que\\s+lo\\s+haga)\\s+${objetivoQuien}\\b`);
  if (m) r.responsable = quien(m[1]) || "ambos";
  else if ((m = tomar(`\\b(ella|él${NOMBRES ? "|" + NOMBRES : ""})\\s+(?:tiene\\s+que|debe)\\b`))) r.responsable = quien(m[1]) || "ambos";
  else if (tomar("\\b(?:me\\s+toca|tengo\\s+que|debo)\\b")) r.responsable = "yo";
  else if (tomar("\\b(?:nos\\s+toca|tenemos\\s+que|los\\s+dos|ambos)\\b")) r.responsable = "ambos";

  // ---------- Tipo y título ----------
  r.tipo = r.hora || r.todoElDia ? "evento" : "tarea";
  r.congregacion = PALABRAS_CONGRE.test(original);

  let titulo = "";
  for (let i = 0; i < original.length; i++) titulo += trabajo[i] === " " ? " " : original[i];
  titulo = titulo.replace(/\s+/g, " ").replace(/\s+([,.;:])/g, "$1").trim();
  const relleno = /^(?:(?:recu[eé]rdame|recordarme|recordar|anota(?:r|me)?|anot[aá]|agenda(?:r|me)?|agend[aá]|agrega(?:r)?|agreg[aá]|pon(?:er)?|crea(?:r)?|tengo|tenemos|hay|una\s+tarea|tarea|un\s+evento|evento|que|y|de|para|,|-|:)\s+)+/iu;
  for (let i = 0; i < 3; i++) {
    titulo = titulo.replace(relleno, "").replace(/^[,;:\-\s]+|[,;:\-\s]+$/g, "")
      .replace(/(?:\s+(?:y|de|a|para|en|el|la|con|que))+$/iu, "").trim();
  }
  if (!titulo) { titulo = r.tipo === "evento" ? "Evento" : "Tarea"; r.avisos.push("No entendí el título; escribilo."); }
  r.titulo = titulo.charAt(0).toUpperCase() + titulo.slice(1);
  return r;
}
