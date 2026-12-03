/**
 * Medidas táctiles y de distribución del binario familiar. El mínimo táctil
 * de 48 y la separación de 8 se copian del muro de calidad del binario senior
 * porque son límites universalmente útiles; el resto es propio de la app del
 * cuidador (artboards cuidador-flujo).
 */
export const toque = {
  minimo: 48,
  separacion: 8,
  tarjeta: 72,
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
  chico: 12,
  grande: 18,
} as const;
