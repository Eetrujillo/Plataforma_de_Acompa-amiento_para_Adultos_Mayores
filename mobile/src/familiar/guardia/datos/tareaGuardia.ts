import type { Almacen } from '../../../compartido/almacen/almacen';
import type {
  AvisoDispositivo,
  AvisoSos,
  PuertoRealtime,
} from '../../../compartido/realtime/puertoRealtime';
import type { NotificadorGuardia } from './puertoNotificadorGuardia';
import { guardiaPersistida } from './estadoGuardia';
import { notificacionDeGuardia } from '../dominio/notificacionDeGuardia';

/**
 * La tarea del servicio en primer plano (T3 · D2): la pieza que vive SIN
 * el árbol de React. Notifee la llama cada vez que la notificación fija
 * arranca el servicio — al activar la guardia y, si Android reanuda el
 * proceso, también en frío — y la promesa que devuelve mantiene el
 * servicio vivo mientras no se apague la guardia.
 *
 * Lo que hace la tarea: leer la sesión de la bóveda (sólo para el
 * handshake — el token NUNCA se persiste ni se copia, RG-3), abrir el
 * canal realtime y mostrar las notificaciones que el dominio puro decide
 * (S3). Se suscribe UNA vez por guardia: si el servicio se reanuda con la
 * guardia ya en marcha, la segunda invocación devuelve la MISMA promesa
 * viva en vez de duplicar oyentes.
 *
 * No conoce pantallas ni navegación: si el árbol de React no existe, igual
 * el familiar se entera de la emergencia.
 */

export interface DependenciasDeLaTarea {
  realtime: PuertoRealtime;
  almacen: Almacen;
  notificador: NotificadorGuardia;
  /**
   * La lectura de la sesión de la bóveda del cuidador. Se llama UNA vez al
   * arrancar la tarea: sin token el handshake del canal sale rechazado, y
   * el transporte reintenta solo con la sesión que el callback lea en ese
   * instante.
   */
  asegurarSesion(): Promise<unknown>;
}

/** Las bajas de las suscripciones vivas del singleton. */
let bajas: (() => void)[] = [];
/** La promesa viva del servicio: existe mientras la guardia está en marcha. */
let promesaViva: Promise<void> | null = null;
let terminador: (() => void) | null = null;

/**
 * Registra la tarea en el notificador (que la pasa a
 * `registerForegroundService`). Va a nivel de módulo en
 * `mobile/index.familiar.js` (S6).
 */
export function registrarTareaDeGuardia(dependencias: DependenciasDeLaTarea): void {
  dependencias.notificador.registrarTarea(() => {
    // La guardia apagada no sostiene ningún servicio: la tarea resuelve y
    // Android detiene el foreground service.
    if (!guardiaPersistida(dependencias.almacen)) {
      return Promise.resolve();
    }
    if (promesaViva === null) {
      promesaViva = new Promise<void>(resuelta => {
        terminador = resuelta;
      });
      suscribir(dependencias);
    }
    return promesaViva;
  });
}

/** Apaga la tarea: deja las suscripciones dadas de baja y resuelve la promesa. */
export async function detenerTareaDeGuardia(): Promise<void> {
  const bajasVivas = bajas;
  bajas = [];
  for (const baja of bajasVivas) {
    baja();
  }
  const terminar = terminador;
  terminador = null;
  const enMarcha = promesaViva;
  promesaViva = null;
  if (terminar !== null) {
    terminar();
  }
  await (enMarcha ?? Promise.resolve());
}

function suscribir(dependencias: DependenciasDeLaTarea): void {
  // La sesión sale de la bóveda EN ESTE INSTANTE y no se guarda: el canal
  // ya la repite en cada intento de handshake (S9). Un fallo de la bóveda
  // no revienta la tarea — el transporte reintenta con lo que el callback
  // lea la próxima vez.
  void dependencias.asegurarSesion().catch(() => undefined);

  const alSos = (aviso: AvisoSos): void => {
    const decision = notificacionDeGuardia(aviso);
    if (decision !== null) {
      void dependencias.notificador.notificarAlerta(decision).catch(() => undefined);
    }
  };
  const alDispositivo = (aviso: AvisoDispositivo): void => {
    const decision = notificacionDeGuardia(aviso);
    if (decision !== null) {
      void dependencias.notificador.notificarAlerta(decision).catch(() => undefined);
    }
  };

  bajas = [
    dependencias.realtime.suscribirAlSos(alSos),
    dependencias.realtime.suscribirAlDispositivo(alDispositivo),
  ];
}
