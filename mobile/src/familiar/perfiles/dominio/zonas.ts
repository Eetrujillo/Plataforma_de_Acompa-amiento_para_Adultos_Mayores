/**
 * S8: la zona horaria se ELIGE, no se adivina. El contrato valida la zona
 * contra la base IANA del runtime —una zona inventada es 400
 * INVALID_TIMEZONE y NUNCA cae en silencio a Bogotá (S8)—, así que el
 * cliente ofrece una lista CERRADA de zonas IANA válidas, con Bogotá por
 * defecto, y ninguna pantalla escribe la zona a mano.
 */
export const LISTA_DE_ZONAS = [
  'America/Bogota',
  'America/Mexico_City',
  'America/Lima',
  'America/Santiago',
  'America/Argentina/Buenos_Aires',
  'America/Caracas',
  'America/New_York',
  'Europe/Madrid',
] as const;

export type ZonaDePerfiles = (typeof LISTA_DE_ZONAS)[number];

/** S8: Bogotá es el valor que el contrato guarda cuando la zona falta. */
export const ZONA_POR_DEFECTO: ZonaDePerfiles = 'America/Bogota';
