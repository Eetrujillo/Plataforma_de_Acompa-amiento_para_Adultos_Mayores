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
 */
export type EstadoLogin =
  | { tipo: 'escribiendo' }
  | { tipo: 'enviando' }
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

export interface OpcionesUseLoginFamiliar {
  iniciarSesion(correo: string, clave: string): Promise<SesionRecibida>;
  /** El navegador guarda la sesión y va al panel (S1: bóveda del cuidador). */
  alIniciarSesion(sesion: SesionRecibida): void | Promise<void>;
  reloj: Reloj;
  programador: Programador;
}

export function useLoginFamiliar(opciones: OpcionesUseLoginFamiliar): {
  estado: EstadoLogin;
  restante: number | null;
  enviar(correo: string, clave: string): void;
  /** Deja el login en casa al perder su pantalla (el navegador lo llama). */
  reiniciar(): void;
  /** S12: salida de la 403; el navegador lleva la pantalla de verificación. */
  irAVerificarCorreo(correo: string): void;
} {
  const [estado, setEstado] = useState<EstadoLogin>({ tipo: 'escribiendo' });
  const [segundos, setSegundos] = useState<number | null>(null);
  const enVuelo = useRef(false);
  const restante = useCuentaRegresiva(segundos, opciones.reloj, opciones.programador);

  /** La ventana venció: el formulario vuelve a estar disponible (RF-1.4). */
  useEffect(() => {
    if (restante !== null) {
      return;
    }
    setEstado(previo => {
      if (previo.tipo === 'error' && previo.bloqueado) {
        setSegundos(null);
        return { tipo: 'escribiendo' };
      }
      return previo;
    });
  }, [restante]);

  const enviar = useCallback(
    (correo: string, clave: string): void => {
      // RFN-1.3: nunca doble envío; el segundo toque queda fuera.
      if (enVuelo.current) {
        return;
      }
      enVuelo.current = true;
      setEstado({ tipo: 'enviando' });
      opciones
        .iniciarSesion(normalizarCorreo(correo), clave)
        .then(respuesta => {
          enVuelo.current = false;
          setEstado({ tipo: 'exito' });
          setSegundos(null);
          return opciones.alIniciarSesion(respuesta);
        })
        .catch(error => {
          enVuelo.current = false;
          // S11: el 429 trae SU ventana; sin sobre, la de cuenta es 15:00 (RF-1.4)
          // y el de red no se inventa.
          const esBloqueo =
            error instanceof ErrorDelContrato &&
            error.estado === 429 &&
            (error.codigo === 'ACCOUNT_LOCKED' || error.codigo === 'TOO_MANY_REQUESTS');
          const sobreBloqueo =
            esBloqueo ? (error as ErrorDelContrato).reintentarEnSegundos : undefined;
          const ventana =
            esBloqueo && (error as ErrorDelContrato).codigo === 'ACCOUNT_LOCKED'
              ? (sobreBloqueo ?? BLOQUEO_DE_CUENTA)
              : sobreBloqueo;
          if (typeof ventana === 'number' && ventana > 0) {
            setSegundos(ventana);
            setEstado({
              tipo: 'error',
              mensaje: (error as ErrorDelContrato).message,
              salida: 'corregir',
              bloqueado: true,
            });
            return;
          }
          setEstado(estadoPor(error, correo));
        });
    },
    [opciones],
  );

  const irAVerificarCorreo = useCallback(
    (_correo: string): void => {
      // Salida de la 403 (S12): el navegador decide a dónde, con el correo
      // que ya escribió la persona.
      setEstado({ tipo: 'escribiendo' });
      setSegundos(null);
    },
    [],
  );

  /** El navegador lo llama al abandonar el login: estado en casa. */
  const reiniciar = useCallback((): void => {
    enVuelo.current = false;
    setEstado({ tipo: 'escribiendo' });
    setSegundos(null);
  }, []);

  return { estado, restante, enviar, reiniciar, irAVerificarCorreo };
}

// El navegador lee el correo para verificar del estado de error mismo:
// `irAVerificarCorreo(correo)` limpia el estado del login antes de navegar.

function estadoPor(error: unknown, correo: string): EstadoLogin {
  if (error instanceof ErrorDelContrato) {
    if (error.estado === 401) {
      // S10: el mismo texto para correo inexistente y clave errada; ninguna
      // pista de campo (D2 del contrato del módulo auth).
      return { tipo: 'error', mensaje: error.message, salida: 'corregir', bloqueado: false };
    }
    if (error.estado === 403 && error.codigo === 'EMAIL_NOT_VERIFIED') {
      // S12: clave correcta, correo sin confirmar. Sin sesión y sin limpiar
      // la racha; una sola salida: la pantalla de verificación.
      return {
        tipo: 'error',
        mensaje: error.message,
        salida: 'verificar',
        bloqueado: false,
        correoParaVerificar: normalizarCorreo(correo),
      };
    }
    return { tipo: 'error', mensaje: error.message, salida: 'corregir', bloqueado: false };
  }
  // Sin sobre del contrato (sin conexión, timeout): frase del transporte.
  const mensaje = error instanceof ErrorSinConexion ? error.message : 'sin conexión';
  return { tipo: 'error', mensaje, salida: 'corregir', bloqueado: false };
}
