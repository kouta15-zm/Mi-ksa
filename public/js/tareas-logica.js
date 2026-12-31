// Reglas puras de tareas repetidas y rotación (sin Firebase), probadas en tests/.
import { sumarDias, sumarMeses, desdeISO } from "./fechas.js";

export const REPETICIONES = { no: "No se repite", diaria: "Cada día", semanal: "Cada semana", mensual: "Cada mes" };

/**
 * Fecha de la siguiente vez de una tarea repetida. Avanza desde la fecha de la tarea
 * hasta llegar a hoy o después, así una tarea atrasada no deja copias vencidas.
 */
export function siguienteFecha(fecha, repeticion, hoy, diaMes = null) {
  if (!repeticion || repeticion === "no") return null;
  const dia = diaMes || desdeISO(fecha).d;
  const calc = k => repeticion === "diaria" ? sumarDias(fecha, k)
    : repeticion === "semanal" ? sumarDias(fecha, 7 * k)
    : sumarMeses(fecha, k, dia);
  let k = 1, n = calc(1);
  while (n < hoy && k < 2000) n = calc(++k);
  return n;
}

/** Con rotación, la siguiente le toca al otro. "ambos" no rota. */
export function siguienteResponsable(responsable, rota, duenio, miembro) {
  if (!rota || responsable === "ambos") return responsable;
  if (responsable === duenio && miembro) return miembro;
  if (responsable === miembro && duenio) return duenio;
  return responsable;
}

/** Datos de la tarea siguiente (sin campos de registro, los agrega quien guarda). */
export function datosSiguiente(tarea, { hoy, duenio, miembro, idAnterior }) {
  const fecha = siguienteFecha(tarea.fecha, tarea.repeticion, hoy, tarea.diaMes);
  if (!fecha) return null;
  return {
    titulo: tarea.titulo,
    notas: tarea.notas || "",
    fecha,
    responsable: siguienteResponsable(tarea.responsable, tarea.rota, duenio, miembro),
    repeticion: tarea.repeticion,
    rota: !!tarea.rota,
    diaMes: tarea.diaMes || (tarea.repeticion === "mensual" ? desdeISO(tarea.fecha).d : null),
    hecha: false,
    anteriorId: idAnterior || null
  };
}

/** Orden de listas: atrasadas y de hoy primero, luego por fecha y título. */
export function ordenarTareas(lista) {
  return [...lista].sort((a, b) => (a.fecha || "").localeCompare(b.fecha || "") || (a.titulo || "").localeCompare(b.titulo || "", "es"));
}

/** Estado de una invitación "mejor otro día" que el invitador debe confirmar. */
export const ESTADOS_INV = {
  pendiente: "Pendiente",
  aceptada: "Aceptada",
  rechazada: "Rechazada",
  otro_dia: "Mejor otro día",
  propuesta_rechazada: "Nueva fecha no aceptada"
};
