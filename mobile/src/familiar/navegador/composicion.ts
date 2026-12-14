import { crearAlmacen } from '../../compartido/almacen';
import type { Almacen } from '../../compartido/almacen/almacen';
import { crearBovedaFamiliar } from '../../compartido/sesion/adaptadorKeychain';
import type { AlmacenSecretos } from '../../compartido/sesion/puertoSecretos';
import {
  fijarSesionFamiliar,
  quitarSesionFamiliar,
  servirSesionFamiliar,
  type SesionFamiliar,
} from '../../compartido/sesion/sesionFamiliar';
import { APP_URL } from '../../compartido/config';
import { crearCliente } from '../../compartido/http/cliente';
import { crearAutenticacion, type PuertoAutenticacion } from '../auth/datos/autenticacionApi';
import { crearPerfiles, type PuertoPerfiles } from '../perfiles/datos/perfilesApi';
import { crearPairing, type PuertoPairing } from '../pairing/datos/pairingApi';
import { crearRed, type PuertoRed } from '../perfiles/datos/redApi';
import { crearActividades } from '../actividades/datos/actividadesApi';
import type { PuertoActividades } from '../actividades/datos/puertoActividades';
import { crearRedCuidadores, type PuertoRedCuidadores } from '../red/datos/redCuidadoresApi';
import { crearVisorCamera } from '../red/ui/adaptadorVisorCamera';
import type { VisorQrFamiliar } from '../red/ui/useCanjeQrFamiliar';
import { crearBitacora } from '../../compartido/bitacora/bitacoraApi';
import type { PuertoBitacora } from '../../compartido/bitacora/puertoBitacora';
import { crearCanalRealtime } from '../../compartido/realtime/canalRealtime';
import type { PuertoRealtime } from '../../compartido/realtime/puertoRealtime';
import {
  crearNotificadorGuardia,
} from '../guardia/datos/notificadorGuardia';
import {
  fijarGuardia,
} from '../guardia/datos/estadoGuardia';
import {
  detenerTareaDeGuardia,
} from '../guardia/datos/tareaGuardia';
import type {
  NotificadorGuardia,
} from '../guardia/datos/puertoNotificadorGuardia';
import type { PuertosGuardia } from '../guardia/ui/useGuardia';
import { crearSos } from '../sos/datos/sosApi';
import type { PuertoSos } from '../sos/datos/puertoSos';
import { crearUbicacion } from '../ubicacion/datos/ubicacionApi';
import type { PuertoUbicacion } from '../ubicacion/datos/puertoUbicacion';
import type { Programador, Reloj } from '../auth/ui/useCuentaRegresiva';
import { io } from 'socket.io-client';

/**
 * Composición del binario FAMILIAR: el único lugar donde se atan los
 * adaptadores (MMKV, Keychain del cuidador, Axios) con el arranque. Los
 * componentes no eligen implementaciones, las reciben — por eso este módulo
 * importa los paquetes nativos y ningún test lo toca.
 *
 * S1: la sesión del cuidador usa SU bóveda (`acompanamiento.sesion-familiar`)
 * y SU llave de metadato (`CLAVES.sesionFamiliar`); comparte con el senior
 * la implementación del adaptador, jamás las llaves.
 */
const almacenFamiliar: Almacen = crearAlmacen();
const bovedaFamiliar: AlmacenSecretos = crearBovedaFamiliar();

/**
 * La sesión que el cliente HTTP inyecta en cada pedido. El arranque la
 * carga antes de preguntar al servidor (`me`), el login la fija al entrar y
 * el cierre por `sv` inválido (S2) la deja en nada.
 */
let sesionActual: SesionFamiliar | null = null;

function sesionParaCliente(): { token: string } | null {
  return sesionActual === null ? null : { token: sesionActual.token };
}

export async function leerSesion(): Promise<SesionFamiliar | null> {
  sesionActual = await servirSesionFamiliar(almacenFamiliar, bovedaFamiliar);
  return sesionActual;
}

export async function guardarSesion(sesion: SesionFamiliar): Promise<void> {
  await fijarSesionFamiliar(almacenFamiliar, bovedaFamiliar, sesion);
  sesionActual = sesion;
}

/** S3: cerrar sesión es del cliente — bóveda y metadato, sin endpoint. */
export async function borrarSesion(): Promise<void> {
  // S4: cerrar sesión (o que el `sv` quede inválido) APAGA la guardia: el
  // servicio no puede seguir escuchando con una sesión que ya no vale.
  try {
    await detenerTareaDeGuardia();
    fijarGuardia(almacenFamiliar, false);
    await NOTIFICADOR_GUARDIA.detenerGuardia();
  } catch {
    console.warn('El apagado de la guardia falló al cerrar la sesión; se sigue igual.');
  }
  await quitarSesionFamiliar(almacenFamiliar, bovedaFamiliar);
  sesionActual = null;
}

