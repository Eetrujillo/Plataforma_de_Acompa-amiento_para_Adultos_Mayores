import type { PuntoUbicacion } from './punto';

/**
 * S5: la cadencia ADAPTATIVA del envío periódico. Los intervalos son
 * constantes nombradas — nunca un número suelto en un timer — y la cadencia
 * la maneja el CLIENTE (D3 del contrato: el servidor no programa envíos ni
 * sabe qué cadencia usó el teléfono).
 *
 * Quieto — no se movió más de `DISTANCIA_MOVIMIENTO_METROS` desde el último
 * punto enviado — espera 20 minutos: el histórico del día ya tiene dónde está
 * el adulto mayor y cada envío enciende el GPS y gasta batería. En
 * movimiento — se movió más — espera 5 minutos: hay recorrido que seguir.
 */
export const INTERVALO_QUIETO_MS = 20 * 60 * 1000;
export const INTERVALO_EN_MOVIMIENTO_MS = 5 * 60 * 1000;

/**
 * S5: el umbral de movimiento. Si el adulto mayor se movió MÁS de esta
 * distancia respecto del último punto enviado, se está trasladando y la
 * cadencia se acorta; si no, se queda la cadencia larga.
 */
export const DISTANCIA_MOVIMIENTO_METROS = 100;

/** Un lugar del mapa: lo único que la distancia necesita de un punto. */
export type Coordenada = Pick<PuntoUbicacion, 'lat' | 'lng'>;

const RADIO_TIERRA_METROS = 6_371_000;

/** Grados a radianes: la fórmula esférica trabaja en radianes. */
function aRadianes(grados: number): number {
  return (grados * Math.PI) / 180;
}

/**
 * S5: la distancia en metros entre dos coordenadas por la fórmula de
 * Haversine — la esfera terrestre de radio medio, la misma que se usa para
 * medir «más de 100 metros» en la superficie. Función pura: sin reloj, sin
 * estado, sin red.
 */
export function distanciaEnMetros(desde: Coordenada, hasta: Coordenada): number {
  const dLat = aRadianes(hasta.lat - desde.lat);
  const dLng = aRadianes(hasta.lng - desde.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(aRadianes(desde.lat)) * Math.cos(aRadianes(hasta.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * RADIO_TIERRA_METROS * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * S5: ¿la posición se movió MÁS de `metros` respecto de la anterior? El borde
 * es estricto: exactamente 100 m no es «más de 100 metros» y no cuenta como
 * movimiento.
 */
export function estaLejosDe(
  anterior: Coordenada,
  actual: Coordenada,
  metros: number = DISTANCIA_MOVIMIENTO_METROS,
): boolean {
  return distanciaEnMetros(anterior, actual) > metros;
}

/**
 * S5: cuánto esperar hasta el PRÓXIMO punto.
 *
 * Si hubo punto anterior y la distancia hasta este punto supera los 100 m, el
 * adulto mayor está en movimiento → `INTERVALO_EN_MOVIMIENTO_MS` (5 min). En
 * cualquier otro caso — el primer punto (no hay con qué comparar), o no se
 * movió más de 100 m — la cadencia es la de quieto → `INTERVALO_QUIETO_MS`
 * (20 min). El borde es estricto: 100 m exactos son «quieto».
 */
export function intervaloParaSiguienteEnvio(
  anterior: Coordenada | null,
  actual: Coordenada,
  metros: number = DISTANCIA_MOVIMIENTO_METROS,
): number {
  if (anterior === null) {
    return INTERVALO_QUIETO_MS;
  }
  return estaLejosDe(anterior, actual, metros) ? INTERVALO_EN_MOVIMIENTO_MS : INTERVALO_QUIETO_MS;
}

/**
 * Los estados visibles del envío (S5, S3). `frase` sale del sobre del
 * contrato por `code` (RG-2); cuando el corte lo decidió la pantalla
 * (revocar), la frase es la del producto, no una inventada del sobre.
 */
export type EstadoEnvio =
  | { tipo: 'consultando' }
  | { tipo: 'sinPermiso' }
  | { tipo: 'sinMedicion' }
  | { tipo: 'activo' }
  | { tipo: 'sinConsentimiento'; frase: string | null }
  | { tipo: 'falla'; frase: string };
