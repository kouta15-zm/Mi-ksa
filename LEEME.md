# Hogar — entrega 1

App web privada (PWA) para dos personas: **tareas, invitaciones, pantalla Hoy y el calendario Google "Familia"**, con dictado por voz en español de Chile, sesión que no se cierra sola, instalación como app y bloqueo con huella. Todavía **no** incluye finanzas ni los extras (vienen en las entregas 2 y 3, después de que apruebes esta).

- Publicación: **GitHub Pages** (ya activo) desde la rama `main`, carpeta raíz: **https://kouta15-zm.github.io/Mi-ksa/** (redirige a `/Mi-ksa/public/`). Los datos van en un proyecto Firebase **nuevo y separado** (plan Spark, gratis), que no se comparte con la app de videos.
- Integrantes: el **dueño** y **como máximo una persona más**, que entra con un **código de invitación** que generás en Ajustes (sirve una vez, vence en 48 h, se puede anular). No hay registro público.
- Las **reglas de Firestore** son la defensa real: cualquier cuenta que no sea el dueño o el miembro actual recibe "permiso denegado".

## Archivos

| Archivo | Para qué |
|---|---|
| `index.html`, `.nojekyll` | Redirección de `/Mi-ksa/` a `/Mi-ksa/public/` y servir los archivos tal cual en GitHub Pages |
| `public/index.html` | La app (pantallas, CSP por meta) |
| `public/css/estilos.css` | Diseño: paleta de la app de videos, Nunito, oscuro por defecto |
| `public/js/config.js` | **Lo único que editás**: configuración de Firebase, UID del dueño, ID de cliente de Google (el calendario se elige en Ajustes, no aquí) |
| `public/js/app.js` | Pantallas Hoy, Tareas, Calendario, Invitaciones, Ajustes, dictado |
| `public/js/hogar.js` | Dueño, miembro y códigos de invitación |
| `public/js/tareas.js`, `tareas-logica.js` | Tareas (repetición y rotación) e invitaciones en Firestore |
| `public/js/calendario.js`, `calendario-logica.js` | Google Calendar (elegir calendario, token solo en memoria, botón Reconectar, cola de pendientes) |
| `public/js/parser.js`, `voz.js` | Entender frases dictadas o escritas |
| `public/js/bloqueo.js`, `webauthn.js` | Bloqueo con huella/rostro/PIN, verificado en el teléfono |
| `public/js/pwa.js`, `public/sw.js`, `public/manifest.webmanifest`, `public/iconos/` | Instalación como app y aviso de versión nueva |
| `firestore.rules` | Reglas del hogar (pegar en la consola) |
| `firebase.json` | Solo para las pruebas de reglas con el emulador |
| `.github/workflows/pruebas.yml` | Corre las pruebas en cada cambio (no publica: eso lo hace GitHub Pages) |
| `parser.test.mjs`, `tests/` | Pruebas automáticas |

---

## Configuración paso a paso (todo desde el celular)

Usá Chrome en el celular. Si una consola se ve cortada, girá el teléfono o activá "Sitio de escritorio" en el menú ⋮.

### Paso 1 — Crear el proyecto Firebase nuevo
1. Entrá a **console.firebase.google.com** con tu cuenta de Google.
2. Tocá **Crear un proyecto** (o "Agregar proyecto"). Nombre: `hogar` (Firebase le agrega letras si ya existe; anotá el **ID del proyecto** que aparece debajo del nombre, p. ej. `hogar-1a2b3`).
3. **Google Analytics: desactivado.** Tocá Crear proyecto y esperá.
4. Queda en el plan **Spark (gratis)**. No hace falta tarjeta.

### Paso 2 — Registrar la app web y pegar la configuración
1. En la portada del proyecto tocá el ícono **`</>`** (Web).
2. Apodo: `Hogar`. **No** marques nada más. Tocá **Registrar app**.
3. Aparece un bloque `const firebaseConfig = { apiKey: "...", authDomain: "...", ... }`.
4. En GitHub, abrí `public/js/config.js` → lápiz ✏️ → reemplazá cada `PEGAR_AQUI` por el valor correspondiente (apiKey, authDomain, projectId, storageBucket, messagingSenderId, appId) → **Commit changes**.
   (Si preferís, mandame el bloque y lo pego yo.) Esta configuración es pública por diseño; no es un secreto.

