// Hogar — app principal (fase 1 + calendario + voz + seguridad).
import { auth, firebaseConfigurado, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut } from "./firebase.js";
import { DOMINIO_USUARIO, MINUTOS_BLOQUEO, VERSION, HORAS_CODIGO } from "./config.js";
import { h, $, vaciar, aviso, abrirHoja, cerrarHoja, confirmar, copiar, campo, segmentado, vacio } from "./ui.js";
import { hoyISO, partesAhora, formatoFecha, sumarDias } from "./fechas.js";
import { REPETICIONES, ordenarTareas, ESTADOS_INV } from "./tareas-logica.js";
import * as T from "./tareas.js";
import * as H from "./hogar.js";
import * as G from "./calendario.js";
import { parsear } from "./parser.js";
import { vozDisponible, escuchar } from "./voz.js";
import * as B from "./bloqueo.js";
import { registrarServiceWorker, instalar, puedeInstalar, yaInstalada, pasosManuales, alCambiarInstalable } from "./pwa.js";

// ---------- Estado en memoria ----------
const S = {
  user: null, config: null, vista: "hoy", filtroTareas: "pendientes",
  pendientes: [], hechas: [], invitaciones: [], eventos: [], eventosEn: 0, cargandoEventos: false, errorEventos: "",
  bloqueado: false, enApp: false, ocultoDesde: 0, desuscribir: [], ofrecerBloqueo: false,
  invCodigo: null, union: null, calendarios: []
};

const correo = u => String(u).trim().toLowerCase().replace(/[^a-z0-9._-]/g, "") + DOMINIO_USUARIO;
const usuarioDe = user => (user?.email || "").replace(DOMINIO_USUARIO, "");
const capital = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
const yo = () => S.user?.uid;
const otro = () => !S.config ? null : (yo() === S.config.duenio ? S.config.miembro : S.config.duenio);
const hoy = () => hoyISO();
function nombre(uid) {
  if (!uid || uid === "ambos") return "Ambos";
  const n = S.config?.nombres?.[uid];
  if (n) return n;
  if (S.config && uid === S.config.duenio) return "Dueño";
  if (S.config && uid === S.config.miembro) return "Miembro";
  return "Ex integrante";
}
const opcionesResponsable = () => {
  const o = [[S.config.duenio, nombre(S.config.duenio)]];
  if (S.config.miembro) o.push([S.config.miembro, nombre(S.config.miembro)]);
  o.push(["ambos", "Ambos"]);
  return o;
};

const ERRORES = {
  "auth/invalid-credential": "Usuario o contraseña incorrectos.",
  "auth/wrong-password": "Usuario o contraseña incorrectos.",
  "auth/user-not-found": "Usuario o contraseña incorrectos.",
  "auth/invalid-email": "Ese usuario no es válido (solo letras, números, punto, guion).",
  "auth/too-many-requests": "Demasiados intentos. Esperá unos minutos.",
  "auth/email-already-in-use": "Ese usuario ya existe. Elegí otro o ingresá con él.",
  "auth/weak-password": "La contraseña debe tener al menos 6 caracteres.",
  "auth/network-request-failed": "Sin conexión. Probá de nuevo.",
  "auth/operation-not-allowed": "El ingreso con usuario y contraseña no está activado en Firebase (LEEME, paso 3).",
  "auth/api-key-not-valid.-please-pass-a-valid-api-key.": "Falta configurar Firebase (LEEME, paso 2).",
  "permission-denied": "Permiso denegado.",
  "unavailable": "Sin conexión con la base de datos. Probá de nuevo.",
  "codigo-invalido": "El código no es válido."
};
const msg = e => ERRORES[e?.code] || e?.message || "No se pudo completar. Probá de nuevo.";

// ---------- Pantallas ----------
const PANTALLAS = ["s-carga", "s-login", "s-registro", "s-sinhogar", "s-bloqueo", "s-app"];
function pantalla(id) {
  for (const p of PANTALLAS) $(p).hidden = p !== id;
  $("fab").hidden = id !== "s-app";
  $("nav").hidden = id !== "s-app";
}

// ---------- Tema ----------
function pintarTema() {
  const claro = document.documentElement.classList.contains("claro");
  $("tema").textContent = claro ? "🌙" : "☀️";
  $("tema").setAttribute("aria-label", claro ? "Usar modo oscuro" : "Usar modo claro");
  document.querySelector('meta[name="theme-color"]').setAttribute("content", claro ? "#f7f5f0" : "#15181d");
}
function cambiarTema(claro) {
  document.documentElement.classList.toggle("claro", claro);
  try { localStorage.setItem("hogar:tema", claro ? "claro" : "oscuro"); } catch { /* sin almacenamiento */ }
  pintarTema();
}

// ---------- Ingreso ----------
function mostrarLogin(error = "") {
  pantalla("s-login");
  $("le").textContent = error || (firebaseConfigurado ? "" : "Falta pegar la configuración de Firebase en config.js (LEEME, paso 2).");
  // Configuración inicial: mientras no haya UID de dueño, se permite crear la cuenta del dueño.
  const modoDuenio = !S.invCodigo && !H.duenioConfigurado;
  $("irRegistro").hidden = !S.invCodigo && !modoDuenio;
  $("irRegistro").textContent = modoDuenio ? "Configuración inicial: crear la cuenta del dueño" : "Crear mi cuenta con la invitación";
  $("lInv").hidden = !S.invCodigo;
}
$("fLogin").addEventListener("submit", async e => {
  e.preventDefault();
  if (!firebaseConfigurado) { $("le").textContent = "Falta configurar Firebase (LEEME, paso 2)."; return; }
  $("le").textContent = "Entrando…"; $("lb").disabled = true;
  try { await signInWithEmailAndPassword(auth, correo($("lu").value), $("lp").value); $("lp").value = ""; }
  catch (er) { $("le").textContent = msg(er); }
  finally { $("lb").disabled = false; }
});
$("irRegistro").addEventListener("click", () => {
  const modoDuenio = !S.invCodigo && !H.duenioConfigurado;
  document.querySelector("#fRegistro h1").textContent = modoDuenio ? "Cuenta del dueño" : "Te invitaron";
  document.querySelector("#fRegistro p").textContent = modoDuenio ? "Configuración inicial: creá tu usuario. Después pasá tu UID para activar el hogar." : "Creá tu usuario para unirte al hogar.";
  $("rb").textContent = modoDuenio ? "Crear cuenta" : "Crear cuenta y unirme";
  pantalla("s-registro"); $("re").textContent = "";
});
$("irLogin").addEventListener("click", () => mostrarLogin());

// Registro SOLO con invitación (?inv=CODIGO). No hay registro público.
$("fRegistro").addEventListener("submit", async e => {
  e.preventDefault();
  const n = $("rn").value.trim(), u = $("ru").value.trim(), p1 = $("rp").value, p2 = $("rp2").value;
  if (!S.invCodigo && H.duenioConfigurado) { $("re").textContent = "Necesitás un enlace de invitación."; return; }
  if (!/^[A-Za-z0-9._-]{3,30}$/.test(u)) { $("re").textContent = "Usuario: 3 a 30 letras o números, sin espacios."; return; }
  if (p1.length < 6) { $("re").textContent = "La contraseña debe tener al menos 6 caracteres."; return; }
  if (p1 !== p2) { $("re").textContent = "Las contraseñas no coinciden."; return; }
  $("re").textContent = "Creando tu cuenta…"; $("rb").disabled = true;
  S.union = S.invCodigo ? { codigo: S.invCodigo, nombre: n } : null;
  try { await createUserWithEmailAndPassword(auth, correo(u), p1); $("rp").value = $("rp2").value = ""; }
  catch (er) { S.union = null; $("re").textContent = msg(er); }
  finally { $("rb").disabled = false; }
});

