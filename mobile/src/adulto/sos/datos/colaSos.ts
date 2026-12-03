import { CLAVES, type Almacen } from '../../../compartido/almacen/almacen';

/**
 * S5: el reintento es periódico, una vez cada 15 s — el mínimo que pide
 * RF-14.5. La política completa de cola y backoff es HU-030 y no se anticipa
 * acá (L3).
 */
export const INTERVALO_REINTENTO_SOS_MS = 15_000;

/**
 * S5/S11: la cola vive en el almacén, con los instantes del toque ya
 * capturados (S4). Nada la descarta — ni un 401, ni un sin conexión, ni una
 * ventana vencida: sólo la respuesta del contrato retira una alerta.
 */
export interface SosEnCola {
  activatedAt: string;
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

/** Sólo una respuesta del contrato llega hasta acá: retira la servida. */
export function retirarPrimeraSos(almacen: Almacen): void {
  const cola = leerColaSos(almacen);
  cola.shift();
  almacen.escribir(CLAVES.sosPendiente, JSON.stringify(cola));
}