const cliente = crearCliente({ baseURL: APP_URL, sesion: sesionParaCliente });

export const AUTENTICACION: PuertoAutenticacion = crearAutenticacion(cliente);

/** Tramo B · T1: el puerto de perfiles usa el MISMO cliente con el Bearer de la sesión. */
export const PERFILES: PuertoPerfiles = crearPerfiles(cliente);

/**
 * Tramo C · T1: la emisión del QR de vinculación usa el MISMO cliente con el
 * Bearer de la sesión (`docs/pairing-api.md` § POST /api/pairing/qr).
 */
export const PAIRING: PuertoPairing = crearPairing(cliente);

/**
 * P8: la red de cuidadores usa el MISMO cliente con el Bearer de la sesión
 * (`docs/seniors-api.md` § caregivers / invitations / primary-caregiver,
 * HU-005 + HU-011 y el desvincular de HU-012).
 */
export const RED: PuertoRed = crearRed(cliente);

/**
 * P18: las actividades de un perfil usan el MISMO cliente con el Bearer de
 * la sesión (`docs/activities-api.md`, HU-013/HU-014/HU-015/HU-016 y la
 * rutina de HU-018 que comparten las dos apps).
 */
export const ACTIVIDADES: PuertoActividades = crearActividades(cliente);

/**
 * T8/S3: la red de CUIDADORES de la CUENTA usa el MISMO cliente con el
 * Bearer de la sesión (`docs/pairing-api.md` § QR personal, canje y listas;
 * `docs/seniors-api.md` § asignaciones). OJO: NO es el `RED` de arriba —
 * ése es la red de familiares de UN perfil (HU-011); otro concepto.
 */
export const RED_CUIDADORES: PuertoRedCuidadores = crearRedCuidadores(cliente);

/**
 * T8/S3: el visor REAL de cámara del canje (react-native-vision-camera).
 * Vive acá, con los demás nativos, y ningún test lo toca: las pruebas
 * inyectan SU doble por la prop `visor` del flujo del panel.
 */
export const VISOR_QR_FAMILIAR: VisorQrFamiliar = crearVisorCamera();

/**
 * P20: la bitácora del día de un perfil usa el MISMO cliente con el Bearer
 * de la sesión (`docs/logbook-api.md`, HU-021 escritura + HU-022 lectura;
 * el contrato sirve la misma ruta a los dos binarios).
 */
export const BITACORA: PuertoBitacora = crearBitacora(cliente);

/**
 * P22: las rutas SOS de un perfil usan el MISMO cliente con el Bearer de la
 * sesión (`docs/sos-api.md`: HU-024 lectura + HU-026 attend; el «Atendida»
 * viaja sin cuerpo).
 */
export const SOS: PuertoSos = crearSos(cliente);

/**
 * P23: la lectura de la ubicación del día de un perfil usa el MISMO cliente
 * con el Bearer de la sesión (`docs/location-api.md`, HU-027; la ruta ya
 * está desplegada y el familiar sólo LEE — el punto lo escribe el teléfono
 * del adulto mayor).
 */
export const UBICACION: PuertoUbicacion = crearUbicacion(cliente);

/**
 * P22 · T1: el canal realtime autenticado con la MISMA sesión que el HTTP
 * (S3): el token sale del callback en cada intento de handshake y nunca se
 * loguea (S9). `io` es socket.io-client — JavaScript puro, sin tocar
 * Android — y la reconexión la lleva la biblioteca; el socket se abre sólo
 * cuando una pantalla se suscribe.
 */
export const REALTIME: PuertoRealtime = crearCanalRealtime({
  baseURL: APP_URL,
  sesion: sesionParaCliente,
  abrir: io,
});

/**
 * Modo guardia (S2–S6): el notificador real de Notifee (canales + foreground
 * service), y los puertos completos que el gancho `useGuardia` recibe desde
 * la raíz del navegador. La TAREA del servicio se registra en
 * `mobile/index.familiar.js` con este mismo notificador, el canal y el
 * almacén — sin árbol de React.
 */
export const NOTIFICADOR_GUARDIA: NotificadorGuardia = crearNotificadorGuardia();
export const GUARDIA: PuertosGuardia = {
  realtime: REALTIME,
  almacen: almacenFamiliar,
  notificador: NOTIFICADOR_GUARDIA,
};

/** Los dos tics del estado bloqueado (S8): sistema en producción, dobles en test. */
export const RELOJ: Reloj = { ahora: () => Date.now() };
export const PROGRAMADOR: Programador = {
  programar(ms, alVencer) {
    const id = setTimeout(alVencer, ms);
    return () => {
      clearTimeout(id);
    };
  },
};
