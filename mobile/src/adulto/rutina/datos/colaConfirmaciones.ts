import { CLAVES, type Almacen } from '../../../compartido/almacen/almacen';
import { ErrorDelContrato } from '../../../compartido/http/errores';
import type { RepositorioRutina } from './repositorioRutina';

/**
 * S1/S3 (HU-029): la cola de confirmaciones offline. Un «Ya lo hice» sin red
 * no se pierde: se persiste ANTES de intentar la red con el instante del
 * toque capturado UNA vez (S3), y el reenvío manda ESE instante — la hora de
 * la sincronización no lo reemplaza (la excepción declarada del contrato, S9:
 * el PUT acepta `completedAt` y el servidor valida forma y ventana).
 *
 * La entrega la toma el drenador: en orden, de a una, con espera creciente
 * ante una caída de red, retirando el ítem que el contrato rechaza (un 4xx)
 * y releyendo la rutina DEL SERVIDOR cuando la cola queda drenada.
 */

/**
 * La clave de la cola vive junto a su lector: es un caché del slice de
 * rutina, no del binario entero. Es la MISMA clave del registro compartido
 * (`CLAVES.confirmacionesPendientes`): la cola sobrevive a un reinicio con
 * los mismos bytes que escribió siempre.
 */
export const CLAVE_COLA_CONFIRMACIONES = CLAVES.confirmacionesPendientes;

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

/**
 * S1/S6: un ítem de cola lleva lo mínimo: el id de la actividad y el
 * instante del toque, en el formato del contrato (ISO). Ni tokens ni
 * credenciales — el JWT sigue en el Keystore (RG-3) y acá no viaja copia.
 */
export interface ConfirmacionEnCola {
  /** La ocurrencia a la que el toque pertenece. */
  actividadId: string;
  /** S3: el instante del toque, capturado una vez al presionar. */
  tocadaEn: string;
}

function esItemDeCola(valor: unknown): valor is ConfirmacionEnCola {
  if (typeof valor !== 'object' || valor === null) {
    return false;
  }
  const item = valor as Record<string, unknown>;
  return typeof item.actividadId === 'string' && typeof item.tocadaEn === 'string';
}

