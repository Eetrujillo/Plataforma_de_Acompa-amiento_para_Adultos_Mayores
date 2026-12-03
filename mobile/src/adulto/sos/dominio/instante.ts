/**
 * S4: el instante del toque viaja como `activatedAt` — la única excepción
 * declarada del producto en que el CLIENTE pone una hora. El contrato la
 * acota: no más de 60 s en el futuro ni más de 24 h en el pasado respecto del
 * reloj del servidor, bordes inclusivos (docs/sos-api.md).
 */
export const SEGUNDOS_FUTURO_MAXIMOS = 60;
export const HORAS_PASADO_MAXIMAS = 24;

const MS_POR_SEGUNDO = 1000;
const MS_POR_HORA = 60 * 60 * 1000;

/** Devuelve si el instante entra en la ventana del contrato, inclusiva. */
export function instanteEnVentana(instanteMs: number, ahoraMs: number): boolean {
  return (
    instanteMs <= ahoraMs + SEGUNDOS_FUTURO_MAXIMOS * MS_POR_SEGUNDO &&
    instanteMs >= ahoraMs - HORAS_PASADO_MAXIMAS * MS_POR_HORA
  );
}

/** S4: el cuerpo manda el instante en ISO-8601 con zona (docs/sos-api.md). */
export function aInstanteContrato(instanteMs: number): string {
  return new Date(instanteMs).toISOString();
}