// ---------- Sin hogar: mostrar UID y unirse con código ----------
function mostrarSinHogar(texto = "") {
  pantalla("s-sinhogar");
  $("shTexto").textContent = texto || "Esta cuenta no tiene acceso al hogar.";
  $("shUid").textContent = yo() || "";
  $("shDuenio").hidden = H.duenioConfigurado;
  $("shCodigo").value = S.invCodigo || "";
  $("shNombre").value = capital(usuarioDe(S.user));
  $("shErr").textContent = "";
}
$("shCopiar").addEventListener("click", () => copiar(yo() || ""));
$("shSalir").addEventListener("click", () => cerrarSesion());
$("fUnirse").addEventListener("submit", async e => {
  e.preventDefault();
  $("shErr").textContent = "Uniéndote…";
  try {
    await H.unirse($("shCodigo").value, $("shNombre").value);
    olvidarInvitacion();
    await entrarHogar();
  } catch (er) {
    $("shErr").textContent = er.code === "permission-denied" || er.code === "not-found" || er.code === "codigo-invalido"
      ? "El código no sirve: puede estar vencido, anulado, ya usado, o el hogar ya tiene sus dos integrantes. Pedí uno nuevo."
      : msg(er);
  }
});

function olvidarInvitacion() { S.invCodigo = null; try { sessionStorage.removeItem("hogar:inv"); } catch { /* sin almacenamiento */ } }

// ---------- Sesión ----------
function limpiarSesion() {
  S.desuscribir.forEach(f => { try { f(); } catch { /* ya cerrada */ } });
  S.desuscribir = [];
  Object.assign(S, { config: null, pendientes: [], hechas: [], invitaciones: [], eventos: [], eventosEn: 0, errorEventos: "", enApp: false, bloqueado: false, calendarios: [] });
  G.olvidar();
  cerrarHoja();
  vaciar($("contenido"));
}
async function cerrarSesion() {
  limpiarSesion();
  await signOut(auth).catch(() => {});
}

onAuthStateChanged(auth, async user => {
  limpiarSesion();
  S.user = user;
  if (!user) { if ($("s-registro").hidden) mostrarLogin(); return; }
  if (B.bloqueoActivo(user.uid)) { mostrarBloqueo(true); return; }
  await entrarHogar();
});

async function entrarHogar() {
  pantalla("s-carga");
  let config;
  try {
    config = await Promise.race([
      H.asegurarConfig(capital(usuarioDe(S.user))),
      new Promise((_, no) => setTimeout(() => no(Object.assign(new Error("sin respuesta"), { code: "tiempo" })), 15000))
    ]);
  } catch (e) {
    if (e.code === "tiempo") { mostrarSinHogar("La base de datos no responde (¿Firestore creado?). Tu código está abajo; podés reintentar más tarde."); return; }
    if (e.code !== "permission-denied") { mostrarErrorCarga(msg(e)); return; }
    if (S.union) {
      const u = S.union; S.union = null;
      try { await H.unirse(u.codigo, u.nombre); olvidarInvitacion(); config = await H.asegurarConfig(); }
      catch { mostrarSinHogar("Tu cuenta quedó creada, pero el código no sirvió (vencido, anulado o ya usado). Pedí un código nuevo y pegalo aquí."); return; }
    } else { mostrarSinHogar(); return; }
  }
  iniciarApp(config);
}

function mostrarErrorCarga(texto) {
  pantalla("s-carga");
  vaciar($("cargaTexto"), h("span", { text: texto }), h("br"),
    h("button", { class: "prin", text: "Reintentar", onclick: () => entrarHogar() }),
    h("button", { class: "link", text: "Cerrar sesión", onclick: () => cerrarSesion() }));
}

// El calendario Familia vive en hogar/config.calendarId (lo elige el dueño en Ajustes).
function aplicarCalendario(c) {
  if (G.usarCalendario(c?.calendarId || "")) {
    S.eventos = []; S.eventosEn = 0; S.errorEventos = "";
    if (G.estado().conectado && G.estado().calendario) cargarEventos();
  }
}

async function iniciarApp(config) {
  S.config = config;
  aplicarCalendario(config);
  S.enApp = true;
  const err = e => {
    if (e?.code === "permission-denied") { limpiarSesion(); S.enApp = false; mostrarSinHogar("Ya no sos parte de este hogar."); }
    else aviso("Se perdió la conexión en tiempo real. Reintentando…");
  };
  S.desuscribir.push(H.escucharConfig(c => { if (!c) return; S.config = c; aplicarCalendario(c); render(); }, err));
  S.desuscribir.push(T.escucharTareas(l => { S.pendientes = l; render(); }, l => { S.hechas = l; render(); }, err));
  S.desuscribir.push(T.escucharInvitaciones(l => { S.invitaciones = l; render(); }, err));
  S.desuscribir.push(G.alCambiarEstado(() => render()));
  G.preparar().catch(() => {});
  S.ofrecerBloqueo = !B.bloqueoActivo(yo()) && B.ofrecerBloqueo(yo()) && await B.bloqueoDisponible();
  pantalla("s-app");
  irA(S.vista || "hoy");
}

// ---------- Bloqueo biométrico ----------
function mostrarBloqueo(auto = false) {
  S.bloqueado = true;
  cerrarHoja();
  vaciar($("contenido"));
  pantalla("s-bloqueo");
  $("bqErr").textContent = "";
  $("bqSalir").hidden = true;
  if (auto) setTimeout(() => intentarDesbloqueo(true), 300);
}
async function intentarDesbloqueo(silencioso = false) {
  $("bqErr").textContent = "";
  try {
    await B.desbloquear(yo());
    S.bloqueado = false;
    if (S.enApp) { pantalla("s-app"); render(); } else await entrarHogar();
  } catch (e) {
    if (silencioso && e?.name === "NotAllowedError") { $("bqErr").textContent = "Tocá Desbloquear para usar tu huella, rostro o PIN."; $("bqSalir").hidden = false; return; }
    $("bqErr").textContent = e?.name === "NotAllowedError" ? "Se canceló o no se reconoció." : "No se pudo verificar el desbloqueo.";
    $("bqSalir").hidden = false;
  }
}
$("bqBoton").addEventListener("click", () => intentarDesbloqueo());
$("bqSalir").addEventListener("click", async () => {
  // Única salida si falla: cerrar sesión y volver a entrar con contraseña (se quita el bloqueo de este teléfono).
  B.borrarBloqueo(yo());
  await cerrarSesion();
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") { S.ocultoDesde = Date.now(); return; }
  if (S.user && !S.bloqueado && B.bloqueoActivo(yo()) && S.ocultoDesde && Date.now() - S.ocultoDesde >= MINUTOS_BLOQUEO * 60e3) mostrarBloqueo(true);
  S.ocultoDesde = 0;
});

