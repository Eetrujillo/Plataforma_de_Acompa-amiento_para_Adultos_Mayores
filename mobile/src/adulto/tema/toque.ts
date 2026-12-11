/**
 * SN-2: 48×48 mínimo de área táctil y 8 de separación entre controles.
 * El área táctil puede ser mayor que el dibujo: cuenta el padding.
 */
export const toque = {
  minimo: 48,
  separacion: 8,
  boton: 64,
  botonAuxiliar: 64,
  tarjeta: 96,
  botonMini: 52,
  anchoBotonMini: 130,
  sos: 84,
} as const;

/** SN-8: transiciones de 200 ms como techo, y ninguna si el sistema pide menos. */
export const movimiento = {
  duracionMaximaMs: 200,
} as const;

export const espaciado = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 28,
} as const;

export const radio = {
  chico: 14,
  medio: 18,
  grande: 20,
  redondo: 999,
} as const;
