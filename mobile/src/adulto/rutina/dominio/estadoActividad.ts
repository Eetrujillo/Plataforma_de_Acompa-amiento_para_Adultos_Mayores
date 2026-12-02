import { colores, type ColorHex } from '../../tema';
import type { Actividad } from './Actividad';

/**
 * Los tres estados que RF-11.2 pide distinguir por texto + ícono + forma (SN-4).
 *
 * Deuda técnica declarada (R4-1 de docs/backlog-front.md): el contrato todavía
 * no puede portar el cumplimiento. La rutina devuelve solo `status: 'APPROVED'`
 * y no existe `completedAt` ni estado «cumplida». Por eso:
 *   - alcanzables hoy: PARA_HOY y VENCIDA;
 *   - CUMPLIDA está declarada —sus portadores existen y se testean— pero no se
 *     alcanza en ejecución hasta que el backend exponga el cumplimiento.
 * RF-11.2 NO se cierra con esto: ver el veredicto en odd/tasks/hu-018-rutina-dia.md.
 */
export type EstadoVisible = 'PARA_HOY' | 'CUMPLIDA' | 'VENCIDA';

/**
 * Se declara como `boolean` a propósito: si el día que el backend publique el
 * cumplimiento esto pasa a `true`, el resto del cliente no cambia una línea.
 */
export const CUMPLIMIENTO_DISPONIBLE: boolean = false;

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
  marcadaCumplida: boolean;
}

/**
 * Devuelve `null` cuando la ocurrencia no pertenece a la rutina del adulto
 * mayor. El contrato ya filtra por `APPROVED`, así que hoy esto no debería
 * ocurrir: si ocurre, la tarjeta no se dibuja en vez de mentir con un estado.
 */
export function estadoVisible(entrada: EntradaDeEstado): EstadoVisible | null {
  if (entrada.actividad.status !== 'APPROVED') {
    return null;
  }
  if (CUMPLIMIENTO_DISPONIBLE && entrada.marcadaCumplida) {
    return 'CUMPLIDA';
  }
  const programadaPara = Date.parse(entrada.actividad.scheduledAt);
  if (Number.isNaN(programadaPara)) {
    return null;
  }
  return programadaPara <= entrada.ahora ? 'VENCIDA' : 'PARA_HOY';
}
