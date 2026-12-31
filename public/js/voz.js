// Dictado con la Web Speech API del navegador (es-CL). Siempre hay campo para escribir.
// Nota: en Chrome para Android el audio lo procesa el servicio de voz de Google del propio navegador.

const Reconocimiento = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
export const vozDisponible = !!Reconocimiento;

/** Escucha una frase. alParcial(texto) muestra lo que va entendiendo. Devuelve {detener, promesa}. */
export function escuchar(alParcial) {
  if (!Reconocimiento) return { detener() {}, promesa: Promise.reject(new Error("Este navegador no tiene dictado por voz. Escribí la frase.")) };
  const r = new Reconocimiento();
  r.lang = "es-CL";
  r.interimResults = true;
  r.continuous = false;
  r.maxAlternatives = 1;
  let final = "", parcial = "";
  const promesa = new Promise((res, rej) => {
    r.onresult = ev => {
      parcial = "";
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const t = ev.results[i][0].transcript;
        if (ev.results[i].isFinal) final += t; else parcial += t;
      }
      alParcial?.((final + " " + parcial).trim());
    };
    r.onerror = ev => {
      const m = { "not-allowed": "Sin permiso para el micrófono. Activalo en los ajustes del navegador o escribí la frase.",
        "service-not-allowed": "El dictado no está disponible aquí. Escribí la frase.",
        "no-speech": "No escuché nada. Probá de nuevo o escribí la frase.",
        "network": "El dictado necesita conexión. Escribí la frase.",
        "audio-capture": "No se encontró micrófono." };
      rej(new Error(m[ev.error] || "No se pudo usar el dictado."));
    };
    r.onend = () => res((final || parcial).trim());
  });
  try { r.start(); } catch (e) { return { detener() {}, promesa: Promise.reject(e) }; }
  return { detener: () => { try { r.stop(); } catch { /* ya terminó */ } }, promesa };
}
