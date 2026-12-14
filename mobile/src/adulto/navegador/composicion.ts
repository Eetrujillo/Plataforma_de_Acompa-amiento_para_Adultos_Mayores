import { useCallback, useEffect, useMemo, useState } from 'react';
import { Linking } from 'react-native';

import type { Almacen } from '../../compartido/almacen';
import { crearAlmacen } from '../../compartido/almacen';
import { servirSesion, type SesionSenior } from '../../compartido/sesion/sesion';
import { crearBovedaKeychain } from '../../compartido/sesion/adaptadorKeychain';
import { APP_URL } from '../../compartido/config';
import { crearCliente } from '../../compartido/http/cliente';
import type { ErrorDelContrato } from '../../compartido/http/errores';
import { crearRepositorioRutina, type RepositorioRutina } from '../rutina/datos/repositorioRutina';
import { planificarRecordatorios } from '../rutina/recordatorios/planificadorRecordatorios';
import type { EstadoPermisos } from '../rutina/recordatorios/puertoNotificador';
import { crearNotificadorRecordatorios } from '../rutina/recordatorios/adaptadorNotifee';
import { crearCanjeador, type Canjeador } from '../vinculo/datos/canjeador';
import { useRutina, type EstadoRutina } from '../rutina/ui/useRutina';
import { crearRepositorioSos, type PuertoSos } from '../sos/datos/repositorioSos';
import { useSos, type EstadoSos, type SosEnMarcha } from '../sos/ui/useSos';
import { crearRepositorioFichaMedica, type PuertoFichaMedica } from '../medico/datos/repositorioFichaMedica';
import { crearBitacora } from '../../compartido/bitacora/bitacoraApi';
import {
  crearRepositorioBitacora,
  type PuertoBitacoraSenior,
} from '../bitacora/datos/repositorioBitacora';
import { useBitacora, type EstadoBitacora } from '../bitacora/ui/useBitacora';
import { crearCopiaFichaMedica } from '../medico/datos/almacenFicha';
import { useFichaMedica, type EstadoFicha } from '../medico/ui/useFichaMedica';
import { crearBovedaFichaMedica } from '../../compartido/sesion/adaptadorKeychain';
import { quitarSesion } from '../../compartido/sesion/sesion';
import {
  crearRepositorioUbicacion,
  type PuertoUbicacion,
} from '../ubicacion/datos/repositorioUbicacion';
import { crearMedidorDispositivo } from '../ubicacion/datos/adaptadorMedidor';
import { crearFuenteGps } from '../ubicacion/datos/fuenteGpsDispositivo';
import {
  useConsentimientoUbicacion,
  type ConsentimientoEnMarcha,
} from '../ubicacion/ui/useConsentimientoUbicacion';
import {
  useEnvioUbicacion,
  type EnvioEnMarcha,
} from '../ubicacion/ui/useEnvioUbicacion';
import { tieneConsentimientoVigente } from '../ubicacion/dominio/consentimiento';

/**
 * Composición del binario ADULTO MAYOR: el único lugar donde se atan los
 * adaptadores (MMKV, Axios) con los casos de uso de la pantalla. Los componentes
 * no eligen implementaciones, las reciben.
 *
 * Vive fuera de `ui/` a propósito: `PantallaRutina` es presentacional y no
 * importa módulos nativos, que es lo que la hace testeable en el runner.
 */
const almacen: Almacen = crearAlmacen();
export { almacen };

/**
 * La zona por la que se rinde el día cuando todavía no hay perfil. No es una
 * decisión de negocio: el contrato resuelve el día en el `timezone` del perfil
 * (RG-5) y este valor sólo cubre el hueco de «sin sesión», que no dibuja rutina.
 */
const ZONA_POR_DEFECTO = 'America/Bogota';

/**
 * La sesión la escribe el canje del QR (P10, HU-009), nunca una pantalla: el
 * adulto mayor no tipea credenciales. La lectura es ASÍNCRONA y ocurre una
 * sola vez al abrir la app (S5): el token vive en el Keystore (react-native
 * keychain) y el metadato en MMKV. Mientras la lectura corre, el navegador
 * muestra el arranque — no decide «sin vínculo» antes de tiempo.
 */
const secretos = crearBovedaKeychain();
export { secretos };

