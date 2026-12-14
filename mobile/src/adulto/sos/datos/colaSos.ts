import { CLAVES, type Almacen } from '../../../compartido/almacen/almacen';
import { instanteEnVentana } from '../dominio/instante';

/**
 * P25 T2 (S4, S5, S6) · la política de la cola de SOS.
 *
 * La cola ya se escribe ANTES de la red (S5): el instante del toque queda
 * en el almacén y ningún fallo lo borra. Lo que vive acá además es la
 * política del reenvío, y es de producto: una emergencia JAMÁS se descarta
 * — ni un 401, ni un sin conexión, ni una ventana vencida — y una alerta
 * que no pudo salir JAMÁS frena a la siguiente (RF-14.5): el SOS no depende
 * de nada más, tampoco de otra emergencia.
 */

/**
 * S4: la espera creciente del reintento, en lugar del intervalo fijo de
 * 15 s. Crece porque una red caída no se arregla a martillazos: el primer
 * reintento va rápido — el toque es fresco y el fallo puede ser de un
 * segundo — y desde ahí cada pausa se duplica hasta el tope de un minuto,
 * para no gastar batería ni datos reintentando cada 15 s durante horas.
 * Crece, pero no se rinde NUNCA: la escala no tiene último intento, la
 * emergencia sigue intentando hasta que el servidor la confirma.
 *
 * Es la misma escala de la cola de confirmaciones (T1,
 * `rutina/datos/colaConfirmaciones.ts`); acá tiene nombre propio porque
 * mudarla a `compartido` toca el slice de rutina y esta tarea no toca ese
 * camino (deuda pendiente: una sola escala para las dos colas).
 */
export const ESPERAS_DE_REINTENTO_SOS_MS: readonly number[] = [
  2_000,
  4_000,
  8_000,
  16_000,
  32_000,
  60_000,
];

export interface SosEnCola {
  activatedAt: string;
  /**
   * S5: el contrato la rechazó para siempre (400 INVALID_ACTIVATED_AT —
   * más de 24 h en el pasado). Dejó de reintentarse y quedó marcada acá:
   * no hay retiro ni borrado, porque el registro de que hubo una emergencia
   * es lo último que este cliente tira.
   */
  noEnviada?: boolean;
}

function esItemDeCola(valor: unknown): valor is SosEnCola {
  if (typeof valor !== 'object' || valor === null) {
    return false;
  }
  return typeof (valor as { activatedAt?: unknown }).activatedAt === 'string';
}

export function leerColaSos(almacen: Almacen): SosEnCola[] {
  const crudo = almacen.leer(CLAVES.sosPendiente);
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

/** S5: persistir ANTES de intentar la red — esta es la primera escritura. */
export function encolarSos(almacen: Almacen, activatedAt: string): void {
  const cola = leerColaSos(almacen);
  cola.push({ activatedAt });
  almacen.escribir(CLAVES.sosPendiente, JSON.stringify(cola));
}

/** Sólo la respuesta del contrato llega hasta acá: retira la servida. */
export function retirarSos(almacen: Almacen, activatedAt: string): void {
  const cola = leerColaSos(almacen);
  const indice = cola.findIndex(item => item.activatedAt === activatedAt);
  if (indice === -1) {
    return;
  }
  cola.splice(indice, 1);
  almacen.escribir(CLAVES.sosPendiente, JSON.stringify(cola));
}

/**
 * S5: marcar la que el contrato no quiere. Deja de reintentarse, se dice en
 * pantalla y NO se borra. Marcar dos veces no reescribe la cola: los bytes
 * de una emergencia no cambian por gusto.
 */
export function marcarSosNoEnviada(almacen: Almacen, activatedAt: string): void {
  const cola = leerColaSos(almacen);
  const item = cola.find(candidata => candidata.activatedAt === activatedAt);
  if (item === undefined || item.noEnviada === true) {
    return;
  }
  item.noEnviada = true;
  almacen.escribir(CLAVES.sosPendiente, JSON.stringify(cola));
}

/**
 * S4: despachable es la alerta que todavía puede salir sola — ni marcada
 * como no enviada, ni fuera de la ventana del contrato. La que ya no puede
 * no ocupa turno: nunca traba a la que sí.
 */
export function esDespachable(item: SosEnCola, ahoraMs: number): boolean {
  return item.noEnviada !== true && instanteEnVentana(Date.parse(item.activatedAt), ahoraMs);
}