// ---------- Navegación ----------
const TITULOS = { hoy: "Hoy", tareas: "Tareas", calendario: "Calendario", invitaciones: "Invitaciones", ajustes: "Ajustes" };
function irA(vista) {
  S.vista = vista;
  document.querySelectorAll("#nav button").forEach(b => b.classList.toggle("on", b.dataset.vista === vista));
  if ((vista === "calendario" || vista === "hoy") && G.estado().conectado && G.estado().calendario && Date.now() - S.eventosEn > 5 * 60e3) cargarEventos();
  render();
  window.scrollTo(0, 0);
}
document.querySelectorAll("#nav button").forEach(b => b.addEventListener("click", () => irA(b.dataset.vista)));
$("ajustes").addEventListener("click", () => irA("ajustes"));
$("tema").addEventListener("click", () => cambiarTema(!document.documentElement.classList.contains("claro")));
$("fab").addEventListener("click", () => abrirDictado());

function render() {
  if (!S.enApp || S.bloqueado || !S.config) return;
  $("titulo").textContent = TITULOS[S.vista];
  const n = contarPendientesInv();
  const badge = $("badgeInv"); badge.textContent = n ? String(n) : ""; badge.hidden = !n;
  const c = $("contenido");
  const vistas = { hoy: vistaHoy, tareas: vistaTareas, calendario: vistaCalendario, invitaciones: vistaInvitaciones, ajustes: vistaAjustes };
  vaciar(c, vistas[S.vista]());
}

// ---------- Componentes ----------
function chipResponsable(uid) {
  return h("span", { class: `chip ${uid === "ambos" ? "ambos" : uid === yo() ? "mio" : "otro"}`, text: nombre(uid) });
}
function registro(item) {
  const f = t => t?.toDate ? t.toDate().toLocaleString("es-CL", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "America/Santiago" }) : "";
  return h("p", { class: "registro" },
    `Creado por ${nombre(item.creadoPor)}${item.creado ? " · " + f(item.creado) : ""}`,
    item.modificadoPor && item.modificado ? h("br") : null,
    item.modificadoPor && item.modificado ? `Modificado por ${nombre(item.modificadoPor)} · ${f(item.modificado)}` : null);
}

function bannerGoogle({ compacto = false } = {}) {
  const e = G.estado();
  if (!e.configurado) return compacto ? null : h("div", { class: "banner" }, h("p", { text: "Calendario sin configurar: falta el ID de cliente de Google (LEEME, paso 10)." }));
  if (!e.calendario) return bannerSinCalendario();
  if (e.conectado && !e.pendientes.length) return null;
  const caja = h("div", { class: `banner ${e.pendientes.length ? "alerta" : ""}` });
  if (e.pendientes.length) {
    caja.append(h("p", { text: e.pendientes.length === 1 ? "Hay un cambio esperando para guardarse en Google Calendar:" : `Hay ${e.pendientes.length} cambios esperando para guardarse en Google Calendar:` }),
      h("ul", {}, e.pendientes.map(p => h("li", { text: p }))));
  } else if (e.huboConexion) caja.append(h("p", { text: "La conexión con Google venció (dura cerca de una hora)." }));
  else caja.append(h("p", { text: compacto ? "Conectá Google para ver los eventos del calendario Familia." : "Conectá tu cuenta de Google para leer y escribir el calendario Familia." }));
  caja.append(h("button", { class: "prin grande", text: e.huboConexion || e.pendientes.length ? "Reconectar con Google" : "Conectar con Google", onclick: conectarGoogle }));
  return caja;
}
function bannerSinCalendario() {
  const soyDuenio = yo() === S.config?.duenio;
  return h("div", { class: "banner alerta" },
    h("p", { text: soyDuenio ? "Falta elegir el calendario Familia. Hacelo en Ajustes → Google Calendar." : "Falta que el dueño elija el calendario Familia en Ajustes." }),
    soyDuenio ? h("button", { class: "prin grande", text: "Ir a Ajustes", onclick: () => irA("ajustes") }) : null);
}
async function conectarGoogle() {
  try {
    const habiaPendientes = G.estado().pendientes.length;
    await G.conectar({ lista: yo() === S.config?.duenio });
    if (habiaPendientes) aviso(G.estado().pendientes.length ? "Algunos cambios no se pudieron guardar." : "Listo: se guardó lo que estaba pendiente.");
    else aviso("Conectado con Google Calendar");
    if (G.estado().calendario) await cargarEventos(); else render();
  } catch (e) { aviso(e.message); }
}
async function cargarEventos() {
  if (S.cargandoEventos || !G.estado().calendario) return;
  S.cargandoEventos = true; S.errorEventos = "";
  try { S.eventos = await G.listarEventos(30); S.eventosEn = Date.now(); }
  catch (e) { if (e.code !== "reconectar") S.errorEventos = e.message; }
  finally { S.cargandoEventos = false; render(); }
}

function filaTarea(t, { mostrarFecha = true } = {}) {
  const atrasada = !t.hecha && t.fecha < hoy();
  return h("div", { class: `item ${t.hecha ? "hecha" : ""} ${atrasada ? "atrasada" : ""}` },
    h("button", { class: "check", "aria-label": t.hecha ? "Marcar como pendiente" : "Marcar como hecha", text: t.hecha ? "✓" : "",
      onclick: ev => { ev.stopPropagation(); t.hecha ? deshacer(t) : completar(t); } }),
    h("button", { class: "item-cuerpo", onclick: () => formTarea(t) },
      h("span", { class: "item-titulo", text: t.titulo }),
      h("span", { class: "item-meta" },
        mostrarFecha ? h("span", { text: (atrasada ? "Atrasada · " : "") + formatoFecha(t.fecha, { corto: true, hoy: hoy() }) }) : null,
        chipResponsable(t.responsable),
        t.repeticion && t.repeticion !== "no" ? h("span", { class: "rep", text: `↻ ${REPETICIONES[t.repeticion]}${t.rota ? " · rota" : ""}` }) : null,
        t.hecha && t.hechaPor ? h("span", { text: `Hecha por ${nombre(t.hechaPor)}` }) : null)));
}
async function completar(t) {
  try {
    const sig = await T.completarTarea(t.id, { hoy: hoy(), duenio: S.config.duenio, miembro: S.config.miembro });
    aviso(sig ? "¡Hecha! Se agendó la siguiente." : "¡Hecha!", { accion: { texto: "Deshacer", fn: () => deshacer(t) } });
  } catch (e) { aviso(msg(e)); }
}
async function deshacer(t) { try { await T.deshacerTarea(t.id); } catch (e) { aviso(msg(e)); } }

function filaEvento(ev, { mostrarFecha = false } = {}) {
  const color = ev.colorId ? G.COLORES_GOOGLE[ev.colorId] : null;
  return h("button", { class: `item evento ${ev.congregacion ? "congre" : ""}`, style: color ? { "--color-ev": color } : {}, onclick: () => formEvento(ev) },
    h("span", { class: "hora", text: ev.todoElDia ? "Todo el día" : ev.hora }),
    h("span", { class: "item-cuerpo" },
      h("span", { class: "item-titulo", text: ev.titulo }),
      h("span", { class: "item-meta" },
        mostrarFecha ? h("span", { text: formatoFecha(ev.fecha, { corto: true, hoy: hoy() }) }) : null,
        ev.congregacion ? h("span", { class: "chip congre", text: "Congregación" }) : null,
        ev.responsable && ev.responsable !== "ambos" ? chipResponsable(ev.responsable) : null)));
}

function seccion(titulo, ...hijos) { return h("section", {}, h("h2", { text: titulo }), ...hijos); }