/**
 * P15 S4: la bóveda PROPIA de la ficha médica — su servicio del Keystore.
 * La copia de la ficha vive acá, nunca en MMKV: carga y muere con el
 * vínculo (cargarSesion/quitarSesion la limpian junto con la sesión).
 */
const bovedaFicha = crearBovedaFichaMedica();
export { bovedaFicha };

/** Copia de la ficha sobre la bóveda: única para todo el binario. */
const COPIA_FICHA = crearCopiaFichaMedica(bovedaFicha);
/**
 * El atado sale exportado para la suite del atado
 * (`navegador/__tests__/RaizAtadura.test.tsx`), que verifica que la copia de
 * la ficha va a la bóveda del Keystore y NUNCA a MMKV en claro (S4,
 * mutación (a)). Los componentes siguen sin elegir implementaciones; lo que
 * lo que se ejercita es el atado mismo.
 */
export { COPIA_FICHA };

/**
 * P10 (HU-009): cliente del canje público `POST /api/pairing/redeem`, sin
 * sesión — el token del QR es la credencial. El cuerpo y el sobre los firma
 * `datos/canjeador.ts`; acá sólo se ata al Axios por composición.
 */
export const CANJE_VINCULO: Canjeador = crearCanjeador(
  crearCliente({ baseURL: APP_URL, sesion: () => null }),
);

export function cargarSesion(): Promise<SesionSenior | null> {
  // S4: la ficha médica cacheada viaja CON EL VÍNCULO — sin sesión, se borra
  // de la bóveda en el mismo tirón.
  return servirSesion(almacen, secretos, [bovedaFicha]);
}

/**
 * Repositorio sin sesión: no inventa datos ni deja la pantalla colgada en
 * «cargando». Falla una vez y `useRutina` lo traduce a su estado de error, que
 * es el único que ofrece una salida.
 */
const REPOSITORIO_SIN_SESION: RepositorioRutina = {
  obtenerDelDia: () => Promise.reject(new Error('sin sesión de adulto mayor')),
  confirmarCumplimiento: () => Promise.reject(new Error('sin sesión de adulto mayor')),
  deshacerCumplimiento: () => Promise.reject(new Error('sin sesión de adulto mayor')),
};

export interface RutinaCompuesta {
  estado: EstadoRutina;
  recargar: () => void;
  confirmar: (actividadId: string) => void;
  deshacer: (actividadId: string) => void;
  sobreescrituras: ReadonlyMap<string, boolean>;
  ventanas: ReadonlyMap<string, number>;
  aviso: string | null;
  timezone: string;
  /** S5: estado del permiso de alarmas exactas verificado contra el sistema. */
  alarmas: EstadoPermisos | null;
  /** Acción explícita de la pantalla: pide permisos, abre ajustes si hacen falta. */
  activarAlarmas: () => void;
  /** P14: estado y prensa del botón SOS, para que la banda lo sostenga. */
  sos: { estado: EstadoSos; iniciarPresion: () => void; soltarPresion: () => void };
}

/**
 * P15 · composición de la tarjeta. La lectura va con la sesión del propio
 * adulto (S3); la copia vive en la bóveda del Keystore (S4); el intent del
 * marcador sale por la frontera, sin que `ui/` conozca a `Linking` (S6).
 */
export interface FichaCompuesta {
  estado: EstadoFicha;
  reintentar: () => void;
  /** P13 (S6, S8): el navegador del sistema; el número viaja EXACTO. */
  abrirMarcador: (url: string) => void;
}

/**
 * P20 · T3: puerto de la bitácora sin sesión — la lectura rechaza limpio y
 * la pantalla no queda colgada en «cargando».
 */
const BITACORA_SIN_SESION: PuertoBitacoraSenior = {
  leerElDia: () => Promise.reject(new Error('sin sesión de adulto mayor')),
};

/**
 * P23: puerto de ubicación sin sesión — los actos rechazan limpio, sin
 * inventar ni un par de instantes. Las tres rutas son `SENIOR_SELF`: este
 * puerto no existe en el binario del familiar.
 */
