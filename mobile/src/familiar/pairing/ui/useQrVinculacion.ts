import { useCallback, useEffect, useRef, useState } from 'react';
import { ErrorDelContrato, ErrorSinConexion } from '../../../compartido/http/errores';
import type { EmisionDeQr } from '../datos/puertoPairing';
import { vigenciaDelQr } from '../dominio/vigencia';

/**
 * Gancho de la pantalla del QR del cuidador (P7, tramo C). La emisión al
 * montar y el «Regenerar» son el MISMO POST del contrato (RF-7.3): el
 * resultado REEMPLAZA imagen y vigencia y la anterior deja de existir en el
 * estado — no se conserva en memoria ni se persiste (S3, S7). Un 401 avisa
 * al navegador, que cierra la sesión y vuelve al login (S10).
 */

/** Los datos del perfil que la vigencia y los avisos necesitan. */
export interface PerfilDeEmision {
  id: string;
  fullName: string;
  timezone: string;
}

/** S1/S2: la imagen es la del payload tal cual; la vigencia, la del servidor formateada. */
export interface QrEnPantalla {
  url: string;
  vigencia: string;
}

/**
 * Los cuatro estados de RG-4 para esta pantalla: cargando, éxito con la
 * imagen, error con UNA sola salida, y el estado del 409 donde la emisión
 * queda apagada (S4). El `anterior` del error sólo existe tras un 503
 * (RF-7.5): el codificador falló antes de invalidar nada, así que el QR
 * anterior sigue valiendo y se sigue viendo.
 */
export type EstadoQr =
  | { tipo: 'cargando' }
  | { tipo: 'exito'; qr: QrEnPantalla }
  | { tipo: 'vinculado'; mensaje: string }
  | { tipo: 'error'; mensaje: string; anterior?: QrEnPantalla }
  | { tipo: 'sesionVencida' };

export interface PuertosQrVinculacion {
  emitir(seniorId: string): Promise<EmisionDeQr>;
  /** S10: el navegador cierra la sesión del cuidador y vuelve al login. */
  alSesionVencida(): void | Promise<void>;
}

/**
 * S6: las frases de los cuatro errores son PROPIAS y salen del `code`, nunca
 * del `message` del servidor. El 503 es reintentable (el codificador falló
 * antes de tocar la base) y la frase lo dice; el 409 no es un error de esta
 * máquina: va al estado «vinculado».
 */
const FRASE_400 = 'No pudimos generar el código: el pedido quedó incompleto.';
const FRASE_404 = 'No encontramos este perfil del adulto mayor.';
const FRASE_503 =
  'El servidor no pudo dibujar la imagen del QR. Podés volver a intentarlo: el código anterior no se tocó.';
const FRASE_GENERICA = 'No pudimos generar el código. Probá de nuevo.';

function fraseDe(error: ErrorDelContrato): string {
  switch (error.codigo) {
    case 'SENIOR_ID_REQUIRED':
      return FRASE_400;
    case 'SENIOR_NOT_FOUND':
      return FRASE_404;
    case 'PAIRING_QR_UNAVAILABLE':
      return FRASE_503;
    default:
      return FRASE_GENERICA;
  }
}

function estadoDe(error: unknown, previa: QrEnPantalla | null, perfil: PerfilDeEmision): EstadoQr {
  if (error instanceof ErrorDelContrato) {
    // S4: el perfil ya figura vinculado — la emisión se apaga entera, sin
    // imagen vieja a medio camino, y la pantalla lo dice.
    if (error.codigo === 'SENIOR_ALREADY_LINKED') {
      // S4: sin imagen vieja a medio camino — tampoco queda en la memoria del
      // gancho.
      return { tipo: 'vinculado', mensaje: `El teléfono de ${perfil.fullName} ya está vinculado.` };
    }
    // RF-7.5: tras un 503 el QR anterior sigue vivo y visible. Cualquier otro
    // error deja la pantalla sin imagen, para que nadie escanee una imagen
    // que ya no responde.
    const anterior =
      error.codigo === 'PAIRING_QR_UNAVAILABLE' && previa !== null ? previa : undefined;
    // exactOptionalPropertyTypes: la clave sólo existe cuando hay imagen.
    return anterior === undefined
      ? { tipo: 'error', mensaje: fraseDe(error) }
      : { tipo: 'error', mensaje: fraseDe(error), anterior };
  }
  return {
    tipo: 'error',
    mensaje: error instanceof ErrorSinConexion ? error.message : 'sin conexión',
  };
}

/**
 * El gancho devuelve el estado y `pedir`, que es la única salida de los
 * cuatro estados: la emisión del arranque, el «Regenerar» del éxito y el
 * «Volver a intentar» del error son esta misma acción.
 */
export function useQrVinculacion(
  perfil: PerfilDeEmision,
  puertos: PuertosQrVinculacion,
): {
  estado: EstadoQr;
  pedir(): Promise<void>;
} {
  const [estado, setEstado] = useState<EstadoQr>({ tipo: 'cargando' });
  const vivo = useRef(true);
  const enVuelo = useRef(false);
  /** La última emisión lograda: la fuente del `anterior` del 503 (RF-7.5). */
  const qrVigente = useRef<QrEnPantalla | null>(null);

  useEffect(() => {
    return () => {
      vivo.current = false;
    };
  }, []);

  const pedir = useCallback(async (): Promise<void> => {
    // RG-4: un solo vuelo a la vez — no se generan dos QR por picar dos veces.
    if (enVuelo.current) {
      return;
    }
    enVuelo.current = true;
    setEstado({ tipo: 'cargando' });
    try {
      const emision = await puertos.emitir(perfil.id);
      // S2: la vigencia mostrada es la del servidor en la zona del perfil;
      // aquí no entra ningún reloj del teléfono.
      if (vivo.current) {
        setEstado({
          tipo: 'exito',
          qr: {
            url: emision.qrCodeDataUrl,
            vigencia: vigenciaDelQr(emision.expiresAt, perfil.timezone),
          },
        });
        // S3: la única copia viva es la NUEVA; la vieja se pisa acá mismo.
        qrVigente.current = { url: emision.qrCodeDataUrl, vigencia: vigenciaDelQr(emision.expiresAt, perfil.timezone) };
      }
    } catch (error) {
      if (!vivo.current) {
        return;
      }
      if (error instanceof ErrorDelContrato && error.estado === 401) {
        // S10: una imagen que no se puede emitir no se muestra como vacía;
        // el navegador cierra la sesión y va al login.
        qrVigente.current = null;
        setEstado({ tipo: 'sesionVencida' });
        puertos.alSesionVencida();
      } else {
        const siguiente = estadoDe(error, qrVigente.current, perfil);
        if (siguiente.tipo === 'vinculado' || siguiente.tipo === 'error') {
          // S4: el 409 apaga la emisión entera — tampoco queda en memoria.
          if (siguiente.tipo === 'vinculado') {
            qrVigente.current = null;
          }
        }
        setEstado(siguiente);
      }
    } finally {
      enVuelo.current = false;
    }
    // El perfil es un registro del panel: sus datos no cambian mientras la
    // pantalla vive, y los puertos llegan memoizados desde el navegador.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [perfil.id, perfil.fullName, perfil.timezone, puertos]);

  useEffect(() => {
    pedir();
  }, [pedir]);

  return { estado, pedir };
}
