import { useMemo } from 'react';
import type { ReactElement } from 'react';
import type { PerfilSenior } from '../perfiles/datos/puertoPerfiles';
import type { PuertoPairing } from '../pairing/datos/puertoPairing';
import { useQrVinculacion } from '../pairing/ui/useQrVinculacion';
import { PantallaQrVinculacion } from '../pairing/ui/PantallaQrVinculacion';

/**
 * Flujo del QR en el navegador del familiar (tramo C, T3): el panel entra
 * por un perfil PENDING, la pantalla emite al montar y «Volver» regresa al
 * panel. Un 401 en cualquier parte avisa al navegador raíz (S10): cierra la
 * sesión del cuidador y vuelve al login. El 409 responde entero dentro del
 * flujo: la emisión queda apagada y el único camino es volver (S4).
 */
export interface PropsFlujoQrVinculacion {
  perfil: PerfilSenior;
  pairing: PuertoPairing;
  /** S10: limpia la bóveda del cuidador y vuelve al login. */
  alSesionVencida(): void | Promise<void>;
  /** T3: la entrada y la salida de la pantalla son del navegador. */
  alRegresar(): void;
}

export function FlujoQrVinculacion({
  perfil,
  pairing,
  alSesionVencida,
  alRegresar,
}: PropsFlujoQrVinculacion): ReactElement | null {
  // Memoizado para que la emisión del arranque no se repita en cada render.
  const puertos = useMemo(
    () => ({ emitir: pairing.emitir, alSesionVencida }),
    [pairing, alSesionVencida],
  );
  const { estado, pedir } = useQrVinculacion(
    { id: perfil.id, fullName: perfil.fullName, timezone: perfil.timezone },
    puertos,
  );

  if (estado.tipo === 'sesionVencida') {
    // S10: nada de un QR vacío que mienta; el navegador raíz va al login.
    return null;
  }

  return (
    <PantallaQrVinculacion
      estado={estado}
      nombre={perfil.fullName}
      alReintentar={pedir}
      alRegresar={alRegresar}
    />
  );
}