const PUERTO_UBICACION_SIN_SESION: PuertoUbicacion = {
  otorgarConsentimiento: () => Promise.reject(new Error('sin sesión de adulto mayor')),
  revocarConsentimiento: () => Promise.reject(new Error('sin sesión de adulto mayor')),
  enviarPunto: () => Promise.reject(new Error('sin sesión de adulto mayor')),
};

/**
 * P23 · T2 (S5): el GPS del teléfono es el único medidor. La fuente nativa
 * de medición es deuda declarada (ver `adaptadorMedidor`): mientras no
 * exista, no hay medición y NUNCA coordenadas inventadas.
 */
// P23 · S5: el GPS real entra por composición; los tests siguen con su doble.
const MEDIDOR_UBICACION = crearMedidorDispositivo(crearFuenteGps());

/**
 * P23: lo que la pantalla de ubicación necesita de este binario — el
 * consentimiento de T1 y el envío periódico de T2, los dos con LA MISMA
 * instancia: el envío vive mientras la app está viva, no mientras la
 * pantalla está abierta.
 */
export interface UbicacionCompuesta {
  consentimiento: ConsentimientoEnMarcha;
  envio: EnvioEnMarcha;
}

export function USE_UBICACION(
  sesion: SesionSenior | null,
  alRevocar?: (error: ErrorDelContrato) => void,
): UbicacionCompuesta {
  const puerto = useMemo<PuertoUbicacion>(() => {
    if (sesion === null) {
      return PUERTO_UBICACION_SIN_SESION;
    }
    const cliente = crearCliente({ baseURL: APP_URL, sesion: () => sesion });
    return crearRepositorioUbicacion(cliente);
  }, [sesion]);

  /**
   * T1 (S1, S3): el par de instantes sólo llega por un acto — el contrato
   * no tiene lectura del consentimiento — y de ahí sale la señal que el
   * envío obedece: otorgado y no revocado reanuda, revocado corta (S3).
   */
  const consentimiento = useConsentimientoUbicacion({
    puerto,
    seniorId: sesion?.seniorId ?? '',
    alRevocar,
  });

  const consentimientoVigente =
    consentimiento.estado.tipo === 'exito'
      ? tieneConsentimientoVigente(consentimiento.estado.consentimiento)
      : null;

  const envio = useEnvioUbicacion({
    puerto,
    medidor: MEDIDOR_UBICACION,
    seniorId: sesion?.seniorId ?? '',
    consentimientoVigente,
    alRevocar,
  });

  return { consentimiento, envio };
}

export interface BitacoraCompuesta {
  estado: EstadoBitacora;
  reintentar: () => void;
}

/**
 * P20 (S9, S10): la bitácora del día con la sesión DEL PROPIO adulto
 * (`SENIOR_SELF`). La lectura va por el puerto compartido
 * (`compartido/bitacora`); el atado con `seniorId` queda en
 * `bitacora/datos/repositorioBitacora` y de ahí sale un puerto de SOLO
 * LECTURA: el `POST` de su sesión sería `403` (S7) y la composición no lo
 * ata siquiera. Nada se persiste (S10): las notas viven en memoria del
 * gancho, y el JWT sigue sólo en el Keystore.
 */
export function USE_BITACORA(
  sesion: SesionSenior | null,
  alRevocar?: (error: ErrorDelContrato) => void,
): BitacoraCompuesta {
  const repositorio = useMemo<PuertoBitacoraSenior>(() => {
    if (sesion === null) {
      return BITACORA_SIN_SESION;
    }
    const cliente = crearCliente({ baseURL: APP_URL, sesion: () => sesion });
    return crearRepositorioBitacora(crearBitacora(cliente), sesion.seniorId);
  }, [sesion]);

  return useBitacora({ repositorio, alRevocar });
}

const FICHA_SIN_SESION: PuertoFichaMedica = {
  leer: () => Promise.reject(new Error('sin sesión de adulto mayor')),
};

/**
 * P14 (S11): el puerto del SOS sin sesión — el intento falla limpio y la
 * cola NO se descarta. P14 y P16 comparten LA INSTANCIA: el SOS sin vínculo
 * es uno solo en el binario.
 */
const PUERTO_SOS_SIN_SESION: PuertoSos = {
  activar: () => Promise.reject(new Error('sin sesión de adulto mayor')),
  leerAlerta: () => Promise.reject(new Error('sin sesión de adulto mayor')),
};

