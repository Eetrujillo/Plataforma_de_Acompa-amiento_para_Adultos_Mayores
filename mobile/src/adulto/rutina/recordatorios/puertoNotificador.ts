import type { Recordatorio } from './planificadorRecordatorios';

/**
 * Puerto del dispositivo para los recordatorios (S4/S5). Estrecho a propósito:
 * el planificador no sabe si al otro lado hay Notifee, alarmas o nada.
 *
 * S5 exige que el estado del permiso de alarmas exactas esté «verificado, no
 * supuesto»: por eso este puerto lo expone como dato (y nada aquí lo adivina).
 */
export type EstadoNotificaciones = 'concedido' | 'noConcedido';
export type EstadoAlarmasExactas = 'concedido' | 'noConcedido' | 'noRequerido';

export interface EstadoPermisos {
  notificaciones: EstadoNotificaciones;
  alarmasExactas: EstadoAlarmasExactas;
}

export interface NotificadorRecordatorios {
  /**
   * Consulta de sólo lectura, sin pedir nada. Para mostrar el estado
   * verificado en la pantalla, no para interruptores invisibles.
   */
  consultar(): Promise<EstadoPermisos>;

  /**
   * Pide los dos permisos, de forma explícita (S5): el de notificaciones con
   * el diálogo del sistema y el de alarmas exactas reportando su estado. Los
   * llama una acción visible del usuario, nunca un arranque en medio de un
   * flujo — un permiso pedido sin ser visto es un permiso perdido.
   */
  pedir(): Promise<EstadoPermisos>;

  /** Programa un aviso. No agrupa: el planificador decide la lista. */
  programar(recordatorio: Recordatorio): Promise<void>;

  /** Cancela todo lo programado o mostrado del día: refrescar es reponer. */
  cancelarTodo(): Promise<void>;

  /**
   * Sólo cuando el estado verificado `alarmasExactas` devuelve
   * `noConcedido`: abre los ajustes del sistema donde el permiso se concede.
   */
  abrirAjustesAlarma(): Promise<void>;
}
