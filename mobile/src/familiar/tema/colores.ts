/**
 * Paleta del binario FAMILIAR/CUIDADOR, tomada de los artboards aprobados
 * (design/cuidador-flujo/*.html, bloque :root idéntico en todos). No se
 * inventan colores: se copian y se miden en las pruebas de cada pantalla.
 */
export const colores = {
  fondo: '#FAF8F3',
  lienzo: '#E9E5DB',
  superficie: '#FFFFFF',
  tinta: '#24313B',
  tintaSecundaria: '#51616D',
  linea: '#D9D5CB',

  exito: '#1B6B43',
  exitoFondo: '#E3F1E7',
  aviso: '#A2570B',
  avisoFondo: '#FBEEDC',
  info: '#1A5EA8',
  infoFondo: '#E4EEF8',
} as const;

export type NombreDeColor = keyof typeof colores;