/**
 * P16b (RF-16.2, SN-10): el SOS del adulto sin vínculo. Decisión del dueño
 * del producto: sin vínculo el SOS no promete lo que no puede cumplir — el
 * toque se dice claro (frase del producto) y NO encola: una alerta que no
 * puede salir no se guarda, porque la promesa de «pendiente» sería falsa y
 * el reintento eterno la dejaría dicha de por vida. La opción llega
 * EXPLÍCITA al gancho — nunca una heurística sobre el error del puerto.
 * El botón sigue visible y sigue sin deshabilitarse por red (SN-10).
 *
 * La cola persistida sobrevive a la desvinculación (vive en el almacén del
 * dispositivo, no en la bóveda del vínculo): al volver a canjear un QR, la
 * cola existente sigue su envío con el token nuevo, como siempre.
 */
export function USE_SOS_VINCULO(): SosEnMarcha {
  return useSos({ sos: PUERTO_SOS_SIN_SESION, almacen, sinVinculo: true });
}

/**
 * P16a (RF-16.1): la revocación dejó el par de sesión local SIN VALOR —
 * el mismo corte que el binario familiar hace con su bóveda cuando `sv`
 * queda inválido. El token, el metadato y la copia de la ficha (bóveda
 * anexa, S4 de P15) mueren en el mismo tirón; la cola del SOS sobrevive
 * porque vive en el almacén del dispositivo.
 */
export function limpiarVinculoMuerto(): Promise<void> {
  return quitarSesion(almacen, secretos, [bovedaFicha]);
}

export function USE_FICHA(sesion: SesionSenior | null, alRevocar?: (error: ErrorDelContrato) => void): FichaCompuesta {
  const puertoFicha = useMemo<PuertoFichaMedica>(() => {
    if (sesion === null) {
      return FICHA_SIN_SESION;
    }
    const cliente = crearCliente({ baseURL: APP_URL, sesion: () => sesion });
    return crearRepositorioFichaMedica(cliente, sesion.seniorId);
  }, [sesion]);

  const ficha = useFichaMedica({ ficha: puertoFicha, copia: COPIA_FICHA, alRevocar });

  // S6/S8: la app no llama; abre el marcador del sistema con la URL tal cual
  // la armó el intent `tel:<número>` del contrato. Un teléfono sin marcador
  // no rompe la pantalla: el fallo queda atrapado (RG-4).
  const abrirMarcador = useCallback((url: string) => {
    Linking.openURL(url).catch(() => {
      // El intent es la única vía del P13; sin marcador no hay segunda y no
      // hay ficción que mostrar.
    });
  }, []);

  return { ...ficha, abrirMarcador };
}

/**
 * Adaptador de notificaciones a nivel de módulo, como `almacen`: aquí es el
 * único lugar que lo conoce; el planificador y la pantalla siguen puertos.
 */
const notificador = crearNotificadorRecordatorios();

/**
 * Fila de programación: cada reprogramación espera a la anterior antes de
 * tocar las notificaciones. Sin esa fila, dos cargas espalda con espalda
 * podrían quedar entrelazadas (cancelar → programar de la vieja tras la
 * nueva) y dejar avisos cancelados o duplicados.
 */
let filaDeProgramacion: Promise<void> = Promise.resolve();

/**
 * Hook de composición de P11 y, desde HU-019, del toque de confirmación (P12).
 * Las marcas optimistas ya no salen del almacén (S7): son estado en memoria del
 * gancho, y la verdad del cumplimiento es el `completedAt` del servidor.
 */
