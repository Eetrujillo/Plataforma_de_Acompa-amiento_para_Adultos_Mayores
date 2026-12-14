import { useCallback, useEffect, useState } from 'react';
import { ErrorDelContrato, ErrorSinConexion } from '../../../compartido/http/errores';
import type { Nota } from '../../../compartido/bitacora/puertoBitacora';
import { esRevocacionDeVinculo } from '../../desvinculacion/guardia';
import type { PuertoBitacoraSenior } from '../datos/repositorioBitacora';

/**
 * Gancho de la bitácora del día en el binario ADULTO MAYOR (P20 · T3).
 * Presentacional la pantalla, el estado lo lleva este gancho: UNA lectura al
 * montar, el sobre del SERVIDOR tal cual — el día que él resolvió (RG-5) y
 * las notas en SU orden, sin reordenar (S4) — y los cuatro estados de RG-4.
 *
 * El adulto NO escribe (S7): no hay `enviarNota`, no hay compositor — el
 * `POST` de su sesión sería `403` y la UI no ofrece lo que el contrato
 * prohíbe. Nada se persiste (S10): las notas viven en memoria del gancho.
 */
export type EstadoBitacora =
  | { tipo: 'cargando' }
  | { tipo: 'exito'; dia: string; notas: Nota[] }
  | { tipo: 'error'; mensaje: string }
  | { tipo: 'sesionVencida' };

export interface DependenciasBitacora {
  repositorio: PuertoBitacoraSenior;
  /**
   * P16a (RF-16.1): un 401/sv (o `SENIOR_NOT_FOUND`) dice que el vínculo del
   * dispositivo murió en el servidor. El gancho NOTICIA al navegador — la
   * limpieza de la bóveda y el salto a P10 son DEL NAVEGADOR, igual que la
   * rutina y la ficha — y el estado deja de pintar la bitácora.
   */
  alRevocar?: ((error: ErrorDelContrato) => void) | undefined;
}

export interface Bitacora {
  estado: EstadoBitacora;
  /** RG-4: la ÚNICA salida del estado de error. */
  reintentar: () => void;
}

/** S6: la frase que se muestra viene del sobre del servidor; la genérica, de compartido. */
function fraseDeRechazo(error: unknown): string {
  if (error instanceof ErrorDelContrato || error instanceof ErrorSinConexion) {
    return error.message;
  }
  // Un error fuera de los dos tipos es «no es del contrato»: el mensaje
  // genérico de compartido/http/errores, nunca uno inventado (RG-2).
  return new ErrorSinConexion().message;
}

export function useBitacora({ repositorio, alRevocar }: DependenciasBitacora): Bitacora {
  const [estado, setEstado] = useState<EstadoBitacora>({ tipo: 'cargando' });
  const [intento, setIntento] = useState(0);

  const reintentar = useCallback(() => {
    setIntento(previo => previo + 1);
  }, []);

  useEffect(() => {
    let vigente = true;

    const cargar = async (): Promise<void> => {
      // RG-4: la lectura en vuelo vuelve a ser «cargando» — el reintento no
      // deja el error viejo en pantalla mientras la nueva lectura corre.
      setEstado({ tipo: 'cargando' });
      try {
        const sobre = await repositorio.leerElDia();
        if (!vigente) {
          return;
        }
        // El sobre sube tal cual: el día del servidor, las notas en SU orden.
        setEstado({ tipo: 'exito', dia: sobre.date, notas: sobre.notes });
      } catch (error) {
        if (!vigente) {
          return;
        }
        // P16a: si el sobre dice vínculo muerto, el navegador se entera ANTES
        // de que RG-4 pinte su salida — la transición a P10 se arma una vez,
        // y esta pantalla no queda pintando una bitácora que ya no es suya.
        if (esRevocacionDeVinculo(error)) {
          alRevocar?.(error);
          setEstado({ tipo: 'sesionVencida' });
          return;
        }
        setEstado({ tipo: 'error', mensaje: fraseDeRechazo(error) });
      }
    };

    cargar();

    return () => {
      vigente = false;
    };
  }, [repositorio, intento, alRevocar]);

  return { estado, reintentar };
}