// ---------- Vista Hoy ----------
function vistaHoy() {
  const d = hoy();
  const frag = h("div", { class: "vista" });
  frag.append(h("p", { class: "saludo" }, h("b", { text: `Hola, ${nombre(yo())}` }), h("span", { text: capital(formatoFecha(d)) })));

  if (S.ofrecerBloqueo) {
    frag.append(h("div", { class: "banner" },
      h("p", { text: "¿Proteger Hogar con tu huella, rostro o PIN del teléfono? Se pedirá al abrir la app y al volver después de 2 minutos." }),
      h("div", { class: "fila-botones" },
        h("button", { text: "Ahora no", onclick: () => { B.noOfrecerMas(yo()); S.ofrecerBloqueo = false; render(); } }),
        h("button", { class: "prin", text: "Activar", onclick: activarBloqueo }))));
  }
  if (!S.config.miembro && yo() === S.config.duenio) {
    frag.append(h("div", { class: "banner suave" }, h("p", { text: "Todavía estás solo en el hogar. Invitá a la otra persona desde Ajustes." }),
      h("button", { text: "Ir a Ajustes", onclick: () => irA("ajustes") })));
  }

  const inv = invitacionesParaActuar();
  if (inv.length) frag.append(seccion("Invitaciones", ...inv.map(tarjetaInvitacion)));

  const deHoy = ordenarTareas(S.pendientes.filter(t => t.fecha <= d));
  frag.append(seccion("Tareas de hoy", deHoy.length ? h("div", { class: "lista" }, deHoy.map(t => filaTarea(t, { mostrarFecha: t.fecha < d }))) : vacio("Nada pendiente para hoy.")));

  const ban = bannerGoogle({ compacto: true });
  const evs = S.eventos.filter(e => e.fecha === d || e.fecha === sumarDias(d, 1) || (e.fecha < d && e.fechaFin >= d));
  const secEv = seccion("Eventos de hoy y mañana");
  if (!G.estado().configurado) secEv.append(vacio("El calendario Familia todavía no está configurado."));
  if (ban) secEv.append(ban);
  if (G.estado().calendario && (G.estado().conectado || S.eventos.length)) {
    if (S.cargandoEventos && !S.eventos.length) secEv.append(vacio("Cargando eventos…"));
    else if (!evs.length) secEv.append(vacio("Sin eventos hoy ni mañana."));
    else {
      for (const dia of [d, sumarDias(d, 1)]) {
        const lista = evs.filter(e => e.fecha === dia || (e.fecha < dia && e.fechaFin >= dia));
        if (lista.length) secEv.append(h("h3", { text: formatoFecha(dia, { hoy: d }) }), h("div", { class: "lista" }, lista.map(e => filaEvento(e))));
      }
    }
  }
  frag.append(secEv);

  const hechasHoy = S.hechas.filter(t => t.hechaEn?.toDate && partesFecha(t.hechaEn.toDate()) === d);
  if (hechasHoy.length) frag.append(seccion("Hechas hoy", h("div", { class: "lista" }, hechasHoy.map(t => filaTarea(t, { mostrarFecha: false })))));
  return frag;
}
const partesFecha = dt => { const p = partesAhora(dt); return `${p.y}-${String(p.m).padStart(2, "0")}-${String(p.d).padStart(2, "0")}`; };

// ---------- Vista Tareas ----------
function vistaTareas() {
  const frag = h("div", { class: "vista" });
  const filtros = segmentado([["pendientes", "Pendientes"], ["mias", "Mías"], ["hechas", "Hechas"]], S.filtroTareas, v => { S.filtroTareas = v; render(); });
  frag.append(h("div", { class: "barra-acciones" }, filtros.nodo, h("button", { class: "prin", text: "+ Nueva", onclick: () => formTarea(null) })));
  const d = hoy();
  if (S.filtroTareas === "hechas") {
    frag.append(S.hechas.length ? h("div", { class: "lista" }, S.hechas.map(t => filaTarea(t))) : vacio("Todavía no hay tareas hechas."));
    return frag;
  }
  let lista = ordenarTareas(S.pendientes);
  if (S.filtroTareas === "mias") lista = lista.filter(t => t.responsable === yo() || t.responsable === "ambos");
  if (!lista.length) { frag.append(vacio("No hay tareas pendientes. Tocá el micrófono o «+ Nueva».")); return frag; }
  const grupos = new Map();
  for (const t of lista) {
    const k = t.fecha < d ? "Atrasadas" : capital(formatoFecha(t.fecha, { hoy: d }));
    if (!grupos.has(k)) grupos.set(k, []);
    grupos.get(k).push(t);
  }
  for (const [k, ts] of grupos) frag.append(seccion(k, h("div", { class: "lista" }, ts.map(t => filaTarea(t, { mostrarFecha: k === "Atrasadas" })))));
  return frag;
}

function formTarea(t) {
  const nueva = !t;
  t = t || { titulo: "", fecha: hoy(), responsable: "ambos", repeticion: "no", rota: false, notas: "" };
  const titulo = h("input", { value: t.titulo, maxlength: 140, required: true, placeholder: "Ej: lavar los platos" });
  const fecha = h("input", { type: "date", value: t.fecha, required: true });
  const diaTxt = h("small", { class: "dia-semana", text: formatoFecha(t.fecha, { hoy: hoy() }) });
  fecha.addEventListener("input", () => { diaTxt.textContent = fecha.value ? formatoFecha(fecha.value, { hoy: hoy() }) : ""; });
  const resp = segmentado(opcionesResponsable(), t.responsable, () => pintarRota());
  const rep = h("select", {}, Object.entries(REPETICIONES).map(([v, txt]) => h("option", { value: v, text: txt, selected: v === (t.repeticion || "no") })));
  const rota = h("input", { type: "checkbox", checked: !!t.rota });
  const rotaAyuda = h("small", {});
  const filaRota = h("label", { class: "check-linea" }, rota, h("span", { text: "Rotar entre los dos (la siguiente le toca al otro)" }));
  const pintarRota = () => {
    const repite = rep.value !== "no";
    filaRota.hidden = !repite || !S.config.miembro;
    rotaAyuda.textContent = repite && rota.checked && resp.valor() === "ambos" ? "Para rotar, elegí quién empieza (no «Ambos»)." : "";
  };
  rep.addEventListener("change", pintarRota); rota.addEventListener("change", pintarRota);
  const notas = h("textarea", { rows: 2, maxlength: 1000, placeholder: "Notas (opcional)" }); notas.value = t.notas || "";

  const guardar = async ev => {
    ev.preventDefault();
    const datos = { titulo: titulo.value, fecha: fecha.value, responsable: resp.valor(), repeticion: rep.value, rota: rota.checked, notas: notas.value, diaMes: t.diaMes };
    if (datos.rota && datos.responsable === "ambos") { aviso("Para rotar, elegí quién empieza."); return; }
    try { nueva ? await T.crearTarea(datos) : await T.editarTarea(t.id, datos); cerrarHoja(); aviso(nueva ? "Tarea creada" : "Cambios guardados"); }
    catch (e) { aviso(msg(e)); }
  };
  const acciones = h("div", { class: "fila-botones" });
  if (!nueva) {
    acciones.append(h("button", { type: "button", class: "peligro", text: "Borrar", onclick: async () => {
      if (await confirmar(`¿Borrar «${t.titulo}»?`, { si: "Borrar", peligro: true })) { try { await T.borrarTarea(t.id); cerrarHoja(); aviso("Tarea borrada"); } catch (e) { aviso(msg(e)); } }
    } }));
    if (otro()) acciones.append(h("button", { type: "button", text: `Invitar a ${nombre(otro())}`, onclick: () => invitarA("tarea", { id: t.id, titulo: t.titulo, fecha: t.fecha }) }));
    if (!t.hecha) acciones.append(h("button", { type: "button", text: "Completar", onclick: () => { cerrarHoja(); completar(t); } }));
  }
  acciones.append(h("button", { class: "prin", text: nueva ? "Crear tarea" : "Guardar" }));
  const form = h("form", { class: "form", onsubmit: guardar },
    campo("Qué hay que hacer", titulo),
    campo("Fecha", fecha), diaTxt,
    campo("Responsable", resp.nodo),
    campo("Repetición", rep), filaRota, rotaAyuda,
    campo("Notas", notas),
    acciones,
    !nueva ? registro(t) : null);
  abrirHoja(nueva ? "Nueva tarea" : "Editar tarea", form);
  pintarRota();
}

