import { useCallback, useEffect, useRef, useState } from 'react';
import { ErrorDelContrato } from '../../../compartido/http/errores';
import { normalizarCorreo } from '../dominio/normalizar';
import { useCuentaRegresiva, type Programador, type Reloj } from './useCuentaRegresiva';

/**
 * Gancho de la pantalla pendiente de verificación (P3). S7: el registro deja
 * el estado pendiente; un canje válido va a «confirmado», que ofrece ir al
 * login sin iniciar sesión. S8: el 429 del reenvío muestra el texto del
 * contrato, deshabilita el botón y corre SU cuenta regresiva, impulsada por
 * el reloj inyectado — nunca reintentando por detrás. Un enlace vencido o ya
 * usado muestran el MISMO mensaje. Y S9, el límite declarado del tramo: el
 * canje sólo vive como máquina del gancho; el deep link no está definido
 * (🔴 bloqueado por R4) y ninguna pantalla entrega hoy un token a
 * `canjearEnlace`. El criterio de P3/T2 queda abierto hasta que exista.
 */
export type EstadoPendiente =
  | { tipo: 'pendiente'; enviado: boolean }
  | { tipo: 'reenviando' }
  | { tipo: 'confirmado' }
  | { tipo: 'error'; mensaje: string; bloqueado: boolean };

export interface OpcionesUsePendienteVerificacion {
  correo: string;
  /** RF-3.1: true cuando el registro avisó que el enlace salió del servidor. */
  enviado?: boolean;
  reenviar(correo: string): Promise<void>;
  verificar(token: string): Promise<{ user: unknown }>;
  reloj: Reloj;
  programador: Programador;
  /** S7: la oferta del estado confirmado va al login, no entra sola. */
  alEntrar(): void;
}

export function usePendienteVerificacion(opciones: OpcionesUsePendienteVerificacion): {
  estado: EstadoPendiente;
  restante: number | null;
  pedirOtroEnlace(): void;
  /** S9: punto de entrada para el deep link cuando R4 lo apruebe. Fuera de la UI. */
  canjearEnlace(token: string): void;
  entrar(): void;
  /** Deja la pantalla en casa al perder su vista (el navegador lo llama). */
  reiniciar(): void;
} {
  const [estado, setEstado] = useState<EstadoPendiente>(() => ({
    tipo: 'pendiente',
    enviado: opciones.enviado ?? true,
  }));
  const [segundos, setSegundos] = useState<number | null>(null);
  const enVuelo = useRef(false);
  const restante = useCuentaRegresiva(segundos, opciones.reloj, opciones.programador);

  /** Correo nuevo (otro registro, otro 403): el estado arranca limpio. */
  useEffect(() => {
    setEstado({ tipo: 'pendiente', enviado: opciones.enviado ?? true });
    setSegundos(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opciones.correo]);

  /**
   * La ventana de reenvío terminó: el botón vuelve a estar disponible.
   * C5: el updater de `setEstado` queda puro — el `setSegundos(null)` vive
   * en el cuerpo del efecto. C6: al vencer la ventana el estado VUELVE a
   * lo que el registro dijo: si `verificationSent` fue false, no mentir
   * con un «enviado» que nunca ocurrió.
   */
  useEffect(() => {
    if (restante !== null) {
      return;
    }
    setSegundos(null);
    setEstado(previo => {
      if (previo.tipo === 'error' && previo.bloqueado) {
        return { tipo: 'pendiente', enviado: opciones.enviado ?? true };
      }
      return previo;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restante]);

  const pedirOtroEnlace = useCallback((): void => {
    if (enVuelo.current) {
      return;
    }
    enVuelo.current = true;
    setEstado({ tipo: 'reenviando' });
    opciones
      .reenviar(normalizarCorreo(opciones.correo))
      .then(() => {
        enVuelo.current = false;
        setEstado({ tipo: 'pendiente', enviado: true });
      })
      .catch(error => {
        enVuelo.current = false;
        // S8: el 429 trae SU ventana; sin sobre no se inventa una.
        if (
          error instanceof ErrorDelContrato &&
          error.estado === 429 &&
          typeof error.reintentarEnSegundos === 'number' &&
          error.reintentarEnSegundos > 0
        ) {
          setSegundos(error.reintentarEnSegundos);
          setEstado({ tipo: 'error', mensaje: error.message, bloqueado: true });
          return;
        }
        setEstado(estadoPor(error, false));
      });
  }, [opciones]);

  const canjearEnlace = useCallback(
    (token: string): void => {
      if (enVuelo.current) {
        return;
      }
      enVuelo.current = true;
      opciones
        .verificar(token)
        .then(() => {
          enVuelo.current = false;
          // S7: el 200 llega SIN JWT; nadie inicia sesión acá.
          setEstado({ tipo: 'confirmado' });
        })
        .catch(error => {
          enVuelo.current = false;
          // S8: `400 INVALID_TOKEN` es UNA frase, sin distinguir el porqué.
          setEstado(estadoPor(error, false));
        });
    },
    [opciones],
  );

  /** El navegador lo llama al abandonar la pantalla: estado en casa. */
  const reiniciar = useCallback((): void => {
    enVuelo.current = false;
    setEstado({ tipo: 'pendiente', enviado: opciones.enviado ?? true });
    setSegundos(null);
  }, [opciones.enviado]);

  return { estado, restante, pedirOtroEnlace, canjearEnlace, entrar: opciones.alEntrar, reiniciar };
}

function estadoPor(error: unknown, bloqueado: boolean): EstadoPendiente {
  if (error instanceof ErrorDelContrato) {
    return { tipo: 'error', mensaje: error.message, bloqueado };
  }
  const mensaje = error instanceof Error ? error.message : 'sin conexión';
  return { tipo: 'error', mensaje, bloqueado };
}
