import { useCallback, useRef, useState } from 'react';
import { ErrorDelContrato, ErrorSinConexion } from '../../../compartido/http/errores';
import { esClaveValida } from '../dominio/normalizar';
import { MENSAJE_CLAVE_LOCAL } from './useRegistroFamiliar';

/**
 * Gancho de la pantalla «nueva contraseña» (P4b). RF-4.2 al pie: el
 * endpoint se llama UNA sola vez por entrada — el enlace es su credencial,
 * ya quemada o vencida — y un rechazo del contrato cierra la entrada: el
 * mismo token volvería a fallar con el mismo 400 (S6). Un fallo de
 * transporte es la excepción: el enlace puede seguir sirviendo, así que
 * la entrada queda abierta para reintentar. La regla de la clave se ayuda
 * en casa con la MISMA frase del registro: el cliente ayuda, el servidor
 * decide (S8).
 */
export type EstadoNuevaClave =
  | { tipo: 'escribiendo' }
  | { tipo: 'enviando' }
  | { tipo: 'exito' }
  | { tipo: 'error'; mensaje: string };

/** La única frase local disponible: exactamente la del registro (S8). */
export const MENSAJE_CLAVE_NUEVA = MENSAJE_CLAVE_LOCAL;

export interface OpcionesUseNuevaClave {
  fijarNuevaClave(token: string, clave: string): Promise<void>;
  /** S2/S5: al éxito la entrada CIERRA — el navegador pone la salida. */
  alExito(): void;
  /** El token del enlace (S9: hoy inyectado; el deep link espera R4). */
  token: string;
}

export function useNuevaClave(opciones: OpcionesUseNuevaClave): {
  estado: EstadoNuevaClave;
  /** Una llamada al endpoint por entrada (RF-4.2). */
  enviar(clave: string): void;
  /** Deja la entrada en casa al perder su vista (el navegador lo llama). */
  reiniciar(): void;
} {
  const [estado, setEstado] = useState<EstadoNuevaClave>({ tipo: 'escribiendo' });
  const enVuelo = useRef(false);
  /** Una llamada que CONTESTÓ (éxito o contrato) cierra la entrada. */
  const entradaCerrada = useRef(false);
  /** S5: la salida del éxito se dispara una sola vez, no por render. */
  const exitoAnunciado = useRef(false);

  const reiniciar = useCallback((): void => {
    enVuelo.current = false;
    entradaCerrada.current = false;
    exitoAnunciado.current = false;
    setEstado({ tipo: 'escribiendo' });
  }, []);

  const enviar = useCallback(
    (clave: string): void => {
      if (enVuelo.current || entradaCerrada.current || estado.tipo === 'exito') {
        return;
      }
      // S8: la ayuda en casa con la regla del registro. La decisión final
      // sigue siendo del servidor.
      if (!esClaveValida(clave)) {
        setEstado({ tipo: 'error', mensaje: MENSAJE_CLAVE_LOCAL });
        return;
      }
      enVuelo.current = true;
      setEstado({ tipo: 'enviando' });
      opciones
        .fijarNuevaClave(opciones.token, clave)
        .then(() => {
          enVuelo.current = false;
          entradaCerrada.current = true;
          setEstado({ tipo: 'exito' });
          if (!exitoAnunciado.current) {
            exitoAnunciado.current = true;
            opciones.alExito();
          }
        })
        .catch(error => {
          enVuelo.current = false;
          if (error instanceof ErrorSinConexion) {
            // El enlace puede aún servir: la entrada sigue abierta.
            setEstado({ tipo: 'error', mensaje: error.message });
            return;
          }
          // S6: el sobre del contrato contestó (reusado, vencido o
          // desconocido: el MISMO 400). La entrada cierra.
          entradaCerrada.current = true;
          setEstado({
            tipo: 'error',
            mensaje:
              error instanceof ErrorDelContrato ? error.message : 'sin conexión',
          });
        });
    },
    [opciones, estado.tipo],
  );

  return { estado, enviar, reiniciar };
}