### Paso 3 — Activar el ingreso con usuario y contraseña
1. Menú ☰ → **Compilación → Authentication → Comenzar**.
2. Pestaña **Método de acceso** → **Correo electrónico/contraseña** → activá el primer interruptor (**no** el de "vínculo de correo electrónico") → Guardar.

### Paso 4 — Crear tu cuenta (dueño)
1. Authentication → pestaña **Usuarios** → **Agregar usuario**.
2. Correo: `tuusuario@hogar.app` (el usuario que quieras + `@hogar.app`; no es un correo real, es el formato del ingreso). Contraseña: la que vas a usar.
3. Copiá el **UID de usuario** que aparece en la lista (también lo vas a ver en la app, en la pantalla "Sin hogar", con botón Copiar).
4. En la app vas a entrar escribiendo solo `tuusuario` y tu contraseña.

### Paso 5 — Crear la base de datos Firestore
1. Menú ☰ → **Compilación → Firestore Database → Crear base de datos**.
2. Ubicación: **southamerica-east1 (São Paulo)** (la más cercana a Chile; no se puede cambiar después).
3. Elegí **modo de producción** → Crear.
4. **No** actives nada de caché sin conexión (la app la deja apagada a propósito).

### Paso 6 — Pegar tu UID de dueño
1. En GitHub: `public/js/config.js` → reemplazá `PEGAR_UID_DEL_DUENIO` por tu UID → Commit.
2. En GitHub: `firestore.rules` → reemplazá `PEGAR_UID_DEL_DUENIO` por **el mismo** UID → Commit.