// ---------- Vista Calendario ----------
function vistaCalendario() {
  const frag = h("div", { class: "vista" });
  const ban = bannerGoogle();
  if (ban) frag.append(ban);
  const e = G.estado();
  frag.append(h("div", { class: "barra-acciones" },
    h("p", { class: "nota", text: "Calendario Familia · próximos 30 días" }),
    h("button", { text: "Actualizar", disabled: !e.conectado || !e.calendario, onclick: () => cargarEventos() }),
    h("button", { class: "prin", text: "+ Evento", disabled: !e.configurado || !e.calendario, onclick: () => formEvento(null) })));
  if (!e.calendario) return frag;
  if (S.errorEventos) frag.append(h("p", { class: "error", text: S.errorEventos }));
  if (!e.conectado && !S.eventos.length) return frag;
  if (S.cargandoEventos && !S.eventos.length) { frag.append(vacio("Cargando eventos…")); return frag; }
  if (!S.eventos.length) { frag.append(vacio("No hay eventos en los próximos 30 días.")); return frag; }
  const d = hoy();
  const grupos = new Map();
  for (const ev of S.eventos) { const k = ev.fecha < d ? d : ev.fecha; if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(ev); }
  for (const [dia, lista] of grupos) frag.append(seccion(capital(formatoFecha(dia, { hoy: d })), h("div", { class: "lista" }, lista.map(ev => filaEvento(ev)))));
  return frag;
}

function formEvento(ev, borrador = null) {
  const nuevo = !ev;
  const base = ev || borrador || { titulo: "", fecha: hoy(), hora: "20:00", todoElDia: false, responsable: "ambos", congregacion: false, notas: "", repeticion: "no" };
  const titulo = h("input", { value: base.titulo, maxlength: 200, required: true, placeholder: "Ej: cena con mis papás" });
  const fecha = h("input", { type: "date", value: base.fecha, required: true });
  const diaTxt = h("small", { class: "dia-semana", text: formatoFecha(base.fecha, { hoy: hoy() }) });
  fecha.addEventListener("input", () => { diaTxt.textContent = fecha.value ? formatoFecha(fecha.value, { hoy: hoy() }) : ""; });
  const todo = h("input", { type: "checkbox", checked: !!base.todoElDia });
  const hora = h("input", { type: "time", value: base.hora || "20:00" });
  const horaFin = h("input", { type: "time", value: base.horaFin || "" });
  const filaHoras = h("div", { class: "dos-columnas" }, campo("Hora", hora), campo("Termina (opcional)", horaFin));
  const pintarTodo = () => { filaHoras.hidden = todo.checked; };
  todo.addEventListener("change", pintarTodo);
  const resp = segmentado(opcionesResponsable(), base.responsable && (base.responsable === "ambos" || S.config.nombres?.[base.responsable]) ? base.responsable : "ambos");
  const congre = h("input", { type: "checkbox", checked: !!base.congregacion });
  const rep = h("select", {}, Object.entries(REPETICIONES).map(([v, txt]) => h("option", { value: v, text: txt, selected: v === (base.repeticion || "no") })));
  const notas = h("textarea", { rows: 2, maxlength: 2000, placeholder: "Notas (opcional)" }); notas.value = base.notas || "";

  const guardar = async e => {
    e.preventDefault();
    const datos = { titulo: titulo.value.trim(), fecha: fecha.value, hora: todo.checked ? null : hora.value, horaFin: todo.checked ? null : horaFin.value || null,
      todoElDia: todo.checked, responsable: resp.valor(), responsableNombre: nombre(resp.valor()), congregacion: congre.checked, notas: notas.value, repeticion: nuevo ? rep.value : "no" };
    if (!datos.todoElDia && !datos.hora) { aviso("Falta la hora (o marcá «Todo el día»)."); return; }
    await guardarEvento(ev, datos);
  };
  const acciones = h("div", { class: "fila-botones" });
  if (!nuevo) {
    acciones.append(h("button", { type: "button", class: "peligro", text: "Borrar", onclick: async () => {
      if (!(await confirmar(`¿Borrar «${ev.titulo}» del calendario Familia?${ev.recurrente ? " (solo esta vez)" : ""}`, { si: "Borrar", peligro: true }))) return;
      try {
        const r = await G.borrarEvento(ev.id, ev.titulo);
        cerrarHoja();
        if (r.pendiente) aviso("Se borrará al reconectar con Google.");
        else { S.eventos = S.eventos.filter(x => x.id !== ev.id); aviso("Evento borrado"); render(); }
      } catch (er) { aviso(msg(er)); }
    } }));
    if (otro()) acciones.append(h("button", { type: "button", text: `Invitar a ${nombre(otro())}`, onclick: () => invitarA("evento", { id: ev.id, titulo: ev.titulo, fecha: ev.fecha, hora: ev.hora }) }));
  }
  acciones.append(h("button", { class: "prin", text: nuevo ? "Guardar en Google" : "Guardar" }));
  const form = h("form", { class: "form", onsubmit: guardar },
    campo("Evento", titulo), campo("Fecha", fecha), diaTxt,
    h("label", { class: "check-linea" }, todo, h("span", { text: "Todo el día" })), filaHoras,
    campo("Responsable", resp.nodo),
    h("label", { class: "check-linea congre-linea" }, congre, h("span", { text: "Congregación (reuniones, predicación, asignaciones) — color propio" })),
    nuevo ? campo("Repetición", rep) : null,
    campo("Notas", notas),
    h("p", { class: "nota", text: "Usa el recordatorio por defecto de Google Calendar." }),
    acciones,
    !nuevo && ev.enlace ? h("a", { class: "link", href: ev.enlace, target: "_blank", rel: "noopener noreferrer", text: "Abrir en Google Calendar" }) : null,
    !nuevo && ev.recurrente ? h("p", { class: "nota", text: "Evento repetido: los cambios aplican solo a esta fecha." }) : null);
  abrirHoja(nuevo ? "Nuevo evento" : "Editar evento", form);
  pintarTodo();
}

async function guardarEvento(ev, datos) {
  try {
    const r = ev ? await G.editarEvento(ev.id, datos) : await G.crearEvento(datos);
    cerrarHoja();
    if (r.pendiente) {
      aviso("Quedó guardado en la app hasta reconectar con Google. No se pierde mientras no cierres la app.", { accion: { texto: "Reconectar", fn: conectarGoogle } });
      render();
    } else {
      aviso(ev ? "Cambios guardados en Google Calendar" : "Evento guardado en Google Calendar");
      cargarEventos();
    }
  } catch (e) { aviso(msg(e)); }
}

// ---------- Invitaciones ----------
const invitacionesParaActuar = () => S.invitaciones.filter(i => (i.para === yo() && i.estado === "pendiente") || (i.de === yo() && i.estado === "otro_dia"));
const contarPendientesInv = () => invitacionesParaActuar().length;

