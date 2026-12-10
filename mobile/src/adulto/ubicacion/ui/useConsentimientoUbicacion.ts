import { useCallback, useEffect, useRef, useState } from 'react';
import { ErrorDelContrato, ErrorSinConexion } from '../../../compartido/http/errores';
import { esRevocacionDeVinculo } from '../../desvinculacion/guardia';
import type { ConsentimientoUbicacion } from '../dominio/consentimiento';
import type { PuertoUbicacion } from '../datos/repositorioUbicacion';

/**
 * Gancho del consentimiento de ubicación en el binario ADULTO MAYOR
 * (P23 · T1). El contrato NO tiene lectura del consentimiento — sólo el
 * `POST` y el `DELETE` responden el sobre — así que el par
 * `{ grantedAt, revokedAt }` llega con el primer acto: la pantalla no finge
 * un estado que no pudo leer (S1).
 */
export type EstadoConsentimiento =
  | { tipo: 'inicial' }
  | { tipo: 'cambiando' }
  | { tipo: 'exito'; consentimiento: ConsentimientoUbicacion }
  | { tipo: 'error'; mensaje: string }
  | { tipo: 'sesionVencida' };

export interface DependenciasConsentimiento {
  puerto: PuertoUbicacion;
  seniorId: string;
  /**
   * P16a: un `401`/`SENIOR_NOT_FOUND` dice vínculo muerto — la limpieza y el
   * salto a P10 son del NAVEGADOR, igual que en la bitácora y la ficha.
   */
  alRevocar?: ((error: ErrorDelContrato) => void) | undefined;
}

export interface ConsentimientoEnMarcha {
  estado: EstadoConsentimiento;
  /** S1: el `POST` sin cuerpo — el instante lo pone el servidor. */
  otorgar: () => void;
  /** S3: el `DELETE` — el sobre devuelve el par con `revokedAt` fijado. */
  revocar: () => void;
}

/** S6: la frase que se muestra viene del sobre del servidor; la genérica, de compartido. */
function fraseDeRechazo(error: unknown): string {
  if (error instanceof ErrorDelContrato || error instanceof ErrorSinConexion) {
    return error.message;
  }
  return new ErrorSinConexion().message;
}

export function useConsentimientoUbicacion({
  puerto,
  seniorId,
  alRevocar,
}: DependenciasConsentimiento): ConsentimientoEnMarcha {
  const [estado, setEstado] = useState<EstadoConsentimiento>({ tipo: 'inicial' });
  const vivoRef = useRef(true);

  useEffect(() => {
    vivoRef.current = true;
    return () => {
      vivoRef.current = false;
    };
  }, []);

  const ejecutar = useCallback(
    (acto: 'otorgar' | 'revocar'): void => {
      setEstado({ tipo: 'cambiando' });
      const pedido =
        acto === 'otorgar'
          ? puerto.otorgarConsentimiento(seniorId)
          : puerto.revocarConsentimiento(seniorId);
      pedido
        .then(consentimiento => {
          if (!vivoRef.current) {
            return;
          }
          setEstado({ tipo: 'exito', consentimiento });
        })
        .catch((error: unknown) => {
          if (!vivoRef.current) {
            return;
          }
          if (esRevocacionDeVinculo(error)) {
            alRevocar?.(error);
            setEstado({ tipo: 'sesionVencida' });
            return;
          }
          setEstado({ tipo: 'error', mensaje: fraseDeRechazo(error) });
        });
    },
    [puerto, seniorId, alRevocar],
  );

  const otorgar = useCallback(() => {
    ejecutar('otorgar');
  }, [ejecutar]);

  const revocar = useCallback(() => {
    ejecutar('revocar');
  }, [ejecutar]);

  return { estado, otorgar, revocar };
}
