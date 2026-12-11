import { useCallback, useEffect, useRef, useState } from 'react';
import { ErrorDelContrato, ErrorSinConexion } from '../../../compartido/http/errores';
import type { Programador, Reloj } from './useCuentaRegresiva';
import { useCuentaRegresiva } from './useCuentaRegresiva';

/**
 * Gancho de la pantalla "olvidé mi contraseña" (P4a). S1/S4: el 202 es el
 * MISMO para todos — el estado de éxito no dice si la cuenta existe, y el
 * 500 del correo del servidor también cae acá como el mismo estado del
 * transporte. S7: los fallos del sobre suben tal cual (RG-2), y el 429
 * corre SU ventana con el reloj inyectado — nunca reintentando por detrás.
 */
export type EstadoOlvido =
  | { tipo: 'escribiendo' }
  | { tipo: 'enviando' }
  | { tipo: 'enviado' }
  | { tipo: 'error'; mensaje: string; bloqueado: boolean };

export interface OpcionesUseOlvidoClave {
  pedirEnlaceClave(correo: string): Promise<void>;
  reloj: Reloj;
  programador: Programador;
}

function estadoDeFallo(error: unknown): EstadoOlvido {
  if (error instanceof ErrorDelContrato) {
    return { tipo: 'error', mensaje: error.message, bloqueado: false };
  }
  // Sin sobre del contrato (sin conexión, timeout): frase del transporte.
  const mensaje = error instanceof ErrorSinConexion ? error.message : 'sin conexión';
  return { tipo: 'error', mensaje, bloqueado: false };
}

export function useOlvidoClave(opciones: OpcionesUseOlvidoClave): {
  estado: EstadoOlvido;
  restante: number | null;
  enviar(correo: string): void;
  /** Deja el estado en casa al perder su vista (el navegador lo llama). */
  reiniciar(): void;
} {
  const [estado, setEstado] = useState<EstadoOlvido>({ tipo: 'escribiendo' });
  const [segundos, setSegundos] = useState<number | null>(null);
  const enVuelo = useRef(false);
  /** C4: espejo del bloqueo, legible desde el envío sin entrar en el render. */
  const bloqueoVigente = useRef(false);
  const restante = useCuentaRegresiva(segundos, opciones.reloj, opciones.programador);

  /** La ventana venció: el formulario vuelve a estar disponible. */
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

  const enviar = useCallback(
    (correo: string): void => {
      if (enVuelo.current || bloqueoVigente.current) {
        return;
      }
      enVuelo.current = true;
      setEstado({ tipo: 'enviando' });
      opciones
        .pedirEnlaceClave(correo)
        .then(() => {
          enVuelo.current = false;
          // S4: el 202 no distingue. El correo viajó normalizado.
          setEstado({ tipo: 'enviado' });
        })
        .catch(error => {
          enVuelo.current = false;
          // S7: el 429 trae SU ventana; sin sobre no se inventa una.
          if (
            error instanceof ErrorDelContrato &&
            error.estado === 429 &&
            typeof error.reintentarEnSegundos === 'number' &&
            error.reintentarEnSegundos > 0
          ) {
            bloqueoVigente.current = true;
            setSegundos(error.reintentarEnSegundos);
            setEstado({ tipo: 'error', mensaje: error.message, bloqueado: true });
            return;
          }
          setEstado(estadoDeFallo(error));
        });
    },
    [opciones],
  );

  const reiniciar = useCallback((): void => {
    enVuelo.current = false;
    bloqueoVigente.current = false;
    setEstado({ tipo: 'escribiendo' });
    setSegundos(null);
  }, []);

  return { estado, restante, enviar, reiniciar };
}
