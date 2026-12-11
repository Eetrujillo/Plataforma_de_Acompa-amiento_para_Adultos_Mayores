/**
 * RF-14.2: el detonante del SOS es una presión sostenida de 3 s. La constante
 * vive SÓLO acá: la skill `senior-ui-wcag` (§7) dice 5 s; si el humano decide
 * ese valor, es el único número que se toca en una línea — la copia visible y
 * las pruebas viajan con la constante, no con números a mano.
 */
export const MS_PRESION_SOSTENIDA = 3000;

export const SEGUNDOS_PEDIDOS = MS_PRESION_SOSTENIDA / 1000;

/** S2: la instrucción se ve ANTES de tocar y dice el número real. */
export const INSTRUCCION_SOS = `Mantené presionado ${SEGUNDOS_PEDIDOS} segundos`;

/**
 * S4: el plan puro de la prensa. El gancho le agrega el reloj y el timer; el
 * plan sólo decide estados. `inicio` es el momento del onPressIn.
 */
export type PlanPresion = { tipo: 'reposo' } | { tipo: 'presionando'; inicio: number };

export type EventoPresion = { tipo: 'presionar'; ahora: number } | { tipo: 'soltar' };

/**
 * S2: presionar mientras ya corre no reinicia el conteo — el inicio se toma
 * UNA vez. Soltar siempre vuelve al reposo.
 */
export function planPresion(plan: PlanPresion, evento: EventoPresion): PlanPresion {
  if (evento.tipo === 'soltar') {
    return { tipo: 'reposo' };
  }
  return plan.tipo === 'presionando' ? plan : { tipo: 'presionando', inicio: evento.ahora };
}

/** Los ms que faltan para completar la prensa (nunca negativos). */
export function restaPresion(inicio: number, ahora: number): number {
  return Math.max(0, inicio + MS_PRESION_SOSTENIDA - ahora);
}

/** S10: el dígito del contador, portador de texto — no sólo la barra. */
export function segundosRestantes(inicio: number, ahora: number): number {
  return Math.ceil(restaPresion(inicio, ahora) / 1000);
}