async function invitarA(tipo, { id, titulo, fecha, hora = null }) {
  if (!otro()) { aviso("Primero invitá a la otra persona al hogar (Ajustes)."); return; }
  try { await T.invitar({ tipo, refId: id, titulo, fecha, hora, para: otro() }); cerrarHoja(); aviso(`Invitación enviada a ${nombre(otro())}`); }
  catch (e) { aviso(msg(e)); }
}

function tarjetaInvitacion(i) {
  const cuando = `${formatoFecha(i.fecha, { corto: true, hoy: hoy() })}${i.hora ? " · " + i.hora : ""}`;
  const card = h("div", { class: `tarjeta inv ${i.estado}` },
    h("p", { class: "inv-tipo", text: `${i.tipo === "evento" ? "Evento" : "Tarea"} · ${i.de === yo() ? "para " + nombre(i.para) : "de " + nombre(i.de)}` }),
    h("p", { class: "item-titulo", text: i.titulo }),
    h("p", { class: "item-meta", text: cuando }),
    h("p", { class: `estado ${i.estado}`, text: ESTADOS_INV[i.estado] || i.estado }));
  if (i.estado === "otro_dia" && i.fechaPropuesta) {
    card.append(h("p", { class: "propuesta", text: `${i.para === yo() ? "Propusiste" : nombre(i.para) + " propone"}: ${formatoFecha(i.fechaPropuesta, { hoy: hoy() })}${i.horaPropuesta ? " a las " + i.horaPropuesta : ""}` }));
  }
  if (i.nota) card.append(h("p", { class: "nota", text: `«${i.nota}»` }));
  const botones = h("div", { class: "fila-botones" });
  if (i.para === yo() && i.estado === "pendiente") {
    botones.append(
      h("button", { text: "Rechazar", onclick: () => T.responderInvitacion(i.id, "rechazada").catch(e => aviso(msg(e))) }),
      h("button", { text: "Mejor otro día", onclick: () => formOtroDia(i) }),
      h("button", { class: "prin", text: "Aceptar", onclick: () => T.responderInvitacion(i.id, "aceptada").then(() => aviso("Aceptada")).catch(e => aviso(msg(e))) }));
  }
  if (i.de === yo() && i.estado === "otro_dia") {
    botones.append(
      h("button", { text: "No, mantener", onclick: () => T.rechazarPropuesta(i).catch(e => aviso(msg(e))) }),
      h("button", { class: "prin", text: "Confirmar nueva fecha", onclick: () => confirmarNuevaFecha(i) }));
  }
  if (i.de === yo() && i.estado !== "otro_dia") {
    botones.append(h("button", { class: "link", text: "Borrar", onclick: async () => { if (await confirmar("¿Borrar esta invitación?", { si: "Borrar", peligro: true })) T.borrarInvitacion(i.id).catch(e => aviso(msg(e))); } }));
  }
  if (botones.childNodes.length) card.append(botones);
  return card;
}

function formOtroDia(i) {
  const fecha = h("input", { type: "date", value: sumarDias(i.fecha < hoy() ? hoy() : i.fecha, 1), required: true, min: hoy() });
  const diaTxt = h("small", { class: "dia-semana", text: formatoFecha(fecha.value, { hoy: hoy() }) });
  fecha.addEventListener("input", () => { diaTxt.textContent = fecha.value ? formatoFecha(fecha.value, { hoy: hoy() }) : ""; });
  const hora = h("input", { type: "time", value: i.hora || "" });
  const nota = h("input", { maxlength: 300, placeholder: "Comentario (opcional)" });
  abrirHoja("Proponer otro día", h("form", { class: "form", onsubmit: async e => {
    e.preventDefault();
    try { await T.responderInvitacion(i.id, "otro_dia", { fechaPropuesta: fecha.value, horaPropuesta: i.tipo === "evento" ? (hora.value || i.hora) : null, nota: nota.value }); cerrarHoja(); aviso(`Le avisamos a ${nombre(i.de)}`); }
    catch (er) { aviso(msg(er)); }
  } }, h("p", { class: "item-titulo", text: i.titulo }), campo("Nueva fecha", fecha), diaTxt,
  i.tipo === "evento" ? campo("Hora", hora) : null, campo("Comentario", nota),
  h("div", { class: "fila-botones" }, h("button", { class: "prin", text: "Enviar propuesta" }))));
}

async function confirmarNuevaFecha(i) {
  try {
    if (i.tipo === "tarea") await T.moverFechaTarea(i.refId, i.fechaPropuesta).catch(() => { /* tarea borrada: igual se confirma */ });
    else {
      const r = await G.moverEvento({ id: i.refId, titulo: i.titulo }, i.fechaPropuesta, i.horaPropuesta);
      if (r.pendiente) aviso("La fecha del evento se cambiará al reconectar con Google.", { accion: { texto: "Reconectar", fn: conectarGoogle } });
      else cargarEventos();
    }
    await T.confirmarPropuesta(i);
    aviso("Nueva fecha confirmada");
  } catch (e) { aviso(msg(e)); }
}

function vistaInvitaciones() {
  const frag = h("div", { class: "vista" });
  const paraMi = S.invitaciones.filter(i => i.para === yo());
  const enviadas = S.invitaciones.filter(i => i.de === yo());
  frag.append(h("p", { class: "nota", text: "Para invitar, abrí una tarea o un evento y tocá «Invitar»." }));
  frag.append(seccion("Para mí", paraMi.length ? h("div", { class: "lista-tarjetas" }, paraMi.map(tarjetaInvitacion)) : vacio("No tenés invitaciones.")));
  frag.append(seccion("Enviadas", enviadas.length ? h("div", { class: "lista-tarjetas" }, enviadas.map(tarjetaInvitacion)) : vacio("No enviaste invitaciones.")));
  return frag;
}

// ---------- Ajustes ----------
async function activarBloqueo() {
  try { await B.activarBloqueo(yo(), nombre(yo())); S.ofrecerBloqueo = false; aviso("Bloqueo activado en este teléfono"); render(); }
  catch (e) { aviso(e?.name === "NotAllowedError" ? "Se canceló la activación." : (e?.message || "No se pudo activar el bloqueo.")); }
}

