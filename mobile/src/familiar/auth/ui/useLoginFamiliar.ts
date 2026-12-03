import { useCallback, useEffect, useRef, useState } from 'react';
import { ErrorDelContrato, ErrorSinConexion } from '../../../compartido/http/errores';
import type { SesionRecibida } from '../datos/puertoAutenticacion';
import { normalizarCorreo } from '../dominio/normalizar';
import { useCuentaRegresiva, type Programador, type Reloj } from './useCuentaRegresiva';

/**
 * Gancho del login (P1). El sobre del contrato es la única verdad: el 401 es
 * UNA frase genérica sin pista de campo (S10); los dos 429 son mensajes
 * distintos y cada uno cuenta su propia ventana con el reloj inyectado
 * (S11); la 403_EMAIL_NOT_VERIFIED ofrece ir a la pantalla de verificación
 * sin iniciar sesión (S12). Reloj inyectado: ninguna rueda de reintentos.
 *
 * C3: el estado `exito` sólo llega DESPUÉS de que la sesión quedó
 * persistida en la bóveda del cuidador; mientras se guarda hay texto
 * (`guardando`), no la pantalla en blanco de un `exito` que no dibuja. Y
 * un fallo de la bóveda NO es «sin conexión»: tiene su propia frase.
 * C4: mientras el bloqueo corre, `enviar` no dispara ningún pedido.
 */
export type EstadoLogin =
  | { tipo: 'escribiendo' }
  | { tipo: 'enviando' }
  | { tipo: 'guardando' }
  | { tipo: 'exito' }
  | {
      tipo: 'error';
      mensaje: string;
      salida: 'corregir' | 'verificar';
      bloqueado: boolean;
      /** S12: sólo con salida `verificar`; el correo que sirve para el reenvío. */
      correoParaVerificar?: string;
    };

/** RF-1.4: si el sobre no trae ventana, el bloqueo de cuenta es de 15:00. */
const BLOQUEO_DE_CUENTA = 900;

/** C3: el fallo de la bóveda no es «sin conexión»; dice qué falló de verdad. */
export const MENSAJE_FALLO_GUARDANDO =
  'No pudimos guardar tu sesión en este dispositivo. Intentá de nuevo.';

export interface OpcionesUseLoginFamiliar {
  iniciarSesion(correo: string, clave: string): Promise<SesionRecibida>;
  /** El navegador guarda la sesión y va al panel (S1: bóveda del cuidador). */
  alIniciarSesion(sesion: SesionRecibida): void | Promise<void>;
  reloj: Reloj;
  programador: Programador;
}

function estadoDeFallo(
  error: unknown,
  correo: string,
  ponerSegundos: (segundos: number) => void,
  ponerEstado: (estado: EstadoLogin) => void,
  tomarBloqueo: () => void,
): void {
  if (error instanceof ErrorDelContrato) {
    const sobre = error;
    const esBloqueo =
      sobre.estado === 429 &&
      (sobre.codigo === 'ACCOUNT_LOCKED' || sobre.codigo === 'TOO_MANY_REQUESTS');
    const ventana =
      esBloqueo && sobre.codigo === 'ACCOUNT_LOCKED'
        ? (sobre.reintentarEnSegundos ?? BLOQUEO_DE_CUENTA)
        : esBloqueo
          ? sobre.reintentarEnSegundos
          : undefined;
    if (typeof ventana === 'number' && ventana > 0) {
      // C4: mientras la ventana corre, ningún pedido sale ni reentra.
      tomarBloqueo();
      ponerSegundos(ventana);
      ponerEstado({
        tipo: 'error',
        mensaje: sobre.message,
        salida: 'corregir',
        bloqueado: true,
      });
      return;
    }
    if (sobre.estado === 401) {
      // S10: el mismo texto para correo inexistente y clave errada; ninguna
      // pista de campo (D2 del contrato del módulo auth).
      ponerEstado({ tipo: 'error', mensaje: sobre.message, salida: 'corregir', bloqueado: false });
      return;
    }
    if (sobre.estado === 403 && sobre.codigo === 'EMAIL_NOT_VERIFIED') {
      // S12: clave correcta, correo sin confirmar. Sin sesión y sin limpiar
      // la racha; una sola salida: la pantalla de verificación.
      ponerEstado({
        tipo: 'error',
        mensaje: sobre.message,
        salida: 'verificar',
        bloqueado: false,
        correoParaVerificar: normalizarCorreo(correo),
      });
      return;
    }
    // RG-2/RF-1.6: un 400 de formato muestra EL MENSAJE del sobre, sin pista
    // de campo, sin bloqueo y sin salida extra (G9).
    ponerEstado({ tipo: 'error', mensaje: sobre.message, salida: 'corregir', bloqueado: false });
    return;
  }
  // Sin sobre del contrato (sin conexión, timeout): frase del transporte.
  const mensaje = error instanceof ErrorSinConexion ? error.message : 'sin conexión';
  ponerEstado({ tipo: 'error', mensaje, salida: 'corregir', bloqueado: false });
}

