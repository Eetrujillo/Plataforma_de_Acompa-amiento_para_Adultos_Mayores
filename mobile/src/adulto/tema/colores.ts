/**
 * Paleta del binario del adulto mayor, tomada de los artboards aprobados
 * (design/adulto-mayor-flujo/*.html, bloque :root idéntico en los diez).
 * No se inventan colores: se copian y se miden.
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

  /** SN-9: el rojo es exclusivo del SOS. Ningún otro rol puede tomarlo. */
  sos: '#B3261E',
  sosProfundo: '#951B14',
  sobreSos: '#FFFFFF',
} as const;

export type NombreDeColor = keyof typeof colores;
