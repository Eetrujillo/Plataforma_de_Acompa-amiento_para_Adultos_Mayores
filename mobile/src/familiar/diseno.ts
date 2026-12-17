import { espaciado } from './tema';

/**
 * Aire del binario familiar, tomado de `design/system.md` («Aire, márgenes y
 * ritmo»). Se deriva de los tokens de `tema/toque.ts` cuando el escalón
 * existe; los dos valores que el sistema pide y la escala no tiene —24 de
 * margen lateral y 18/20 de relleno de tarjeta— viven escritos UNA sola vez
 * acá y no sueltos en cada pantalla. Ningún color nuevo: los colores siguen
 * siendo sólo los del tema.
 */
export const aire = {
  /** Margen lateral de pantalla: 24 = `espaciado.xl` (20) + `espaciado.xs` (4). */
  margenLateral: espaciado.xl + espaciado.xs,
  /** Aire vertical de pantalla y antes de la barra de pestañas: 16. */
  aireVertical: espaciado.lg,
  /** Relleno de tarjeta: 18 arriba/abajo. */
  rellenoTarjetaVertical: 18,
  /** Relleno de tarjeta: 20 a los lados. */
  rellenoTarjetaHorizontal: espaciado.xl,
  /** Relleno de aviso o banda: 14 arriba/abajo. */
  rellenoAvisoVertical: 14,
  /** Relleno de aviso o banda: 18 a los lados. */
  rellenoAvisoHorizontal: 18,
  /** Separación entre bloques de una pantalla: 16. */
  separacionBloques: espaciado.lg,
  /** Separación entre controles de una fila: 12. */
  separacionControles: espaciado.md,
} as const;