### Paso 7 — Pegar las reglas y probarlas en el simulador
1. Firestore Database → pestaña **Reglas** → borrá todo lo que haya.
2. Pegá el contenido completo de `firestore.rules` (ya con tu UID) → **Publicar**.
3. Entrá una vez a la app como dueño (https://kouta15-zm.github.io/Mi-ksa/) para que se cree `hogar/config`. Después, en Reglas → **Simulador** (Rules Playground):
   - Tipo `get`, ubicación `/hogar/config`, **Autenticado** activado, UID = tu UID → debe decir **Permitido**.
   - Mismo caso con UID `tercera-cuenta` → **Denegado**.
   - Mismo caso con **Autenticado** desactivado → **Denegado**.
   - Tipo `get`, ubicación `/hogar/datos/tareas/cualquiera`, UID `tercera-cuenta` → **Denegado**.
   - Tipo `get`, ubicación `/hogar/config/codigos/cualquiera`, UID `tercera-cuenta` → **Denegado**.
   - Cuando ella ya esté unida, repetí el primero con el UID de ella → **Permitido**.
   - Nota: el simulador no prueba escrituras en lote, así que "unirse con código" se prueba con la app (ver pruebas) y con las pruebas automáticas del emulador, que ya pasan.

### Paso 8 — Repo y publicación en GitHub Pages (ya activo)
1. El código está en **kouta15-zm/Mi-ksa**, que es **público**: todo lo que se sube se ve. Nunca subas correos, nombres, IDs de calendario, direcciones, claves privadas ni cuentas de servicio (el `.gitignore` bloquea estas últimas).
2. GitHub Pages ya está activo: **Settings → Pages → Deploy from a branch → `main` / (root)**. Cada commit a `main` se publica solo en 1–2 minutos (pestaña **Actions → pages build and deployment**). No hace falta ninguna cuenta de servicio ni secreto.
3. La app queda en **https://kouta15-zm.github.io/Mi-ksa/** (redirige a `https://kouta15-zm.github.io/Mi-ksa/public/`, que es la dirección que conviene instalar).
4. Cuando cambies archivos de la app, subí `VERSION` en `public/js/config.js` **y** en `public/sw.js` (deben coincidir; las pruebas lo revisan). Así los teléfonos muestran **"Hay una versión nueva" → Actualizar**.

### Paso 9 — Dominio autorizado en Authentication
Firebase → Authentication → **Configuración → Dominios autorizados → Agregar dominio** → `kouta15-zm.github.io` → Agregar. (Los de `firebaseapp.com` que agrega Firebase pueden quedarse.) Decidí el dominio definitivo **antes** de activar la huella: si cambia, hay que volver a activarla.

### Paso 10 — Google Calendar (mismo proyecto)
El proyecto Firebase también es un proyecto de Google Cloud, así que todo esto va en el mismo `hogar-…`.
1. **console.cloud.google.com** → proyecto `hogar-…` → ☰ **APIs y servicios → Biblioteca** → buscá **Google Calendar API** → **Habilitar**.
2. ☰ **APIs y servicios → Pantalla de consentimiento de OAuth** (puede llamarse **Google Auth Platform**) → Comenzar:
   - Nombre de la app: `Hogar`; correo de asistencia: el tuyo.
   - Público: **Externo**.
   - Datos de contacto: tu correo → Crear.
   - En **Público** (Audience) dejala **en modo prueba** y en **Usuarios de prueba** agregá **tu correo de Google** y **el de la otra persona**.
   - En **Acceso a los datos** (Data access) → Agregar permisos → marcá `.../auth/calendar.events` y `.../auth/calendar.calendarlist.readonly` (este último sirve para elegir el calendario en Ajustes; solo se le pide al dueño) → Guardar.
3. ☰ **APIs y servicios → Credenciales → Crear credenciales → ID de cliente de OAuth**:
   - Tipo: **Aplicación web**. Nombre: `Hogar web`.
   - **Orígenes de JavaScript autorizados**: `https://kouta15-zm.github.io` (solo el origen, sin `/Mi-ksa`).
   - URI de redireccionamiento: **dejar vacío**.
   - Crear → copiá el **ID de cliente** (termina en `.apps.googleusercontent.com`).
4. En GitHub: `public/js/config.js` → reemplazá `PEGAR_AQUI_TU_CLIENT_ID.apps.googleusercontent.com` por ese ID → Commit (se publica solo). El ID de cliente es público por diseño.
5. La cuenta de Google de la otra persona necesita poder **hacer cambios** en el calendario que elijas (revisalo en Google Calendar → Configuración → ese calendario → Compartir).
6. La primera vez Google puede mostrar "Google no verificó esta app": tocá **Continuar** (es tu propia app en modo prueba).

### Paso 11 — Elegir el calendario Familia (en la app, solo el dueño)
El ID del calendario **no va en el código** (el repo es público): se guarda en el hogar, en Firestore, y solo lo leen los integrantes.
1. Entrá a la app como dueño → ⚙️ **Ajustes → Google Calendar → Elegir calendario**.
2. En la ventana de Google aceptá los permisos (calendario y **ver tu lista de calendarios**).
3. Aparecen los calendarios donde podés escribir → tocá **Familia**. Listo: el Calendario y Hoy empiezan a mostrar sus eventos, también en el teléfono de la otra persona.
4. Podés **Cambiar** o **Quitar** el calendario cuando quieras. Las reglas impiden que otra cuenta lo cambie.

### Paso 12 — Invitarla al hogar
1. Entrá a la app → ⚙️ Ajustes → **Generar invitación** → **Compartir** (WhatsApp) o **Copiar enlace**.
2. Ella abre el enlace → **Crear mi cuenta con la invitación** → nombre, usuario, contraseña → queda unida al hogar. Si ya tenía cuenta, ingresa y pega el código en "Unirme a un hogar".
3. El código sirve **una sola vez** y vence en 48 h. Podés **anularlo** o generar otro. Con ella adentro ya no se pueden generar más; si alguna vez la quitás (Ajustes → Quitar), el lugar queda libre.
4. Opcional, cuando ella ya esté unida: Authentication → **Configuración → Acciones del usuario** → si aparece, desactivá **Habilitar creación (registro)** para que nadie pueda crear cuentas en el proyecto. Volvé a activarlo solo si tenés que invitar de nuevo.

### Paso 13 — Instalar y proteger (cada uno en su teléfono)
1. Abrí la app → Ajustes → **Instalar app** (o menú ⋮ → "Instalar app"/"Agregar a la pantalla principal"; en iPhone: Compartir → "Agregar a inicio").
2. Abrí Hogar desde el ícono. En **Hoy** aparece "¿Proteger Hogar con tu huella…?" → **Activar**. Se pide al abrir y al volver después de 2 minutos. El teléfono puede aceptar el PIN o patrón en vez de la huella.

---

## Pruebas para hacer entre los dos

**Lista para aprobar (fase 1)**
1. Uno crea una tarea y la completa: en el celular del otro aparece y se marca **sin recargar**. Probalo en los dos sentidos.
2. Creá en la consola una **tercera cuenta** de prueba (`prueba@hogar.app`) y entrá con ella: solo debe ver **"Sin hogar"** y su UID, nada del hogar. En el simulador (paso 7) con su UID: **Denegado**. Después borrala.

**Antes de aprobar la fase 1**
3. Reiniciá el teléfono y abrí Hogar: la **sesión sigue iniciada** (pide la huella, no la contraseña).
4. Se **instala y abre como app** (ícono propio, sin barra del navegador).
5. Pide **desbloqueo al abrir** y al volver **después de 2 minutos** en segundo plano (antes de 2 minutos no lo pide).
6. Si cancelás la huella, la única salida es **"Cerrar sesión e ingresar con contraseña"**.
7. Tercera cuenta recibe **permiso denegado** (punto 2).

**Invitaciones y tareas**
8. El dueño abre una tarea → **Invitar a (su nombre)** → la otra persona toca **Mejor otro día** y elige fecha → el dueño ve la propuesta en Invitaciones → **Confirmar nueva fecha** → la tarea cambia de fecha en ambos teléfonos.
9. Tarea **semanal con rotación** empezando por el dueño → completarla → la siguiente aparece la semana siguiente a nombre de la otra persona.
10. Un enlace de invitación ya usado **no sirve** una segunda vez; uno anulado tampoco.

**Calendario Familia**
11. Sin calendario elegido, la pantalla **Calendario** dice "Falta elegir el calendario Familia" con el botón **Ir a Ajustes** (en el teléfono de la otra persona, que lo elija el dueño). Después de elegirlo (paso 11), aparecen los eventos.
12. Tocá el micrófono y decí "el viernes a las 8 cena con mis papás" → la tarjeta muestra Evento, viernes, 20:00 → **Confirmar** → abrí **Google Calendar**: está en el calendario Familia con el recordatorio por defecto y "Responsable" en la descripción.
13. Creá un evento **en Google Calendar** (calendario Familia) → en la app, Calendario → **Actualizar** → aparece. Marcá un evento como **Congregación** → se ve con su color en la app y en Google.
14. **Reconectar tras vencer**: conectá Google, dejá la app abierta más de 1 hora (o en Ajustes → **Desconectar Google**), dictá un evento → aparece "Hay un cambio esperando…" → **Reconectar con Google** → se guarda solo, sin volver a dictarlo.

---

## Límites (lo que no se pudo cumplir tal cual o conviene saber)

1. **Publicación en GitHub Pages**: no permite cabeceras propias, así que la política de seguridad (CSP) va por `<meta>` en `index.html`. Por eso no hay `frame-ancestors`, `X-Frame-Options` ni `Permissions-Policy`: en su lugar la app se oculta sola si alguien la mete en un marco. GitHub guarda los archivos en caché unos 10 minutos, así que un cambio puede tardar en verse.
2. **Registro**: la app solo muestra el formulario de cuenta nueva a quien abre un enlace de invitación, pero Firebase permite crear cuentas por API a cualquiera mientras el ingreso con contraseña esté activo. Esas cuentas **no ven nada** (las reglas las niegan); para cerrarlo del todo, desactivá la creación de cuentas (paso 12.4) cuando ella ya esté unida.
3. **Google se reconecta a mano**: desde una web estática el permiso dura ~1 hora y no se puede renovar sin un toque (la ventana de Google necesita un gesto del usuario). Cada vez que abras la app hay que tocar **Conectar con Google** para ver o guardar eventos. Lo pendiente vive **solo en memoria**: si cerrás la app antes de reconectar, ese evento se pierde (el documento pide que el token y lo pendiente no se guarden en el teléfono).
4. **Modo prueba de OAuth**: solo las cuentas de la lista de usuarios de prueba pueden conectar el calendario, y Google muestra el aviso de app no verificada.
5. **Bloqueo local** (opción A del documento): impide que alguien con tu teléfono abra la app, pero **no reemplaza** la seguridad del servidor ni frena a quien pueda manipular el navegador. La verificación de firma se hace en el propio teléfono. Si se borran los datos del sitio, hay que activarlo de nuevo. La opción B (cifrado con PRF) no está implementada.
6. **Sin conexión no abre**: la caché de Firestore está apagada a propósito y el service worker no guarda archivos de Google/Firebase (el SDK viene de gstatic), así que sin internet la app no carga datos.
7. **Dictado**: en Chrome para Android el reconocimiento de voz lo hace el servicio de Google del navegador (el audio sale del teléfono hacia Google). En iPhone el dictado del navegador es limitado; siempre está el campo para escribir. El intérprete entiende las frases de las pruebas (fechas relativas, días, "15 de enero", horas con "y media", "de la tarde", etc.); lo que no entienda se corrige en la tarjeta antes de guardar. "Gasté 5 mil en pan" llega con finanzas (entrega 2).
8. **Hora sin am/pm**: "a las 8" con "cena/noche/tarde" → 20:00; sin pistas, la próxima hora razonable (1–6 → tarde; 7–11 → mañana, salvo que hoy ya haya pasado).
9. **Eventos repetidos**: editar o borrar desde la app cambia solo esa fecha.
10. **Nombres**: como el proyecto es nuevo, ya no hay perfil `usuarios/{uid}`; cada nombre se guarda en `hogar/config` (el dueño al crear el hogar, ella al unirse) y cada uno lo cambia en Ajustes.
11. **Responsable** se guarda por cuenta: si quitás al miembro, sus tareas muestran "Ex integrante".
12. **Repo público**: todo el código y la configuración web de Firebase y el ID de cliente de Google se ven. Es seguro porque la protección real está en las **reglas de Firestore** (y en que el calendario solo acepta las cuentas de prueba de OAuth), pero **nunca** subas datos: correos, nombres, IDs de calendario, direcciones, UIDs de otras personas ni claves. El ID del calendario se elige en Ajustes y vive en Firestore. Las pruebas (`node --test`) revisan que no se cuelen correos, RUT, teléfonos ni IDs de calendario.
13. **Origen compartido**: `kouta15-zm.github.io` también lo usa tu otra app (app-telegram). Para no chocar, todo lo que Hogar guarda en el teléfono lleva prefijo propio (`hogar:tema`, `hogar:bloqueo:…`, sesión de Firebase como app `hogar`, caché del service worker `hogar:sw-…`) y el service worker solo controla `/Mi-ksa/public/`. Pero el navegador **no separa** dos apps del mismo origen: el código de una podría leer lo que guarda la otra (incluida la sesión de Firebase). Solo publiquen en ese origen código de ustedes. El bloqueo con huella queda registrado para `kouta15-zm.github.io`; si algún día cambia el dominio, hay que activarlo de nuevo.
14. `firebase.json` queda solo para las pruebas de reglas con el emulador. Las reglas se cambian pegándolas en la consola de Firebase (paso 7).

---

## Para desarrollo

- Pruebas rápidas: `node --test` (intérprete de frases con 30+ frases a fecha fija, repetición/rotación de tareas, verificación del bloqueo con un autenticador simulado, elección de calendario, rutas bajo `/Mi-ksa/public/`, prefijos de almacenamiento y búsqueda de datos personales). También corren en GitHub en cada cambio (workflow **Pruebas**).
- Pruebas de reglas con el emulador (necesita Java): `npm install && npm run test:reglas`.
- Probar como en GitHub Pages: servir la **raíz del repo** bajo el prefijo `/Mi-ksa/` (por ejemplo, un enlace `Mi-ksa` → carpeta del repo y `python3 -m http.server`) y abrir `http://localhost:8000/Mi-ksa/`.
- Al publicar cambios de la app, subí `VERSION` en `public/js/config.js` y `public/sw.js` (iguales) para que aparezca **"Hay una versión nueva" → Actualizar**.
