// Service worker de Hogar: guarda SOLO los archivos propios de la app.
// Nunca guarda respuestas de Firebase, Firestore, Google (googleapis, gsi, accounts) ni tokens:
// cualquier petición que no sea un archivo de esta lista pasa directo a la red sin tocarla.
// Alcance: solo su carpeta (en GitHub Pages, /Mi-ksa/public/). El origen kouta15-zm.github.io lo
// comparte otra app: este SW no toca rutas fuera de su carpeta ni cachés que no empiecen con "hogar:".
// Al publicar cambios subí la versión (igual a VERSION de js/config.js) para que aparezca "Hay una versión nueva".
const VERSION = "hogar:sw-1.1.0";
const ARCHIVOS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./css/estilos.css",
  "./js/app.js",
  "./js/bloqueo.js",
  "./js/calendario.js",
  "./js/calendario-logica.js",
  "./js/config.js",
  "./js/fechas.js",
  "./js/firebase.js",
  "./js/hogar.js",
  "./js/parser.js",
  "./js/pwa.js",
  "./js/tareas-logica.js",
  "./js/tareas.js",
  "./js/tema.js",
  "./js/ui.js",
  "./js/voz.js",
  "./js/webauthn.js",
  "./iconos/icono-192.png",
  "./iconos/icono-512.png",
  "./iconos/icono-maskable-512.png",
  "./iconos/apple-touch-icon.png"
];
const BASE = new URL("./", self.location).href;
const PROPIOS = new Set(ARCHIVOS.map(a => new URL(a, BASE).href));

self.addEventListener("install", e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(ARCHIVOS.map(a => new Request(a, { cache: "reload" })))));
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => (k.startsWith("hogar:sw-") || /^hogar-\d/.test(k)) && k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("message", e => { if (e.data === "actualizar") self.skipWaiting(); });

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Firebase, Google, fuentes: directo a la red
  if (!url.pathname.startsWith(new URL(BASE).pathname)) return; // fuera de la carpeta de Hogar: no se toca
  if (req.mode === "navigate") {
    // Abrir la app (también con ?inv=...): primero red, si no hay, la copia guardada.
    e.respondWith(fetch(req).catch(() => caches.open(VERSION).then(c => c.match(new URL("./index.html", BASE).href, { ignoreSearch: true }))));
    return;
  }
  const limpia = url.origin + url.pathname;
  if (!PROPIOS.has(limpia)) return;
  e.respondWith(caches.open(VERSION).then(c => c.match(limpia)).then(r => r || fetch(req))); // solo la caché propia
});