function vistaAjustes() {
  const frag = h("div", { class: "vista ajustes" });
  const c = S.config;
  const soyDuenio = yo() === c.duenio;

  // Tu nombre
  const inNombre = h("input", { value: nombre(yo()), maxlength: 40 });
  frag.append(seccion("Tu nombre en el hogar", h("form", { class: "fila-form", onsubmit: async e => {
    e.preventDefault(); try { await H.cambiarNombre(inNombre.value); aviso("Nombre guardado"); } catch (er) { aviso(msg(er)); }
  } }, inNombre, h("button", { class: "prin", text: "Guardar" }))));

  // Hogar e invitación
  const hogar = seccion("Integrantes");
  hogar.append(h("p", { class: "linea" }, h("b", { text: nombre(c.duenio) }), " · dueño"));
  if (c.miembro) {
    hogar.append(h("p", { class: "linea" }, h("b", { text: nombre(c.miembro) }), " · miembro"));
    if (soyDuenio) hogar.append(h("button", { class: "peligro", text: `Quitar a ${nombre(c.miembro)} del hogar`, onclick: async () => {
      if (await confirmar(`¿Quitar a ${nombre(c.miembro)}? Dejará de ver el hogar al instante. Las tareas se conservan.`, { si: "Quitar", peligro: true })) {
        try { await H.quitarMiembro(c); aviso("Listo. Ya podés generar una invitación nueva."); } catch (er) { aviso(msg(er)); }
      }
    } }));
    else hogar.append(h("button", { class: "peligro", text: "Salir del hogar", onclick: async () => {
      if (await confirmar("¿Salir del hogar? Para volver necesitás un código nuevo.", { si: "Salir", peligro: true })) { try { await H.salirDelHogar(); } catch (er) { aviso(msg(er)); } }
    } }));
  } else if (soyDuenio) {
    const expira = c.codigoExpira?.toDate ? c.codigoExpira.toDate() : null;
    const vigente = c.codigo && expira && expira.getTime() > Date.now();
    hogar.append(h("p", { class: "nota", text: `El hogar admite una persona más. Generá un código: sirve una sola vez y vence en ${HORAS_CODIGO} horas.` }));
    if (vigente) {
      const enlace = H.enlaceInvitacion(c.codigo);
      hogar.append(h("div", { class: "codigo-caja" },
        h("p", { class: "nota", text: `Vence: ${expira.toLocaleString("es-CL", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "America/Santiago" })}` }),
        h("code", { class: "codigo", text: enlace }),
        h("div", { class: "fila-botones" },
          h("button", { text: "Copiar enlace", onclick: () => copiar(enlace) }),
          navigator.share ? h("button", { class: "prin", text: "Compartir", onclick: () => navigator.share({ title: "Hogar", text: "Te invito a nuestro hogar. Abrí este enlace (vence en 48 h):", url: enlace }).catch(() => {}) }) : null),
        h("div", { class: "fila-botones" },
          h("button", { class: "peligro", text: "Anular código", onclick: async () => { try { await H.anularCodigo(c); aviso("Código anulado"); } catch (er) { aviso(msg(er)); } } }),
          h("button", { text: "Generar otro", onclick: () => H.generarCodigo(c).then(() => aviso("Código nuevo listo")).catch(er => aviso(msg(er))) }))));
    } else {
      if (c.codigo) hogar.append(h("p", { class: "nota", text: "El último código venció." }));
      hogar.append(h("button", { class: "prin grande", text: "Generar invitación", onclick: () => H.generarCodigo(c).then(() => aviso("Código listo para compartir")).catch(er => aviso(msg(er))) }));
    }
  }
  frag.append(hogar);

  // Seguridad
  const seg = seccion("Bloqueo con huella o rostro");
  if (B.bloqueoActivo(yo())) {
    seg.append(h("p", { class: "nota", text: "Activo en este teléfono. Se pide al abrir y al volver después de 2 minutos." }),
      h("button", { text: "Desactivar en este teléfono", onclick: async () => {
        try { await B.desbloquear(yo()); B.borrarBloqueo(yo()); aviso("Bloqueo desactivado"); render(); }
        catch { aviso("Para desactivarlo hay que verificar la huella, rostro o PIN."); }
      } }));
  } else {
    const p = h("p", { class: "nota", text: "Comprobando si este teléfono lo permite…" });
    const b = h("button", { class: "prin", text: "Activar bloqueo", hidden: true, onclick: activarBloqueo });
    seg.append(p, b);
    B.bloqueoDisponible().then(ok => { p.textContent = ok ? "Protegé la app con la huella, rostro o PIN del teléfono. Se guarda solo en este equipo." : "Este navegador o teléfono no permite el bloqueo biométrico."; b.hidden = !ok; });
  }
  frag.append(seg);

  // Google
  const e = G.estado();
  const gs = seccion("Google Calendar (Familia)");
  gs.append(h("p", { class: "nota", text: !e.configurado ? "Sin configurar (LEEME, paso 10)." : e.conectado ? "Conectado en esta sesión. La conexión dura cerca de una hora." : "No conectado." }));
  if (e.configurado) {
    const elegido = c.calendarId ? (S.calendarios.find(x => x.id === c.calendarId)?.nombre || "Calendario elegido") : null;
    gs.append(h("p", { class: "linea" }, "Calendario: ", h("b", { text: elegido || "sin elegir" })));
    if (soyDuenio) {
      gs.append(h("p", { class: "nota", text: "Solo vos (dueño) elegís el calendario. Se guarda en el hogar, no en el código, y lo ven solo los integrantes." }));
      gs.append(h("div", { class: "fila-botones" },
        h("button", { class: c.calendarId ? "" : "prin", text: c.calendarId ? "Cambiar calendario" : "Elegir calendario", onclick: elegirCalendario }),
        c.calendarId ? h("button", { class: "peligro", text: "Quitar", onclick: async () => {
          if (!(await confirmar("¿Quitar el calendario elegido? La app dejará de mostrar y guardar eventos hasta que elijas otro.", { si: "Quitar", peligro: true }))) return;
          try { await H.guardarCalendario(null); aviso("Calendario quitado"); } catch (er) { aviso(msg(er)); }
        } }) : null));
    } else if (!c.calendarId) gs.append(h("p", { class: "nota", text: "El dueño tiene que elegir el calendario en sus Ajustes." }));
    gs.append(e.conectado
      ? h("button", { text: "Desconectar Google", onclick: () => { G.desconectar(); S.eventos = []; render(); } })
      : h("button", { class: "prin", text: e.huboConexion ? "Reconectar con Google" : "Conectar con Google", onclick: conectarGoogle }));
  }
  frag.append(gs);

  // Instalar
  const ins = seccion("Instalar como app");
  if (yaInstalada()) ins.append(h("p", { class: "nota", text: "Ya estás usando Hogar como app instalada." }));
  else {
    const b = h("button", { class: "prin grande", text: "Instalar app", hidden: !puedeInstalar(), onclick: async () => { if (await instalar()) aviso("¡Instalada!"); } });
    ins.append(b, pasosManuales());
  }
  frag.append(ins);

  // Apariencia
  const claro = document.documentElement.classList.contains("claro");
  frag.append(seccion("Apariencia", segmentado([["oscuro", "Oscuro"], ["claro", "Claro"]], claro ? "claro" : "oscuro", v => cambiarTema(v === "claro")).nodo));

  // Cuenta
  frag.append(seccion("Cuenta",
    h("p", { class: "linea" }, "Usuario: ", h("b", { text: usuarioDe(S.user) })),
    h("p", { class: "linea uid" }, "UID: ", h("code", { text: yo() }), " ", h("button", { class: "link", text: "Copiar", onclick: () => copiar(yo()) })),
    h("button", { class: "peligro grande", text: "Cerrar sesión", onclick: () => cerrarSesion() })));
  frag.append(h("p", { class: "version", text: `Hogar ${VERSION}` }));
  return frag;
}

