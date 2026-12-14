/**
 * Puerto del notificador del modo guardia (T2): la mitad testeable. El
 * adaptador real (Notifee, con foreground service y canales Android) vive
 * en `notificadorGuardia.ts` y ningún test lo importa — igual que el
 * adaptador de recordatorios del binario adulto.
 *
 * Lo que el puerto NO sabe: cómo se decide si un aviso se notifica (eso es
 * dominio puro) ni cómo se abre el canal realtime (eso es el puerto
 * realtime compartido).
 */

/**
 * La notificación de una alerta que ya decidió el dominio. `identidad` es
 * la clave estable del aviso (`sos:<id>` o `dispositivo:<seniorId>:<hora>`):
 * el adaptador la usa para NO repetir el mismo aviso cuando dos oyentes —
 * el gancho del panel y la tarea del servicio — reciben el mismo evento.
 */
export interface NotificacionDeAlerta {
  titulo: string;
  cuerpo: string;
  identidad: string;
}

/** La tarea del foreground service: promesa viva mientras el servicio corre. */
export type TareaDeGuardia = () => Promise<void>;

export interface NotificadorGuardia {
  /**
   * S6: `registerForegroundService` a nivel de módulo (T3). El adaptador
   * la registra UNA vez; la tarea devuelve una promesa que se resuelve al
   * apagar la guardia.
   */
  registrarTarea(tarea: TareaDeGuardia): void;
  /**
   * S6: el permiso de notificaciones del sistema (Android 13+). Sin él la
   * alerta no se muestra aunque el servicio escuche: el interruptor lo
   * pide ANTES de encender la guardia y no la enciende si se niega.
   */
  pedirPermiso(): Promise<boolean>;
  /**
   * S2: arranca el servicio en primer plano con la notificación fija
   * «Acompañamiento en guardia» (canal de baja importancia).
   */
  iniciarGuardia(): Promise<void>;
  /**
   * S4: apaga el servicio (`stopForegroundService`) y retira la
   * notificación fija.
   */
  detenerGuardia(): Promise<void>;
  /** S3: la notificación local de una alerta (canal de ALTA importancia). */
  notificarAlerta(notificacion: NotificacionDeAlerta): Promise<void>;
}

/** Doble en memoria para tests del gancho, la tarea y la composición. */
export function crearNotificadorGuardiaEnMemoria(opciones: { permisoConcedido?: boolean } = {}): NotificadorGuardia & {
  iniciada(): number;
  detenida(): number;
  alertas(): NotificacionDeAlerta[];
  permisosPedidos(): number;
  /** Cambia la concesión simulada para el próximo pedido. */
  concederPermiso(concedido: boolean): void;
  /** Corre la tarea registrada, como Notifee la corre al mostrar la notificación fija. */
  arrancarLaTarea(): Promise<void>;
} {
  const estado = { inicios: 0, paradas: 0, avisos: [] as NotificacionDeAlerta[], permisos: 0 };
  let permiso = opciones.permisoConcedido ?? true;
  let tareaRegistrada: TareaDeGuardia | null = null;

  return {
    registrarTarea(tarea: TareaDeGuardia): void {
      tareaRegistrada = tarea;
    },
    async pedirPermiso(): Promise<boolean> {
      estado.permisos += 1;
      return permiso;
    },
    async iniciarGuardia() {
      estado.inicios += 1;
    },
    async detenerGuardia() {
      estado.paradas += 1;
    },
    async notificarAlerta(notificacion) {
      estado.avisos.push(notificacion);
    },
    iniciada: () => estado.inicios,
    detenida: () => estado.paradas,
    alertas: () => estado.avisos,
    permisosPedidos: () => estado.permisos,
    concederPermiso(concedido: boolean): void {
      permiso = concedido;
    },
    arrancarLaTarea(): Promise<void> {
      if (tareaRegistrada === null) {
        return Promise.reject(new Error('la tarea del servicio no quedó registrada'));
      }
      return tareaRegistrada();
    },
  };
}