export function useLoginFamiliar(opciones: OpcionesUseLoginFamiliar): {
  estado: EstadoLogin;
  restante: number | null;
  enviar(correo: string, clave: string): void;
  /** Deja el login en casa al perder su pantalla (el navegador lo llama). */
  reiniciar(): void;
} {
  const [estado, setEstado] = useState<EstadoLogin>({ tipo: 'escribiendo' });
  const [segundos, setSegundos] = useState<number | null>(null);
  const enVuelo = useRef(false);
  /** C4: espejo del bloqueo, legible desde el envío sin entrar en el render. */
  const bloqueoVigente = useRef(false);
  const restante = useCuentaRegresiva(segundos, opciones.reloj, opciones.programador);

  /**
   * La ventana venció: el formulario vuelve a estar disponible (RF-1.4).
   * C5: el updater de `setEstado` queda puro — el `setSegundos(null)` vive
   * en el cuerpo del efecto, no adentro del updater.
   */
  useEffect(() => {
    if (restante !== null) {
      return;
    }
    bloqueoVigente.current = false;
    setSegundos(null);
    setEstado(previo => {
      if (previo.tipo === 'error' && previo.bloqueado) {
        return { tipo: 'escribiendo' };
      }
      return previo;
    });
  }, [restante]);

  const tomarBloqueo = useCallback((): void => {
    bloqueoVigente.current = true;
  }, []);

  const enviar = useCallback(
    (correo: string, clave: string): void => {
      // RFN-1.3: nunca doble envío. C4: con bloqueo vigente, `enviar`
      // no hace nada — ningún POST /login durante los 15 minutos.
      if (enVuelo.current || bloqueoVigente.current) {
        return;
      }
      enVuelo.current = true;
      setEstado({ tipo: 'enviando' });
      const pedidoDelLogin = async (): Promise<void> => {
        let respuesta: SesionRecibida;
        try {
          respuesta = await opciones.iniciarSesion(normalizarCorreo(correo), clave);
        } catch (error) {
          enVuelo.current = false;
          estadoDeFallo(error, correo, setSegundos, setEstado, tomarBloqueo);
          return;
        }
        // C3: mientras se persiste, hay texto — no un `exito` que dibuja null.
        setEstado({ tipo: 'guardando' });
        try {
          await opciones.alIniciarSesion(respuesta);
        } catch {
          enVuelo.current = false;
          setEstado({
            tipo: 'error',
            mensaje: MENSAJE_FALLO_GUARDANDO,
            salida: 'corregir',
            bloqueado: false,
          });
          return;
        }
        enVuelo.current = false;
        setEstado({ tipo: 'exito' });
      };
      // El rechazo no sube: cada camino con fallo se captura adentro.
      pedidoDelLogin().catch(() => undefined);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [opciones],
  );

  /** El navegador lo llama al abandonar el login: estado en casa. */
  const reiniciar = useCallback((): void => {
    enVuelo.current = false;
    bloqueoVigente.current = false;
    setEstado({ tipo: 'escribiendo' });
    setSegundos(null);
  }, []);

  return { estado, restante, enviar, reiniciar };
}
