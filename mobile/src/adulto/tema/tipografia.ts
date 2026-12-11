/**
 * SN-1: cuerpo ≥ 20 y títulos ≥ 28, con `allowFontScaling` siempre activo.
 * Los números salen de los artboards; el piso, de la skill senior-ui-wcag.
 */
export const tipografia = {
  pisoCuerpo: 20,
  pisoTitulo: 28,
  titulo: 30,
  cuerpo: 21,
  cuerpoGrande: 22,
  etiqueta: 20,
  /** Interlineado mínimo de la skill (§1): 1.5. */
  interlineado: 1.5,
} as const;
