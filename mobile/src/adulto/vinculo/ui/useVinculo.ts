import { useCallback, useEffect, useRef, useState } from 'react';
import { validarSobreQr, type SobreQr } from '../dominio/sobreQr';
import { situacionDe } from '../datos/situaciones';
import {
  CODIGO_AJENO,
  fraseDe,
  FRASES_VINCULO,
  type SituacionCanje,
} from '../mensajes';
import { fijarSesion } from '../../../compartido/sesion/sesion';
import type { DatosSesionCanjeada } from '../datos/canjeador';
import type { AlmacenSecretos } from '../../../compartido/sesion/puertoSecretos';
import { CLAVES, type Almacen } from '../../../compartido/almacen/almacen';

/**
 * Estados del arranque del vínculo (S7). Los cuatro que declara el contrato
 * —pidiendo permiso, escaneando, error con UNA sola salida, éxito— viven
 * aquí, con el consentimiento y el canje en vuelo como paradas del medio: el
 * consentimiento es la S2 (antes del canje) y el canje en vuelo es la S3.
 */
export type EstadoVinculo =
  /** El permiso de cámara se está pidiendo, con la pregunta a la vista. */
  | { tipo: 'pidiendoPermiso' }
  /** El sobre se canjea y aún no responde (S3: en vuelo, sin auto-reintento). */
  | { tipo: 'consintiendo' }
  | { tipo: 'canjeando' }
  /** Cámara lista: los ojos en el QR (S6, S7). */
  | { tipo: 'escaneando' }
  /** Éxito: navega a la rutina — la pantalla ya no dibuja nada más. */
  | { tipo: 'exito' }
  /** Error con fresca exacta y UNA sola salida (S4, S7). */
  | { tipo: 'error'; frase: string; salida: 'ajustes' | 'reescanear' };

/** Puerto de cámara y escaneo de QR: pedido de permiso y QR escaneado. */
export interface PuertoCamaraVinculo {
  /** Pide el permiso de cámara AHORA (S7: nunca en el arranque de la app). */
  pedir(): Promise<boolean>;
  /** Abre los ajustes del teléfono donde se concede el permiso (S6). */
  abrirAjustes(): void;
  /** Arranca el escaneo de QR y entrega los códigos leídos. */
  iniciarEscaneo(onCodigo: (codigo: string) => void): void;
  /** Detiene el escaneo: desde un error, o el desmonte de la pantalla. */
  detenerEscaneo(): void;
}

export interface OpcionesUseVinculo {
  camara: PuertoCamaraVinculo;
  /** Canje de un solo uso (S3): un intento, una llamada, sin reintentos. */
  canjear(sobre: SobreQr): Promise<DatosSesionCanjeada>;
  /** Almacén de secretos (S5): el token del dispositivo va aquí. */
  secretos: AlmacenSecretos;
  /** Almacén del dispositivo: aquí queda el contador de fallos (S9). */
  almacen: Almacen;
  /** Vuelve al navegador con la sesión canjeada: el canje navega (S5, S7). */
  alVincular(sesion: DatosSesionCanjeada): void;
}

/** Los fallos que bloquean son los del servidor; el contador es comodidad (S9). */
const FALLOS_QUE_QUEMAN: ReadonlySet<SituacionCanje> = new Set(['QR_DESUSADO', 'QR_YA_USADO']);

function fallosDelDispositivo(almacen: Almacen): number {
  const crudo = almacen.leer(CLAVES.vinculoFallos);
  const numero = crudo === null ? NaN : Number.parseInt(crudo, 10);
  return Number.isNaN(numero) ? 0 : numero;
}

/**
 * El gancho del vínculo (P10). Recibe los puertos; la pantalla es
 * presentacional. El sobre válido vive en un ref de la promesa del canje
 * únicamente: no entra al estado, no se loguea, no se muestra (S10), y se
 * suelta en cuanto el canje termina — bien o mal—.
 */
