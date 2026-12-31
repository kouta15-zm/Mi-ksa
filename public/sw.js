// Service worker de Hogar: guarda SOLO los archivos propios de la app.
// Nunca guarda respuestas de Firebase, Firestore, Google (googleapis, gsi, accounts) ni tokens:
// cualquier petición que no sea un archivo de esta lista pasa directo a la red sin tocarla.
const VERSION = "hogar-1.0.0";
const ARCHIVOS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./css/estilos.css",
  "./js/app.js",
  "./js/bloqueo.js",
  "./js/calendario.js",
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
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("hogar-") && k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("message", e => { if (e.data === "actualizar") self.skipWaiting(); });

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Firebase, Google, fuentes: directo a la red
  if (req.mode === "navigate" && url.pathname.startsWith(new URL(BASE).pathname)) {
    // Abrir la app (también con ?inv=...): primero red, si no hay, la copia guardada.
    e.respondWith(fetch(req).catch(() => caches.match("./index.html", { ignoreSearch: true })));
    return;
  }
  const limpia = url.origin + url.pathname;
  if (!PROPIOS.has(limpia)) return;
  e.respondWith(caches.match(limpia).then(r => r || fetch(req)));
});
