import { colores, type ColorHex } from '../../tema';
import type { Actividad } from './Actividad';

/**
 * Los tres estados que RF-11.2 pide distinguir por texto + ícono + forma (SN-4).
 *
 * Desde la HU-019 el contrato porta el cumplimiento
 * (docs/activities-api.md, "Confirmar el cumplimiento"): la ocurrencia trae su
 * `completedAt` del servidor y `CUMPLIDA` dejó de ser deuda R4-1. La marca
 * optimista en memoria —estado del toque, nunca del almacén— también
 * alcanza CUMPLIDA hasta que el servidor contesta (S1).
 */
export type EstadoVisible = 'PARA_HOY' | 'CUMPLIDA' | 'VENCIDA';

/**
 * Llega a `true` con la HU-019: el contrato ya porta `completedAt` y
 * CUMPLIDA es un estado real de la rutina.
 */
export const CUMPLIMIENTO_DISPONIBLE: boolean = true;

export interface Portadores {
  /** Lo que se lee. */
  etiqueta: string;
  /** Lo que se ve sin leer: tres formas distintas, no tres colores. */
  forma: 'circuloSolido' | 'circuloPunteado' | 'triangulo';
  colorTexto: ColorHex;
  colorIcono: ColorHex;
  colorFondo: ColorHex;
}

export const PORTADORES: Record<EstadoVisible, Portadores> = {
  PARA_HOY: {
    etiqueta: 'Pendiente',
    forma: 'circuloPunteado',
    colorTexto: colores.tinta,
    colorIcono: colores.info,
    colorFondo: colores.infoFondo,
  },
  CUMPLIDA: {
    etiqueta: 'Completada',
    forma: 'circuloSolido',
    colorTexto: colores.exito,
    colorIcono: colores.exito,
    colorFondo: colores.exitoFondo,
  },
  VENCIDA: {
    etiqueta: 'Vencida',
    forma: 'triangulo',
    colorTexto: colores.aviso,
    colorIcono: colores.aviso,
    colorFondo: colores.avisoFondo,
  },
};

export interface EntradaDeEstado {
  actividad: Actividad;
  /** Epoch en milisegundos. Se inyecta para poder testear con reloj fijo. */
  ahora: number;
  /**
   * Marca optimista EN MEMORIA del toque (S1, S7, S9): el estado del toque,
   * nunca algo leído del almacén. `true` es «se pidió confirmar», `false` es
   * «se pidió deshacer» — y tapa la marca del servidor hasta que el DELETE
   * contesta —, y `undefined` es «no hay toque en vuelo»: la verdad es la que
   * trae la ocurrencia (su `completedAt`).
   */
  marcadaCumplida?: boolean | undefined;
}

/**
 * Devuelve `null` cuando la ocurrencia no pertenece a la rutina del adulto
 * mayor. El contrato ya filtra por `APPROVED`, así que hoy esto no debería
 * ocurrir: si ocurre, la tarjeta no se dibuja en vez de mentir con un estado.
 *
 * La verdad del cumplimiento es la del servidor (S7): la ocurrencia con
 * `completedAt` es CUMPLIDA, y la alcanza también quien lleva la marca
 * optimista del toque (S1). Nada del almacén entra por acá.
 */
export function estadoVisible(entrada: EntradaDeEstado): EstadoVisible | null {
  if (entrada.actividad.status !== 'APPROVED') {
    return null;
  }
  const toqueEnVuelo = CUMPLIMIENTO_DISPONIBLE && entrada.marcadaCumplida !== undefined;
  if (
    (toqueEnVuelo && entrada.marcadaCumplida === true) ||
    (!toqueEnVuelo && CUMPLIMIENTO_DISPONIBLE && entrada.actividad.completedAt !== undefined)
  ) {
    return 'CUMPLIDA';
  }
  const programadaPara = Date.parse(entrada.actividad.scheduledAt);
  if (Number.isNaN(programadaPara)) {
    return null;
  }
  return programadaPara <= entrada.ahora ? 'VENCIDA' : 'PARA_HOY';
}