export function useVinculo(opciones: OpcionesUseVinculo): {
  estados: EstadoVinculo[];
  fallosDelPerfil: number;
  aceptarConsentimiento: () => void;
  rechazarConsentimiento: () => void;
  reintentar: () => void;
  abrirAjustes: () => void;
} {
  const { camara, canjear, secretos, almacen, alVincular } = opciones;

  const [estados, setEstados] = useState<EstadoVinculo[]>([{ tipo: 'pidiendoPermiso' }]);
  /** El sobre en canje: sólo mientras la llamada del canje está en vuelo (S10). */
  const sobreEnCanje = useRef<SobreQr | null>(null);
  const [fallos, setFallos] = useState<number>(() => fallosDelDispositivo(almacen));

  const mandar = useCallback((estado: EstadoVinculo): void => {
    setEstados(previos => [...previos, estado]);
  }, []);

  const retomarEscaneo = useCallback((): void => {
    sobreEnCanje.current = null;
    camara.iniciarEscaneo(codigoDeLaCamara => {
      const sobre = validarSobreQr(codigoDeLaCamara);
      if (sobre === null) {
        // QR ajeno (S1): frase exacta, sin red, sin intento quemado (S9), sin
        // guardar el contenido leído (S10).
        camara.detenerEscaneo();
        mandar({ tipo: 'error', frase: CODIGO_AJENO, salida: 'reescanear' });
        return;
      }
      // Sobre válido: detener la cámara y pedir el consentimiento (S2) antes
      // de cualquier red.
      camara.detenerEscaneo();
      sobreEnCanje.current = sobre;
      mandar({ tipo: 'consintiendo' });
    });
    mandar({ tipo: 'escaneando' });
  }, [camara, mandar]);

  /** Pide el permiso UNA vez, al abrir la pantalla —explícito, no al abrir la app (S7)—. */
  useEffect(() => {
    let vigente = true;
    (async () => {
      let concedido: boolean;
      try {
        concedido = await camara.pedir();
      } catch {
        concedido = false;
      }
      if (!vigente) {
        return;
      }
      if (concedido) {
        retomarEscaneo();
      } else {
        mandar({
          tipo: 'error',
          frase: FRASES_VINCULO.CAMARA_NEGADA,
          salida: 'ajustes',
        });
      }
    })();
    return () => {
      vigente = false;
      camara.detenerEscaneo();
    };
  }, [camara, mandar, retomarEscaneo]);

  const aceptarConsentimiento = useCallback((): void => {
    const sobre = sobreEnCanje.current;
    if (sobre === null) {
      return;
    }
    mandar({ tipo: 'canjeando' });
    canjear(sobre)
      .then(async sesionCanjeada => {
        // El sobre ya no tiene más uso después del canje: se suelta (S10).
        sobreEnCanje.current = null;
        await fijarSesion(almacen, secretos, {
          token: sesionCanjeada.token,
          seniorId: sesionCanjeada.seniorId,
          timezone: sesionCanjeada.timezone,
        });
        almacen.borrar(CLAVES.vinculoFallos);
        setFallos(0);
        mandar({ tipo: 'exito' });
        alVincular(sesionCanjeada);
      })
      .catch(error => {
        sobreEnCanje.current = null;
        const situacion = situacionDe(error);
        if (FALLOS_QUE_QUEMAN.has(situacion)) {
          const nuevos = fallosDelDispositivo(almacen) + 1;
          almacen.escribir(CLAVES.vinculoFallos, String(nuevos));
          setFallos(nuevos);
        }
        mandar({ tipo: 'error', frase: fraseDe(situacion), salida: 'reescanear' });
      });
  }, [almacen, canjear, mandar, secretos, alVincular]);

  const rechazarConsentimiento = useCallback((): void => {
    // S2: al no autorizar NO se guarda nada. Sin token, sin canje, sin meta;
    // el flujo vuelve al escaneo.
    sobreEnCanje.current = null;
    retomarEscaneo();
  }, [retomarEscaneo]);

  const reintentar = useCallback((): void => {
    // La única salida visible del error de QR (S7): escanear de nuevo. Nunca
    // re-canjea un token a escondidas (S3).
    retomarEscaneo();
  }, [retomarEscaneo]);

  const abrirAjustes = useCallback((): void => {
    camara.abrirAjustes();
  }, [camara]);

  return {
    estados,
    fallosDelPerfil: fallos,
    aceptarConsentimiento,
    rechazarConsentimiento,
    reintentar,
    abrirAjustes,
  };
}