export function leerColaConfirmaciones(almacen: Almacen): ConfirmacionEnCola[] {
  const crudo = almacen.leer(CLAVE_COLA_CONFIRMACIONES);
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

/**
 * S1: persistir ANTES de intentar la red — esta es la primera escritura, la
 * que sobrevive a un cierre de la app. El PUT del cumplimiento es
 * idempotente, así que un segundo toque del mismo día no agrega nada: si el
 * id ya espera, se conserva el PRIMER instante del toque y la cola no crece.
 */
export function encolarConfirmacion(
  almacen: Almacen,
  actividadId: string,
  tocadaEn: string,
): void {
  const cola = leerColaConfirmaciones(almacen);
  if (cola.some(item => item.actividadId === actividadId)) {
    return;
  }
  cola.push({ actividadId, tocadaEn });
  almacen.escribir(CLAVE_COLA_CONFIRMACIONES, JSON.stringify(cola));
}

/**
 * Sólo una respuesta del contrato —o una entrega directa que el servidor
 * confirmó— llega hasta acá: retira el ítem servido. Una caída de red JAMÁS
 * llama esto: el toque ya está persistido y vale más repetirlo (idempotente)
 * que fingir que salió. El registro de que se pidió es lo último que este
 * cliente tira.
 */
export function retirarConfirmacion(almacen: Almacen, actividadId: string): void {
  const cola = leerColaConfirmaciones(almacen);
  const indice = cola.findIndex(item => item.actividadId === actividadId);
  if (indice === -1) {
    return;
  }
  cola.splice(indice, 1);
  almacen.escribir(CLAVE_COLA_CONFIRMACIONES, JSON.stringify(cola));
}

/**
 * S2/S8: el deshacer del cliente retira las pendientes de SU ocurrencia —
 * una decisión en cola que todavía no salió no se manda.
 */
export function retirarConfirmacionesDeActividad(almacen: Almacen, actividadId: string): void {
  const cola = leerColaConfirmaciones(almacen);
  const quedan = cola.filter(item => item.actividadId !== actividadId);
  if (quedan.length === cola.length) {
    return;
  }
  almacen.escribir(CLAVE_COLA_CONFIRMACIONES, JSON.stringify(quedan));
}

/** S6: la ventana del toque contra el reloj inyectado, bordes inclusivos. */
export function toqueEnVentana(toqueMs: number, ahoraMs: number): boolean {
  const transcurrido = toqueMs - ahoraMs;
  return transcurrido <= FUTURO_MAX_MS && transcurrido >= -PASADO_MAX_MS;
}

/** Firma del timer inyectable: agenda y devuelve cómo cancelar. */
export type Programador = (ejecutar: () => void, ms: number) => () => void;

/** El arranque por defecto es el timer del entorno; las pruebas inyectan. */
export function agendarConTimeout(ejecutar: () => void, ms: number): () => void {
  const id = setTimeout(ejecutar, ms);
  return () => clearTimeout(id);
}

/**
 * S3: la espera creciente del reintento. Si la cola de SOS termina
 * compartiendo la escala (T2), la constante se muda a compartido; mientras
 * tanto cada cola tiene la suya y ninguna inventa tiempos en una prueba.
 */
export const ESPERAS_DE_REINTENTO_MS: readonly number[] = [
  2_000,
  4_000,
  8_000,
  16_000,
  32_000,
  60_000,
];

export interface OpcionesDrenador {
  almacen: Almacen;
  repositorio: Pick<RepositorioRutina, 'confirmarCumplimiento' | 'obtenerDelDia'>;
  /** Timer inyectado: ninguna prueba espera tiempo real. */
  programar?: Programador;
  /**
   * S3: un 4xx del contrato retira el ítem y sube el error del sobre —
   * reintentar un 404 o un 400 en bucle esconde el problema (RG-2).
   */
  alRechazarContrato?: ((error: ErrorDelContrato, actividadId: string) => void) | undefined;
  /**
   * S2: la cola quedó vacía y hubo entregas — la rutina se relee DEL
   * SERVIDOR; el drenador no parchea ninguna fila por su cuenta.
   */
  alDrenar?: (() => void) | undefined;
}

export interface DrenadorConfirmaciones {
  /** Pide una pasada ahora: el arranque del gancho y la vuelta de la red. */
  reintentar(): void;
  /**
   * S3: anota el fallo de red de un PUT que viajó por fuera del drenador
   * (el camino directo del toque) y agenda el reintento con la espera
   * creciente. No manda nada de inmediato: la red acaba de fallar.
   */
  anotarFalloDeRed(): void;
  /** Cancela el reintento programado: la pantalla ya no está. */
  detener(): void;
}

/**
 * S3: lo que el contrato rechaza no se reintenta para siempre. Un 4xx retira
 * el ítem; un 5xx o una caída de red son de la red y la espera crece.
 */
export function esRechazoDelContrato(error: unknown): error is ErrorDelContrato {
  return (
    error instanceof ErrorDelContrato && error.estado >= 400 && error.estado < 500
  );
}

/**
 * S2: el drenador es el único emisor de lo que espera en cola. Un pedido en
 * vuelo por vez, en el orden en que se tocaron: la respuesta del servidor es
 * la que manda, y sólo cuando la cola queda vacía —y con entregas— se pide
 * la relectura completa de la rutina.
 */
export function iniciarDrenadorConfirmaciones({
  almacen,
  repositorio,
  programar = agendarConTimeout,
  alRechazarContrato,
  alDrenar,
}: OpcionesDrenador): DrenadorConfirmaciones {
  let detenido = false;
  let corriendo = false;
  let programado = false;
  let cancelarProgramado: (() => void) | null = null;
  let fallosSeguidos = 0;
  let entregoAlgo = false;

  const espera = (): number => {
    const indice = Math.min(fallosSeguidos - 1, ESPERAS_DE_REINTENTO_MS.length - 1);
    return ESPERAS_DE_REINTENTO_MS[indice] ?? ESPERAS_DE_REINTENTO_MS[0]!;
  };

  const agendar = (): void => {
    if (detenido || corriendo || programado) {
      return;
    }
    programado = true;
    cancelarProgramado = programar(() => {
      programado = false;
      cancelarProgramado = null;
      drenar();
    }, espera());
  };

  async function drenar(): Promise<void> {
    if (detenido || corriendo) {
      return;
    }
    corriendo = true;
    try {
      for (;;) {
        if (detenido) {
          return;
        }
        const primero = leerColaConfirmaciones(almacen)[0];
        if (primero === undefined) {
          if (entregoAlgo) {
            entregoAlgo = false;
            alDrenar?.();
          }
          return;
        }
        try {
          // S9: el reenvío manda EL INSTANTE DEL TOQUE persistido — la hora
          // de la sincronización no lo reemplaza. Es la excepción declarada
          // del contrato: el PUT acepta `completedAt` y el servidor valida
          // forma y ventana.
          await repositorio.confirmarCumplimiento(primero.actividadId, primero.tocadaEn);
        } catch (error) {
          if (esRechazoDelContrato(error)) {
            // S3: el servidor habló y dijo no. El ítem sale de la cola sea
            // cual sea el estado del gancho — es un hecho del dispositivo —
            // y el mensaje del sobre sube a la pantalla una sola vez.
            retirarConfirmacion(almacen, primero.actividadId);
            if (!detenido) {
              alRechazarContrato?.(error, primero.actividadId);
            }
            continue;
          }
          if (detenido) {
            return;
          }
          // S3: una caída de red no retira nada — el toque ya está
          // persistido y repetirlo es barato porque el PUT es idempotente.
          // La espera crece con cada fallo seguido y vuelve a arrancar con
          // la primera entrega.
          fallosSeguidos += 1;
          corriendo = false;
          agendar();
          return;
        }
        fallosSeguidos = 0;
        // La respuesta del contrato llegó: el ítem sale, esté el gancho
        // montado o no — repetirlo después sería un pedido de más.
        retirarConfirmacion(almacen, primero.actividadId);
        entregoAlgo = true;
      }
    } finally {
      corriendo = false;
    }
  }

  return {
    reintentar() {
      if (detenido || corriendo || programado) {
        return;
      }
      drenar();
    },
    anotarFalloDeRed() {
      // La cuenta de fallos seguidos gobierna la espera: anotar el fallo del
      // PUT directo suma al mismo reloj que los fallos del propio drenador.
      fallosSeguidos += 1;
      agendar();
    },
    detener() {
      detenido = true;
      if (cancelarProgramado !== null) {
        cancelarProgramado();
        cancelarProgramado = null;
        programado = false;
      }
    },
  };
}
