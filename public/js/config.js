// Configuración pública de la app Hogar.
// La configuración web de Firebase es pública por diseño: la seguridad real
// está en las reglas de Firestore (firestore.rules). Nunca poner aquí
// cuentas de servicio, claves privadas ni secretos.

// Proyecto Firebase PROPIO del hogar (plan Spark, separado de la app de videos).
// Copiá estos valores desde Firebase → Configuración del proyecto → Tus apps → App web (LEEME.md, paso 2).
export const firebaseConfig = {
  apiKey: "AIzaSyAoFB4-MLa72ozGDW6iPnCdhkwWU7lOoVw",
  authDomain: "mi-ksa-hogar.firebaseapp.com",
  projectId: "mi-ksa-hogar",
  storageBucket: "mi-ksa-hogar.firebasestorage.app",
  messagingSenderId: "994687213247",
  appId: "1:994687213247:web:3050addf2c53bd28fdf00a"
};

// Ingreso con usuario: "leo" -> leo@hogar.app (no es un correo real, solo el formato de Firebase).
export const DOMINIO_USUARIO = "@hogar.app";

// UID del dueño del hogar. Se obtiene después de crear su cuenta: la app lo muestra
// en la pantalla "Sin hogar" con botón Copiar. Debe ser IGUAL al de duenio() en firestore.rules.
// El otro integrante NO va aquí: crea su cuenta y entra con un código de invitación (Ajustes).
export const DUENIO_UID = "Q18hxbJH57Nnh61Lpek3qFMBz3H2";

// Validez de un código para unirse al hogar (debe coincidir con firestore.rules).
export const HORAS_CODIGO = 48;

// Google Calendar. CLIENT_ID se crea en console.cloud.google.com (LEEME.md, paso 10); es público
// por diseño. Mientras diga PEGAR_AQUI, la app muestra "Calendario sin configurar".
// El ID del calendario Familia NO va aquí (el repo es público): el dueño lo elige en
// Ajustes → Google Calendar y se guarda en Firestore (hogar/config.calendarId).
export const GOOGLE_CLIENT_ID = "994687213247-tqbdpkmhf4kjocg3elpitucn5uv3at0u.apps.googleusercontent.com";

// Color propio para eventos de congregación (colorId de Google Calendar; "10" = verde albahaca).
export const COLOR_CONGRE = "10";

// Minutos en segundo plano antes de volver a pedir el desbloqueo biométrico.
export const MINUTOS_BLOQUEO = 2;

export const ZONA = "America/Santiago";
// Al publicar cambios subí VERSION aquí y en sw.js (deben coincidir; lo revisa node --test).
export const VERSION = "1.2.1";
