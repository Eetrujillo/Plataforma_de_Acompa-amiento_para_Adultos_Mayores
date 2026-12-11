/**
 * El contraste se mide, no se estima (RG-6): fórmula de luminancia relativa
 * de WCAG 2.2 sobre los pares que la pantalla realmente usa. La calculadora
 * es la misma matemática que la del binario senior, pero vive en SU tema:
 * el binario familiar no importa nada de `src/adulto/` (S15).
 */
export type ColorHex = `#${string}`;

function canalANumero(canal: number): number {
  const proporcion = canal / 255;
  return proporcion <= 0.03928 ? proporcion / 12.92 : ((proporcion + 0.055) / 1.055) ** 2.4;
}

export function luminanciaRelativa(hex: ColorHex): number {
  const limpio = hex.replace('#', '');
  const rojo = Number.parseInt(limpio.slice(0, 2), 16);
  const verde = Number.parseInt(limpio.slice(2, 4), 16);
  const azul = Number.parseInt(limpio.slice(4, 6), 16);
  return 0.2126 * canalANumero(rojo) + 0.7152 * canalANumero(verde) + 0.0722 * canalANumero(azul);
}

/** Razón de contraste entre dos colores, de 1 a 21. */
export function razonDeContraste(fondo: ColorHex, texto: ColorHex): number {
  const a = luminanciaRelativa(fondo);
  const b = luminanciaRelativa(texto);
  const [claro, oscuro] = a >= b ? [a, b] : [b, a];
  return (claro + 0.05) / (oscuro + 0.05);
}

/** AA: 4,5 para texto normal, 3 para texto grande (pantalla ≥ 26). */
export const UMBRAL_AA_TEXTO = 4.5;
export const UMBRAL_AA_GRANDE = 3;

export function cumpleAA(fondo: ColorHex, texto: ColorHex, esGrande = false): boolean {
  return razonDeContraste(fondo, texto) >= (esGrande ? UMBRAL_AA_GRANDE : UMBRAL_AA_TEXTO);
}