export function USE_RUTINA(sesion: SesionSenior | null, alRevocar?: (error: ErrorDelContrato) => void): RutinaCompuesta {
  const repositorio = useMemo<RepositorioRutina>(() => {
    if (sesion === null) {
      return REPOSITORIO_SIN_SESION;
    }
    const cliente = crearCliente({ baseURL: APP_URL, sesion: () => sesion });
    return crearRepositorioRutina(cliente, sesion.seniorId);
  }, [sesion]);

  const { estado, recargar, confirmar, deshacer, sobreescrituras, ventanas, aviso } = useRutina({
    repositorio,
    almacen,
    alRevocar,
  });

  /**
   * P14: puerto del SOS, atado a la misma sesión y al mismo almacén que la
   * rutina. Sin sesión el puerto no falsea una activación: los intentos
   * fallan limpio y la cola NO se descarta (S11). La opción `sinVinculo`
   * es EXPLÍCITA — el corte de sesión lo sabe la composición, no se olfatea
   * del error —: el toque no encola ni reintenta, y la pantalla lo dice.
   */
  const puertoSos = useMemo<PuertoSos>(() => {
    if (sesion === null) {
      return PUERTO_SOS_SIN_SESION;
    }
    const cliente = crearCliente({ baseURL: APP_URL, sesion: () => sesion });
    return crearRepositorioSos(cliente, sesion.seniorId);
  }, [sesion]);

  const sos = useSos({ sos: puertoSos, almacen, sinVinculo: sesion === null });

  /**
   * S5: al montar se LEE el estado del permiso de alarmas exactas, verificado
   * contra el sistema —suponer no cuenta—. Aquí no se pide nada: pedir en el
   * arranque, con el adulto en medio de su flujo, es un permiso perdido.
   */
  const [alarmas, setAlarmas] = useState<EstadoPermisos | null>(null);
  useEffect(() => {
    let vigente = true;
    notificador
      .consultar()
      .then(estadoLeido => {
        if (vigente) {
          setAlarmas(estadoLeido);
        }
      })
      .catch(() => {
        // Sin dato verificado no se reporta nada (`alarmas` sigue `null`) y la
        // pantalla no dibuja la banda: declarar menos es declarar la verdad.
      });
    return () => {
      vigente = false;
    };
  }, []);

  /**
   * S4 / RF-11.3: tras cada carga resuelta del día (éxito red o vacío) se
   * cancela todo y se vuelve a programar según lo que el servidor mandó. Un
   * refresco es cancelar y reponer; funciona sin red porque son alarmas del
   * dispositivo. Cualquier falla del sistema queda atrapada: nunca sube a la
   * pantalla. Con sesión nula o estado de error no se toca nada.
   */
  useEffect(() => {
    if (estado.tipo !== 'lista' && estado.tipo !== 'vacio') {
      return;
    }
    const actividadesDeHoy = estado.tipo === 'lista' ? estado.actividades : [];

    /**
     * S7: las marcas de cumplimiento que retiran avisos son las del servidor
     * (`completedAt`) y las optimistas del toque en memoria. Nada se lee ya del
     * almacén: una marca local que contradijera al servidor sería mentira.
     */
    const confirmadas = new Set<string>(
      actividadesDeHoy
        .filter(actividad => actividad.completedAt !== undefined)
        .map(actividad => actividad.id),
    );
    sobreescrituras.forEach((marca, actividadId) => {
      if (marca) {
        confirmadas.add(actividadId);
      }
    });

    filaDeProgramacion = filaDeProgramacion.then(async () => {
      const recordatorios = planificarRecordatorios({
        actividades: actividadesDeHoy,
        ahora: Date.now(),
        cumplidas: confirmadas,
      });
      try {
        await notificador.cancelarTodo();
        for (const recordatorio of recordatorios) {
          await notificador.programar(recordatorio);
        }
      } catch {
        // Sin recordatorios no se cae la pantalla: se vuelve a intentar en el
        // próximo refresco. Aquí no hay reintentos invisibles (RG-4).
      }
    });
  }, [estado, sobreescrituras]);

  /**
   * S5: acción EXPLÍCITA detrás del botón de la banda. Pide el permiso de
   * notificaciones, verifica alarmas exactas y —sólo si la compuerta sigue
   * cerrada— abre los ajustes donde el usuario la concede.
   */
  const activarAlarmas = useCallback(() => {
    (async () => {
      try {
        const leido = await notificador.pedir();
        if (leido.alarmasExactas === 'noConcedido') {
          await notificador.abrirAjustesAlarma();
        }
        setAlarmas(await notificador.consultar());
      } catch {
        // El estado verificado anterior se queda: la banda sigue a la vista.
      }
    })();
  }, []);

  return {
    estado,
    recargar,
    confirmar,
    deshacer,
    sobreescrituras,
    ventanas,
    aviso,
    timezone: sesion?.timezone ?? ZONA_POR_DEFECTO,
    alarmas,
    activarAlarmas,
    sos,
  };
}