// El dueño elige el calendario Familia entre los suyos (calendarList, permiso de solo lectura).
async function elegirCalendario() {
  try {
    if (!G.estado().conectado || !G.estado().listaPermitida) await G.conectar({ lista: true }); // directo desde el toque
    if (!G.estado().listaPermitida) { aviso("Para elegir, marcá el permiso «ver tu lista de calendarios» en la ventana de Google."); return; }
    S.calendarios = await G.listarCalendarios();
  } catch (e) { aviso(e.message || msg(e)); return; }
  if (!S.calendarios.length) { aviso("Tu cuenta de Google no tiene calendarios donde puedas escribir."); return; }
  const actual = S.config.calendarId;
  const lista = h("div", { class: "lista" }, S.calendarios.map(cal => h("button", {
    type: "button", class: `fila-cal${cal.id === actual ? " on" : ""}`,
    onclick: async () => {
      try { await H.guardarCalendario(cal.id); cerrarHoja(); aviso(`Calendario elegido: ${cal.nombre}`); }
      catch (er) { aviso(msg(er)); }
    } },
    h("span", { class: "punto", style: { background: /^#[0-9a-fA-F]{3,8}$/.test(cal.color || "") ? cal.color : "transparent" } }),
    h("span", { text: cal.nombre + (cal.principal ? " (principal)" : "") }),
    cal.id === actual ? h("b", { text: " ✓" }) : null)));
  abrirHoja("Elegí el calendario Familia",
    h("p", { class: "nota", text: "Aparecen los calendarios donde tu cuenta puede escribir. La otra persona necesita permiso para hacer cambios en el que elijas." }),
    lista);
  render();
}

// ---------- Dictado / escritura ----------
function abrirDictado(textoInicial = "") {
  const entrada = h("textarea", { rows: 3, maxlength: 300, placeholder: "Ej: el viernes a las 8 cena con mis papás" });
  entrada.value = textoInicial;
  const estadoVoz = h("p", { class: "nota", text: vozDisponible ? "Tocá el micrófono y hablá, o escribí." : "Este navegador no tiene dictado: escribí la frase." });
  let escucha = null;
  const mic = h("button", { type: "button", class: "mic-grande", "aria-label": "Dictar", hidden: !vozDisponible, text: "🎤", onclick: async () => {
    if (escucha) { escucha.detener(); return; }
    mic.classList.add("escuchando"); estadoVoz.textContent = "Escuchando… (tocá de nuevo para terminar)";
    escucha = escuchar(t => { entrada.value = t; });
    try {
      const t = await escucha.promesa;
      if (t) { entrada.value = t; entender(); } else estadoVoz.textContent = "No escuché nada. Probá de nuevo o escribí.";
    } catch (e) { estadoVoz.textContent = e.message; }
    finally { escucha = null; mic.classList.remove("escuchando"); }
  } });
  const entender = () => {
    const t = entrada.value.trim();
    if (!t) { estadoVoz.textContent = "Escribí o dictá una frase."; return; }
    const r = parsear(t, { ahora: partesAhora(), yo: nombre(yo()), otro: otro() ? nombre(otro()) : null });
    tarjetaConfirmacion(r, t);
  };
  abrirHoja("Dictar o escribir",
    h("div", { class: "dictado" }, mic, estadoVoz),
    h("form", { class: "form", onsubmit: e => { e.preventDefault(); entender(); } },
      entrada,
      h("p", { class: "nota", text: "Con hora se guarda como evento en Google Calendar; sin hora, como tarea." }),
      h("div", { class: "fila-botones" }, h("button", { class: "prin grande", text: "Entender" }))));
  if (!vozDisponible) entrada.focus();
}

function tarjetaConfirmacion(r, textoOriginal) {
  const mapResp = { yo: yo(), otro: otro() || "ambos", ambos: "ambos" };
  const tipo = segmentado([["tarea", "Tarea"], ["evento", "Evento"]], r.tipo, () => pintar());
  const titulo = h("input", { value: r.titulo, maxlength: 200, required: true });
  const fecha = h("input", { type: "date", value: r.fecha, required: true });
  const diaTxt = h("small", { class: "dia-semana", text: formatoFecha(r.fecha, { hoy: hoy() }) });
  fecha.addEventListener("input", () => { diaTxt.textContent = fecha.value ? formatoFecha(fecha.value, { hoy: hoy() }) : ""; });
  const hora = h("input", { type: "time", value: r.hora || "" });
  const todo = h("input", { type: "checkbox", checked: r.todoElDia });
  const resp = segmentado(opcionesResponsable(), mapResp[r.responsable] || "ambos");
  const congre = h("input", { type: "checkbox", checked: r.congregacion });
  const rep = h("select", {}, Object.entries(REPETICIONES).map(([v, txt]) => h("option", { value: v, text: txt, selected: v === r.repeticion })));
  const soloEvento = [campo("Hora", hora), h("label", { class: "check-linea" }, todo, h("span", { text: "Todo el día" })),
    h("label", { class: "check-linea congre-linea" }, congre, h("span", { text: "Congregación (color propio)" }))];
  const filaRep = campo("Repetición", rep);
  const conexion = h("p", { class: "nota" });
  const pintar = () => {
    const ev = tipo.valor() === "evento";
    soloEvento.forEach(n => { n.hidden = !ev; });
    const g = G.estado();
    conexion.textContent = ev && !g.calendario && g.configurado ? "Falta elegir el calendario Familia en Ajustes; mientras tanto guardalo como tarea." :
      ev && !g.conectado ? (g.configurado ? "Al confirmar te pediremos conectar Google; el evento no se pierde." : "El calendario no está configurado todavía (LEEME, paso 10).") : "";
  };
  const confirmarGuardar = async e => {
    e.preventDefault();
    const ev = tipo.valor() === "evento";
    if (ev && !todo.checked && !hora.value) { aviso("Falta la hora del evento."); return; }
    if (ev && !G.estado().configurado) { aviso("Primero hay que configurar Google Calendar (LEEME, paso 10)."); return; }
    if (ev && !G.estado().calendario) { aviso("Falta elegir el calendario Familia en Ajustes."); return; }
    if (!ev) {
      try { await T.crearTarea({ titulo: titulo.value, fecha: fecha.value, responsable: resp.valor(), repeticion: rep.value, rota: r.rota && resp.valor() !== "ambos" }); cerrarHoja(); aviso("Tarea guardada"); }
      catch (er) { aviso(msg(er)); }
      return;
    }
    const datos = { titulo: titulo.value.trim(), fecha: fecha.value, hora: todo.checked ? null : hora.value, todoElDia: todo.checked,
      responsable: resp.valor(), responsableNombre: nombre(resp.valor()), congregacion: congre.checked, notas: "", repeticion: rep.value };
    await guardarEvento(null, datos);
    if (!G.estado().conectado && G.estado().pendientes.length) conectarGoogle(); // abre Google directo desde el toque
  };
  abrirHoja("¿Entendí bien?", h("form", { class: "form tarjeta-confirmar", onsubmit: confirmarGuardar },
    h("p", { class: "frase", text: `«${textoOriginal}»` }),
    r.avisos.length ? h("ul", { class: "avisos" }, r.avisos.map(a => h("li", { text: a }))) : null,
    campo("Tipo", tipo.nodo), campo("Título", titulo), campo("Fecha", fecha), diaTxt,
    ...soloEvento, campo("Responsable", resp.nodo), filaRep, conexion,
    h("div", { class: "fila-botones" },
      h("button", { type: "button", text: "Corregir", onclick: () => abrirDictado(textoOriginal) }),
      h("button", { class: "prin grande", text: "Confirmar" }))));
  pintar();
}

// ---------- Arranque ----------
(function inicio() {
  try {
    const q = new URLSearchParams(location.search).get("inv");
    if (q) { S.invCodigo = q.replace(/[^A-Za-z0-9_-]/g, ""); sessionStorage.setItem("hogar:inv", S.invCodigo); history.replaceState(null, "", location.pathname); }
    else S.invCodigo = sessionStorage.getItem("hogar:inv");
  } catch { /* sin almacenamiento */ }
  pintarTema();
  alCambiarInstalable(() => { if (S.vista === "ajustes") render(); });
  registrarServiceWorker();
})();
