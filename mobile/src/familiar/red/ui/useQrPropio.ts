import { useCallback, useEffect, useRef, useState } from 'react';
import type { CredencialQrRed, PuertoRedCuidadores, ResultadoRed } from '../datos/puertoRedCuidadores';
import { vigenciaDelQr } from '../../pairing/dominio/vigencia';

/**
 * Gancho del QR PERSONAL del familiar (T5/S3 del `odd/tasks/rol-cuidador.md`).
 * Es OTRA credencial: nunca reusa el QR del adulto mayor (L11). Emitir al
 * montar y «Regenerar el código» son el MISMO POST sin cuerpo (S3), con UNA
 * sola emisión en vuelo (RG-4); el resultado REEMPLAZA la credencial y la
 * anterior deja de existir — salvo en el 503 `NETWORK_QR_UNAVAILABLE`, que
 * no invalidó nada, así que el QR anterior sigue vivo y visible. Los fallos
 * llegan tipados del puerto (`ResultadoRed`) y cada salida lleva SU frase
 * por código (RG-2); un 401 `UNAUTHORIZED` avisa al navegador (S12). Del
 * token esta capa no sabe nada: la única copia en claro vive dentro del
 * data URL (qr-adapter §1).
 */

/** S3/S9: la imagen es la del payload tal cual; la vigencia, la del servidor formateada. */
export interface CredencialEnPantalla {
  url: string;
  vigencia: string;
}

export type EstadoQrPropio =
  | { tipo: 'cargando' }
  | { tipo: 'exito'; credencial: CredencialEnPantalla }
  | { tipo: 'error'; mensaje: string; anterior?: CredencialEnPantalla }
  | { tipo: 'sesionVencida' };

export interface PuertosQrPropio {
  red: PuertoRedCuidadores;
  /** S12: el navegador limpia la sesión y vuelve al login. */
  alSesionVencida(): void | Promise<void>;
}

/**
 * El 503 del codificador es reintentable y el servidor no tocó nada: la
 * frase lo dice. `UNAUTHORIZED` no es frase de pantalla: es la salida al
 * navegador. Los demás códigos caen al genérico reintentable.
 */
const FRASE_503 =
  'El servidor no pudo generar la imagen del QR. Podés volver a intentarlo: no se invalidó nada.';
const FRASE_GENERICA = 'No pudimos generar el código. Probá de nuevo.';

function fraseDe(fallo: Exclude<ResultadoRed<CredencialQrRed>, { clase: 'EXITO' }>): string {
  if (fallo.clase === 'NETWORK_QR_UNAVAILABLE') {
    return FRASE_503;
  }
  if (fallo.clase === 'SIN_CONEXION') {
    return 'sin conexión';
  }
  return FRASE_GENERICA;
}

function esSesionVencida(fallo: Exclude<ResultadoRed<CredencialQrRed>, { clase: 'EXITO' }>): boolean {
  return fallo.clase === 'OTRO_ERROR' && fallo.codigo === 'UNAUTHORIZED';
}

/** La vigencia del QR es fecha del servidor: la zona de presentación es la del teléfono. */
function credencialDe(datos: CredencialQrRed): CredencialEnPantalla {
  const zona = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return {
    url: datos.qrCodeDataUrl,
    vigencia: vigenciaDelQr(datos.expiresAt, zona === undefined ? 'UTC' : zona),
  };
}

/**
 * El gancho devuelve el estado y `emitir`, la única salida de los estados:
 * la emisión del arranque, el «Regenerar» del éxito y el «Volver a
 * intentar» del error son esta misma acción.
 */
export function useQrPropio(puertos: PuertosQrPropio): {
  estado: EstadoQrPropio;
  emitir(): Promise<void>;
} {
  const { red, alSesionVencida } = puertos;
  const [estado, setEstado] = useState<EstadoQrPropio>({ tipo: 'cargando' });
  const vivo = useRef(true);
  const enVuelo = useRef(false);
  /** La última credencial lograda: la fuente del `anterior` del 503. */
  const vigente = useRef<CredencialEnPantalla | null>(null);

  useEffect(() => {
    return () => {
      vivo.current = false;
    };
  }, []);

  const emitir = useCallback(async (): Promise<void> => {
    // RG-4: una sola emisión en vuelo — no se generan dos QR por picar dos veces.
    if (enVuelo.current) {
      return;
    }
    enVuelo.current = true;
    setEstado({ tipo: 'cargando' });
    const resultado = await red.emitirQrPropio();
    if (vivo.current) {
      if (resultado.clase === 'EXITO') {
        // S3: la única credencial viva es la NUEVA; la vieja se pisa acá mismo.
        const credencial = credencialDe(resultado.datos);
        vigente.current = credencial;
        setEstado({ tipo: 'exito', credencial });
      } else if (esSesionVencida(resultado)) {
        vigente.current = null;
        setEstado({ tipo: 'sesionVencida' });
        await alSesionVencida();
      } else {
        // exactOptionalPropertyTypes: el QR anterior sólo se conserva tras el
        // 503, donde el servidor no invalidó nada.
        const anterior =
          resultado.clase === 'NETWORK_QR_UNAVAILABLE' && vigente.current !== null
            ? vigente.current
            : undefined;
        setEstado(
          anterior === undefined
            ? { tipo: 'error', mensaje: fraseDe(resultado) }
            : { tipo: 'error', mensaje: fraseDe(resultado), anterior },
        );
      }
    }
    enVuelo.current = false;
  }, [red, alSesionVencida]);

  useEffect(() => {
    emitir();
  }, [emitir]);

  return { estado, emitir };
}
