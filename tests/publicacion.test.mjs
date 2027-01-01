// Revisa que la app funcione bajo GitHub Pages (/Mi-ksa/public/), conviva con otra app del mismo
// origen (kouta15-zm.github.io) y que el repo público no tenga datos personales.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const PUB = join(RAIZ, "public");
const leer = r => readFileSync(join(RAIZ, r), "utf8");
const archivos = (dir, out = []) => {
  for (const n of readdirSync(dir)) {
    if (n === "node_modules" || n === ".git" || n.endsWith(".log")) continue;
    const p = join(dir, n);
    statSync(p).isDirectory() ? archivos(p, out) : out.push(p);
  }
  return out;
};

test("rutas relativas: index.html, manifest y registro del SW no usan rutas absolutas", () => {
  const html = leer("public/index.html");
  for (const [, url] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
    assert.ok(/^https:\/\//.test(url) || !url.startsWith("/"), `ruta absoluta en index.html: ${url}`);
    if (!/^https?:/.test(url)) assert.ok(existsSync(join(PUB, url)), `no existe ${url}`);
  }
  const m = JSON.parse(leer("public/manifest.webmanifest"));
  assert.equal(m.start_url, "./"); assert.equal(m.scope, "./");
  for (const i of m.icons) { assert.ok(!i.src.startsWith("/")); assert.ok(existsSync(join(PUB, i.src)), i.src); }
  assert.match(leer("public/js/pwa.js"), /register\("\.\/sw\.js", \{ scope: "\.\/" \}\)/);
  assert.match(leer("index.html"), /url=\.\/public\//);
  assert.ok(existsSync(join(RAIZ, ".nojekyll")));
});

test("service worker: guarda todos los archivos propios, solo su carpeta y su caché", () => {
  const sw = leer("public/sw.js");
  const lista = [...sw.matchAll(/^\s*"(\.\/[^"]*)",?$/gm)].map(x => x[1]);
  for (const a of lista) if (a !== "./") assert.ok(existsSync(join(PUB, a)), `falta ${a}`);
  const js = readdirSync(join(PUB, "js")).map(n => `./js/${n}`);
  for (const a of js) assert.ok(lista.includes(a), `sw.js no guarda ${a}`);
  assert.match(sw, /if \(!url\.pathname\.startsWith\(new URL\(BASE\)\.pathname\)\) return;/);
  assert.doesNotMatch(sw, /caches\.match\(/, "usar solo la caché propia (caches.open(VERSION))");
  const vSw = sw.match(/const VERSION = "hogar:sw-([^"]+)"/)?.[1];
  const vApp = leer("public/js/config.js").match(/export const VERSION = "([^"]+)"/)?.[1];
  assert.ok(vSw && vSw === vApp, `VERSION de sw.js (${vSw}) y config.js (${vApp}) deben coincidir`);
});

test("almacenamiento local: toda clave lleva el prefijo hogar:", () => {
  for (const f of archivos(PUB).filter(f => f.endsWith(".js"))) {
    const s = readFileSync(f, "utf8");
    for (const [, clave] of s.matchAll(/(?:local|session)Storage\.(?:getItem|setItem|removeItem)\(\s*([^,)]+)/g)) {
      const c = clave.trim();
      const ok = /^["'`]hogar:/.test(c) || /^(CLAVE|RECHAZO)\(uid/.test(c);
      assert.ok(ok, `${f}: clave sin prefijo hogar: -> ${c}`);
    }
  }
  const b = leer("public/js/bloqueo.js");
  assert.match(b, /const CLAVE = uid => `hogar:bloqueo:\$\{uid\}`/);
  assert.match(b, /const RECHAZO = uid => `hogar:/);
  assert.match(leer("public/js/firebase.js"), /initializeApp\([^;]*, "hogar"\);/);
});

test("repo público: sin datos personales ni IDs de calendario", () => {
  const PATRONES = [
    /[A-Za-z0-9._%+-]+@(gmail|hotmail|outlook|yahoo|icloud|live)\.[a-z.]+/i,
    /[a-z0-9]{20,}@group\.calendar\.google\.com/i,
    /\b\d{1,2}\.\d{3}\.\d{3}-[\dkK]\b/,              // RUT chileno
    /\+?56\s?9\s?\d{4}\s?\d{4}/                       // teléfono móvil chileno
  ];
  // El ID de cliente OAuth es público por diseño: solo puede estar en config.js.
  const revisar = archivos(RAIZ).filter(f => !/\.(png|jpg|ico)$/.test(f) && !f.includes(`${join("tests", "publicacion.test.mjs")}`));
  for (const f of revisar) {
    const s = readFileSync(f, "utf8");
    for (const p of PATRONES) assert.doesNotMatch(s, p, `${f} contiene algo personal (${p})`);
  }
  const idCliente = /\d{6,}-[a-z0-9]{20,}\.apps\.googleusercontent\.com/;
  for (const f of revisar.filter(f => !f.endsWith(join("public", "js", "config.js")))) assert.doesNotMatch(readFileSync(f, "utf8"), idCliente, `${f} no debe tener el ID de cliente`);
  assert.match(leer("public/js/config.js"), /^(?!.*CALENDAR_ID)/s);
});
