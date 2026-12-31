// Ayudas de interfaz. Todo texto se pone con textContent / nodos de texto, nunca innerHTML.

const PROPIEDADES = new Set(["value", "checked", "disabled", "hidden", "selected", "required", "multiple"]);

export function h(tag, props = {}, ...hijos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === "class") e.className = v;
    else if (k === "text") e.textContent = v;
    else if (k.startsWith("on") && typeof v === "function") e.addEventListener(k.slice(2), v);
    else if (k === "dataset") Object.assign(e.dataset, v);
    else if (k === "style") for (const [p, val] of Object.entries(v)) e.style.setProperty(p, val);
    else if (PROPIEDADES.has(k)) e[k] = v;
    else e.setAttribute(k, v === true ? "" : String(v));
  }
  agregar(e, hijos);
  return e;
}

function agregar(padre, hijos) {
  for (const c of hijos.flat(Infinity)) {
    if (c == null || c === false) continue;
    padre.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

export const $ = id => document.getElementById(id);
export function vaciar(e, ...hijos) { e.replaceChildren(); agregar(e, hijos); return e; }

// ---------- Avisos breves ----------
let temporizador = null;
export function aviso(texto, { accion = null, ms = 3500 } = {}) {
  const t = $("aviso");
  vaciar(t, h("span", { text: texto }), accion && h("button", { class: "link", text: accion.texto, onclick: () => { t.hidden = true; accion.fn(); } }));
  t.hidden = false;
  clearTimeout(temporizador);
  temporizador = setTimeout(() => { t.hidden = true; }, accion ? ms + 3000 : ms);
}

// ---------- Hoja inferior (formularios) ----------
export function abrirHoja(titulo, ...contenido) {
  const d = $("hoja");
  vaciar(d, h("div", { class: "hoja-cab" },
    h("h2", { text: titulo }),
    h("button", { class: "cerrar", "aria-label": "Cerrar", text: "✕", onclick: () => cerrarHoja() })
  ), h("div", { class: "hoja-cuerpo" }, ...contenido));
  if (!d.open) d.showModal();
  return d;
}
export function cerrarHoja() { const d = $("hoja"); if (d.open) d.close(); d.replaceChildren(); }

export function confirmar(mensaje, { si = "Sí", no = "Cancelar", peligro = false } = {}) {
  return new Promise(res => {
    const d = $("confirmar");
    const fin = v => { d.close(); d.replaceChildren(); res(v); };
    vaciar(d, h("p", { text: mensaje }), h("div", { class: "fila-botones" },
      h("button", { text: no, onclick: () => fin(false) }),
      h("button", { class: peligro ? "peligro" : "prin", text: si, onclick: () => fin(true) })));
    d.onclose = () => res(false);
    d.showModal();
  });
}

export async function copiar(texto) {
  try { await navigator.clipboard.writeText(texto); aviso("Copiado"); return true; }
  catch {
    const i = h("textarea", { value: texto, readonly: true, class: "oculto-copia" });
    document.body.append(i); i.select();
    let ok = false; try { ok = document.execCommand("copy"); } catch { /* sin permiso */ }
    i.remove(); aviso(ok ? "Copiado" : "No se pudo copiar; mantené presionado para copiar");
    return ok;
  }
}

// ---------- Campos de formulario ----------
export function campo(etiqueta, control, ayuda) {
  return h("label", { class: "campo" }, h("span", { text: etiqueta }), control, ayuda && h("small", { text: ayuda }));
}

/** Botones segmentados: opciones = [[valor, texto], ...]. Devuelve {nodo, valor()}. */
export function segmentado(opciones, inicial, alCambiar) {
  let actual = inicial;
  const nodo = h("div", { class: "segmentado", role: "radiogroup" });
  const pintar = () => nodo.querySelectorAll("button").forEach(b => {
    const on = b.dataset.valor === actual; b.classList.toggle("on", on); b.setAttribute("aria-checked", on ? "true" : "false");
  });
  for (const [valor, texto] of opciones) {
    nodo.append(h("button", { type: "button", role: "radio", dataset: { valor }, text: texto,
      onclick: () => { actual = valor; pintar(); alCambiar?.(valor); } }));
  }
  pintar();
  return { nodo, valor: () => actual, poner: v => { actual = v; pintar(); } };
}

export function vacio(texto) { return h("p", { class: "vacio", text: texto }); }
