import { CLAVES, type Almacen } from '../../../compartido/almacen/almacen';

/**
 * S1/S3 (HU-029): la cola de confirmaciones offline. Un «Ya lo hice» sin red
 * no se pierde: se persiste ANTES de intentar la red con el instante del
 * toque capturado UNA vez (S3), y el reenvío manda ESE instante — la hora de
 * la sincronización no lo reemplaza (la excepción declarada del contrato, S9:
 * el PUT acepta `completedAt` y el servidor valida forma y ventana).
 */

/**
 * S6: la ventana del toque que el contrato valida (60 s de futuro / 24 h de
 * pasado, bordes inclusivos, los mismos valores del SOS). La usa el reenvío
 * para no despachar un toque que el servidor rechazaría por siempre — y un
 * toque fuera de ventana NO se descarta: se queda en cola con su frase, igual
 * que la alerta SOS (S8). El reloj del servidor es la referencia; el del
 * teléfono puede desincronizarse.
 */
export const FUTURO_MAX_MS = 60_000;
export const PASADO_MAX_MS = 24 * 60 * 60 * 1000;

export interface ConfirmacionEnCola {
  /** S3: el instante del toque, capturado una vez al presionar. */
  completedAt: string;
  /** La ocurrencia a la que el toque pertenece. */
  activityId: string;
}

function esItemDeCola(valor: unknown): valor is ConfirmacionEnCola {
  if (typeof valor !== 'object' || valor === null) {
    return false;
  }
  const posible = valor as { completedAt?: unknown; activityId?: unknown };
  return typeof posible.completedAt === 'string' && typeof posible.activityId === 'string';
}

export function leerColaConfirmaciones(almacen: Almacen): ConfirmacionEnCola[] {
  const crudo = almacen.leer(CLAVES.confirmacionesPendientes);
  if (crudo === null) {
    return [];
  }
  try {
    const guardada = JSON.parse(crudo) as unknown;
    if (!Array.isArray(guardada)) {
      return [];
    }
    return guardada.filter(esItemDeCola);
  } catch {
    return [];
  }
}

/** S1: persistir ANTES de cualquier intento de red — esta es la primera escritura. */
export function encolarConfirmacion(
  almacen: Almacen,
  confirmacion: ConfirmacionEnCola,
): void {
  const cola = leerColaConfirmaciones(almacen);
  cola.push({ completedAt: confirmacion.completedAt, activityId: confirmacion.activityId });
  almacen.escribir(CLAVES.confirmacionesPendientes, JSON.stringify(cola));
}

/**
 * S1/S2: el reenvío servido por una respuesta del contrato sale (FIFO, como
 * la cola del SOS), y el deshacer del cliente retira las pendientes de SU
 * ocurrencia — una decisión en cola que todavía no salió no se manda.
 */
export function retirarPrimeraConfirmacion(almacen: Almacen): void {
  const cola = leerColaConfirmaciones(almacen);
  cola.shift();
  almacen.escribir(CLAVES.confirmacionesPendientes, JSON.stringify(cola));
}

export function retirarConfirmacionesDeActividad(almacen: Almacen, activityId: string): void {
  const cola = leerColaConfirmaciones(almacen);
  const quedan = cola.filter(item => item.activityId !== activityId);
  if (quedan.length === cola.length) {
    return;
  }
  almacen.escribir(CLAVES.confirmacionesPendientes, JSON.stringify(quedan));
}

/** S6: la ventana del toque contra el reloj inyectado, bordes inclusivos. */
export function toqueEnVentana(toqueMs: number, ahoraMs: number): boolean {
  const transcurrido = toqueMs - ahoraMs;
  return transcurrido <= FUTURO_MAX_MS && transcurrido >= -PASADO_MAX_MS;
}
