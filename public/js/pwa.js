// Instalación como app y aviso de versión nueva.
import { h, $, vaciar } from "./ui.js";

let eventoInstalar = null;
const oyentes = new Set();
export const puedeInstalar = () => !!eventoInstalar;
export const yaInstalada = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
export function alCambiarInstalable(fn) { oyentes.add(fn); }

addEventListener("beforeinstallprompt", e => { e.preventDefault(); eventoInstalar = e; oyentes.forEach(f => f(true)); });
addEventListener("appinstalled", () => { eventoInstalar = null; oyentes.forEach(f => f(false)); });

export async function instalar() {
  if (!eventoInstalar) return false;
  eventoInstalar.prompt();
  const r = await eventoInstalar.userChoice.catch(() => null);
  eventoInstalar = null; oyentes.forEach(f => f(false));
  return r?.outcome === "accepted";
}

export function pasosManuales() {
  return h("div", { class: "pasos" },
    h("p", { text: "Si no aparece el botón Instalar:" }),
    h("ol", {},
      h("li", { text: "Android (Chrome): menú ⋮ arriba a la derecha → «Instalar app» o «Agregar a la pantalla principal»." }),
      h("li", { text: "iPhone (Safari): botón Compartir □↑ → «Agregar a inicio»." }),
      h("li", { text: "Abrí Hogar desde el ícono nuevo; se abre como app, sin barra del navegador." })));
}

export function registrarServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  // Recargar solo cuando el usuario tocó "Actualizar" (no en la primera instalación,
  // cuando clients.claim() también dispara controllerchange y borraría lo que está escribiendo).
  let pidioActualizar = false, recargando = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (pidioActualizar && !recargando) { recargando = true; location.reload(); }
  });
  navigator.serviceWorker.register("./sw.js", { scope: "./" }).then(reg => {
    const avisar = w => {
      const b = $("versionNueva");
      vaciar(b, h("span", { text: "Hay una versión nueva" }), h("button", { class: "prin", text: "Actualizar", onclick: () => { pidioActualizar = true; w.postMessage("actualizar"); } }));
      b.hidden = false;
    };
    if (reg.waiting && navigator.serviceWorker.controller) avisar(reg.waiting);
    reg.addEventListener("updatefound", () => {
      const w = reg.installing;
      w?.addEventListener("statechange", () => { if (w.state === "installed" && navigator.serviceWorker.controller) avisar(w); });
    });
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") reg.update().catch(() => {}); });
  }).catch(() => { /* sin service worker: la app funciona igual */ });
}
