import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import { validarSobreQrRed } from '../dominio/redCuidadores';
import {
  type FamiliarVinculado,
  type FalloRed,
  type PuertoRedCuidadores,
} from '../datos/puertoRedCuidadores';

/**
 * Gancho del canje del QR del familiar (T5/S3 del `odd/tasks/rol-cuidador.md`).
 * El CUIDADOR escanea el QR personal del familiar: el sobre se valida EN el
 * cliente y ANTES de cualquier llamada de red (`validarSobreQrRed`) — un QR
 * `senior-pairing` o ajeno se rechaza con su frase y el puerto NUNCA se
 * toca. El consentimiento de la Ley 1581 va ANTES del canje: sin el toque
 * en «Aceptar y vincular» no hay llamada, y la bandera `{ acceptedTerms:
 * true }` la decide esta pantalla. El token canjeable vive sólo en un ref
 * mientras sirve: no entra al estado, no se muestra, no se loguea (S3) y
 * deja de existir cuando el canje termina — bien o mal, salvo en los 409
 * propios (`NETWORK_SELF_LINK`, `NETWORK_ALREADY_LINKED`, `TERMS_NOT_ACCEPTED`)
 * donde el QR no se quemó y reintentar vuelve al consentimiento con el
 * mismo token. Un 401 `UNAUTHORIZED` avisa al navegador (S12).
 */

/**
 * El visor de cámara inyectado (dos métodos): `montar()` entrega la vista
 * de cámara para montar en el marco del escaneo y `iniciarEscaneo` arma el
 * callback que recibe el crudo de cada código leído. La pantalla no elige
 * la cámara: la trae el navegador desde el adaptador de composición.
 */
export interface VisorQrFamiliar {
  montar(): ReactElement;
  iniciarEscaneo(alEscanear: (codigo: string) => void): void;
}

export type EstadoCanjeQr =
  /** Cámara lista: los ojos en el QR del familiar. */
  | { tipo: 'escaneando' }
  /** Sobre válido en mano: el consentimiento se lee antes de llamar (S3). */
  | { tipo: 'consentimiento' }
  /** El canje está en vuelo (una sola llamada, sin auto-reintentos). */
  | { tipo: 'canjeando' }
  /** Éxito: el cuidador quedó en la lista de su familiar. */
  | { tipo: 'exito'; familiar: FamiliarVinculado }
  /** Error con SU frase y UNA salida: reintentar. */
  | { tipo: 'error'; frase: string; salida: 'consentimiento' | 'reescanear' }
  | { tipo: 'sesionVencida' };

export interface PuertosCanjeQr {
  red: PuertoRedCuidadores;
  visor: VisorQrFamiliar;
  /** S12: el navegador limpia la sesión y vuelve al login. */
  alSesionVencida(): void | Promise<void>;
}

/** Las frases son PROPIAS y salen de la clase del fallo, nunca del mensaje del servidor (RG-2). */
const FRASE_QR_SENIOR =
  'Este código es el del adulto mayor, no el de un familiar. Pedile a tu familiar su QR personal.';
const FRASE_QR_AJENO =
  'Este código no es un QR de familiar. Escaneá el código personal que muestra tu familiar.';
const FRASE_SELF_LINK = 'Ese QR es tuyo: lo generaste con tu propia cuenta.';
const FRASE_ALREADY_LINKED = 'Ya están vinculados: la lista de cuidadores de tu familiar ya te tiene.';
const FRASE_TERMS = 'Falta aceptar el consentimiento para vincularte.';
const FRASE_TOKEN_MUERTO =
  'El código ya no sirve: puede estar vencido o reemplazado. Pedile a tu familiar uno nuevo.';
const FRASE_GENERICA = 'No pudimos vincular la cuenta. Probá de nuevo.';

/**
 * La frase del canje y si el QR quedó vivo: los 409 propios se deciden
 * ANTES del reclamo y no queman el token — la salida vuelve al
 * consentimiento con el mismo sobre. El resto quema o no sirve: reescanear.
 */
function fraseYsalidaDe(fallo: FalloRed): { frase: string; salida: 'consentimiento' | 'reescanear' } {
  switch (fallo.clase) {
    case 'NETWORK_SELF_LINK':
      return { frase: FRASE_SELF_LINK, salida: 'consentimiento' };
    case 'NETWORK_ALREADY_LINKED':
      return { frase: FRASE_ALREADY_LINKED, salida: 'consentimiento' };
    case 'TERMS_NOT_ACCEPTED':
      return { frase: FRASE_TERMS, salida: 'consentimiento' };
    case 'NOT_FOUND':
    case 'VALIDATION_ERROR':
      return { frase: FRASE_TOKEN_MUERTO, salida: 'reescanear' };
    case 'SIN_CONEXION':
      return { frase: 'sin conexión', salida: 'reescanear' };
    default:
      return { frase: FRASE_GENERICA, salida: 'reescanear' };
  }
}

function esSesionVencida(fallo: FalloRed): boolean {
  return fallo.clase === 'OTRO_ERROR' && fallo.codigo === 'UNAUTHORIZED';
}

export function useCanjeQrFamiliar(puertos: PuertosCanjeQr): {
  estado: EstadoCanjeQr;
  aceptarConsentimiento(): Promise<void>;
  cancelarConsentimiento(): void;
  reintentar(): void;
} {
  const { red, visor, alSesionVencida } = puertos;
  const [estado, setEstado] = useState<EstadoCanjeQr>({ tipo: 'escaneando' });
  const vivo = useRef(true);
  /** El token canjeable en mano: sólo entre el escaneo válido y el fin del canje (S3). */
  const tokenEnMano = useRef<string | null>(null);
  const enVuelo = useRef(false);

  useEffect(() => {
    return () => {
      vivo.current = false;
    };
  }, []);

  /** Re-arma el escaneo y vuelve al estado de escaneo. */
  const retomarEscaneo = useCallback((): void => {
    tokenEnMano.current = null;
    visor.iniciarEscaneo(codigoDeLaCamara => {
      // La validación del sobre va ANTES de cualquier red (skill pairing-link §2):
      // un QR del adulto mayor o ajeno muere acá, sin llamar al puerto.
      const sobre = validarSobreQrRed(codigoDeLaCamara);
      if (sobre.clase === 'QR_SENIOR_PAIRING') {
        setEstado({ tipo: 'error', frase: FRASE_QR_SENIOR, salida: 'reescanear' });
        return;
      }
      if (sobre.clase === 'QR_AJENO') {
        setEstado({ tipo: 'error', frase: FRASE_QR_AJENO, salida: 'reescanear' });
        return;
      }
      // Sobre válido: el consentimiento se pide ANTES de llamar (Ley 1581).
      tokenEnMano.current = sobre.token;
      setEstado({ tipo: 'consentimiento' });
    });
    setEstado({ tipo: 'escaneando' });
  }, [visor]);

  useEffect(() => {
    retomarEscaneo();
  }, [retomarEscaneo]);

  const aceptarConsentimiento = useCallback(async (): Promise<void> => {
    const token = tokenEnMano.current;
    // Sin aceptar no hay llamada: el consentimiento es la puerta del canje.
    if (token === null || enVuelo.current) {
      return;
    }
    enVuelo.current = true;
    setEstado({ tipo: 'canjeando' });
    const resultado = await red.canjearQrDelFamiliar(token, { acceptedTerms: true });
    enVuelo.current = false;
    if (!vivo.current) {
      return;
    }
    if (resultado.clase === 'EXITO') {
      // El token ya se quemó del lado del servidor: se suelta (S3).
      tokenEnMano.current = null;
      setEstado({ tipo: 'exito', familiar: resultado.datos });
    } else if (esSesionVencida(resultado)) {
      tokenEnMano.current = null;
      setEstado({ tipo: 'sesionVencida' });
      await alSesionVencida();
    } else {
      const { frase, salida } = fraseYsalidaDe(resultado);
      // Los 409 propios no queman el QR: el token queda en mano para reintentar.
      if (salida === 'reescanear') {
        tokenEnMano.current = null;
      }
      setEstado({ tipo: 'error', frase, salida });
    }
  }, [red, alSesionVencida]);

  const cancelarConsentimiento = useCallback((): void => {
    // Al no aceptar NO se guarda nada: el flujo vuelve al escaneo.
    retomarEscaneo();
  }, [retomarEscaneo]);

  const reintentar = useCallback((): void => {
    if (estado.tipo !== 'error') {
      return;
    }
    // Con el QR vivo (409 propios) el mismo sobre vuelve al consentimiento;
    // con un token muerto se escanea de nuevo. Nunca re-canjea a escondidas.
    if (estado.salida === 'consentimiento' && tokenEnMano.current !== null) {
      setEstado({ tipo: 'consentimiento' });
      return;
    }
    retomarEscaneo();
    // `estado` entra a propósito: la salida es la del error vigente.
  }, [estado, retomarEscaneo]);

  return { estado, aceptarConsentimiento, cancelarConsentimiento, reintentar };
}
