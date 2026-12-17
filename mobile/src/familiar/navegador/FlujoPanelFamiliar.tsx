import { useState, useEffect, useRef, useCallback } from 'react';
import type { ReactElement } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { PerfilSenior, PuertoPerfiles } from '../perfiles/datos/puertoPerfiles';
import type { PuertoRed } from '../perfiles/datos/redApi';
import type { UsuarioFamiliar } from '../../compartido/sesion/sesionFamiliar';
import type {
  AsignacionEnEspacioCuidador,
  PuertoRedCuidadores,
} from '../red/datos/puertoRedCuidadores';
import { ErrorDelContrato, ErrorSinConexion } from '../../compartido/http/errores';
import { usePanelPerfiles } from '../perfiles/ui/usePanelPerfiles';
import { PantallaPanelFamiliar } from '../perfiles/ui/PantallaPanelFamiliar';
import { useAltaPerfil } from '../perfiles/ui/useAltaPerfil';
import { PantallaAltaPerfil } from '../perfiles/ui/PantallaAltaPerfil';
import { useRedCuidadores } from '../perfiles/ui/useRedCuidadores';
import { PantallaRedCuidadores } from '../perfiles/ui/PantallaRedCuidadores';
import { useDesvinculacionDispositivo } from '../perfiles/ui/useDesvinculacionDispositivo';
import { PantallaDesvinculacionDispositivo } from '../perfiles/ui/PantallaDesvinculacionDispositivo';
import { useQrPropio } from '../red/ui/useQrPropio';
import { PantallaQrPropio } from '../red/ui/PantallaQrPropio';
import { useCanjeQrFamiliar, type VisorQrFamiliar } from '../red/ui/useCanjeQrFamiliar';
import { PantallaCanjeQrFamiliar } from '../red/ui/PantallaCanjeQrFamiliar';
import { useRedVinculada } from '../red/ui/useRedVinculada';
import { PantallaRedVinculada } from '../red/ui/PantallaRedVinculada';
import { PantallaAsignaciones } from '../perfiles/ui/PantallaAsignaciones';
import type { PuertoActividades, Actividad, SobreDeActividad } from '../actividades/datos/puertoActividades';
import { useActividades } from '../actividades/ui/useActividades';
import { PantallaActividades } from '../actividades/ui/PantallaActividades';
import {
  useFormularioActividad,
  type PuertosFormularioActividad,
} from '../actividades/ui/useFormularioActividad';
import { PantallaFormularioActividad } from '../actividades/ui/PantallaFormularioActividad';
import type { PuertoBitacora } from '../../compartido/bitacora/puertoBitacora';
import { useBitacora } from '../bitacora/ui/useBitacora';
import { PantallaBitacora } from '../bitacora/ui/PantallaBitacora';
import type { PuertoRealtime } from '../../compartido/realtime/puertoRealtime';
import type { PuertoSos } from '../sos/datos/puertoSos';
import { useCentroAlertas } from '../sos/ui/useCentroAlertas';
import { PantallaCentroAlertas, type InterruptorDeGuardia } from '../sos/ui/PantallaCentroAlertas';
import type { PuertoUbicacion } from '../ubicacion/datos/puertoUbicacion';
import { useUbicacion } from '../ubicacion/ui/useUbicacion';
import { PantallaUbicacion } from '../ubicacion/ui/PantallaUbicacion';
import { useAvisoDesconexion } from '../dispositivo/ui/useAvisoDesconexion';
import { BarraInferior, type DestinoFamiliar } from './BarraInferior';
import { aire } from '../diseno';
import { colores, espaciado, tipografia } from '../tema';

/**
 * Navegador del panel del familiar (tramo B, T4): panel ⇄ alta ⇄ red de
 * cuidadores (P8) ⇄ desvinculación del dispositivo (P9 · HU-012), y desde
 * T8 del `odd/tasks/rol-cuidador.md` también la red de CUIDADORES de la
 * cuenta (S3): el QR personal propio ⇠ «Mi QR para vincular cuidadores»,
 * el canje del QR de un familiar ⇠ «Escanear el QR de un familiar», la red
 * vinculada ⇠ «Mis cuidadores vinculados», la administración de
 * asignaciones de un perfil (S4) y la rutina del espacio cuidador (S7),
 * que el cuidador LEE y CREA pero nunca administra. Del lado de la
 * bitácora (T-front): la bitácora del día (P20 · HU-021/HU-022), el centro
 * de alertas SOS (P22 · HU-026), la ubicación del día (P23 · HU-027) y el
 * aviso de desconexión del dispositivo (P24 · HU-028). El regreso del alta
 * NO agrega el perfil nuevo a mano (S5): la pantalla del panel se remonta y
 * vuelve a pedirle la lista al servidor. Lo mismo pasa al volver del P9:
 * tras el 204 la desvinculación remonta el panel, que RECARGA y el estado
 * mostrado vuelve a "Pendiente de vincular" (RF-9.2). La red y la
 * desvinculación se montan AHÍ, con el perfil seleccionado desde la tarjeta
 * del panel; si se pierde la sesión, avisa al navegador raíz. Un 401 en
 * cualquiera de las vistas ayuda al navegador raíz (S12): cierra la sesión
 * del cuidador y vuelve al login, sin una lista vacía que mienta.
 */
export interface PropsFlujoPanelFamiliar {
  perfiles: PuertoPerfiles;
  /** P8: el puerto de la red de cuidadores (caregivers / invitations / primary). */
  red: PuertoRed;
  /** P18: el puerto de actividades (rutina, crear, editar y retirar suaves). */
  actividades: PuertoActividades;
  /** T8/S3: el puerto de la red de CUIDADORES de la cuenta (otro concepto). */
  redCuidadores: PuertoRedCuidadores;
  /** T8/S3: el visor de cámara del canje, atado en composición e inyectado. */
  visor: VisorQrFamiliar;
  /** P20: el puerto de la bitácora (leer las notas del día y escribir una). */
  bitacora: PuertoBitacora;
  /** P22: el puerto SOS del centro de alertas (leer la abierta y atender). */
  sos: PuertoSos;
  /** P23: el puerto de la ubicación (leer los puntos del día). */
  ubicacion: PuertoUbicacion;
  /** P22 · T1: el canal realtime con la MISMA sesión del cuidador (S3). */
  realtime: PuertoRealtime;
  /**
   * S5: el interruptor del modo guardia — vive en la raíz (`useGuardia`)
   * y se muestra en el centro de alertas. Sin él (tests del flujo) no se
   * dibuja ningún control de guardia.
   */
  guardia?: InterruptorDeGuardia;
  /**
   * P19 · S2: la sesión del cuidador. Sin ella (o sin id que cruzar contra
   * la red) no se dibuja NINGÚN control de decisión: el control ausente es
   * la salida conservadora, nunca un botón que el `403
   * NOT_TRUSTED_CAREGIVER` va a rechazar.
   */
  usuario?: UsuarioFamiliar;
  /** S12: limpia la bóveda del cuidador y vuelve al login. */
  alSesionVencida(): void | Promise<void>;
  /** P7/T3: el panel avisa qué perfil se quiere vincular; el navegador raíz abre el QR. */
  alEmitirQr?(perfil: PerfilSenior): void;
}

type Vista =
  | 'panel'
  | 'alta'
  | 'red'
  | 'desvincular'
  | 'actividades'
  | 'qrPropio'
  | 'canje'
  | 'redVinculada'
  | 'asignaciones'
  | 'rutinaAsignada'
  | 'bitacora'
  | 'alertas'
  | 'ubicacion';

/**
 * S1/S2: cada vista de sesión pertenece a UNO de los cuatro destinos de la
 * barra inferior. Los artboards lo dicen (hu-005 → Inicio, hu-013/hu-017 →
 * Rutina, hu-020 → Bitácora, hu-007/hu-008/hu-011/hu-012 → Familia); las
 * vistas que ningún artboard nombra se alinean con su bloque:
 * la ubicación del día (P23) va con la bitácora y las alertas, y el alta de
 * un perfil (P6) con el Inicio, de donde se abre.
 */
function destinoDeVista(vista: Vista): DestinoFamiliar {
  switch (vista) {
    case 'panel':
    case 'alta':
      return 'inicio';
    case 'actividades':
    case 'rutinaAsignada':
      return 'rutina';
    case 'bitacora':
    case 'alertas':
    case 'ubicacion':
      return 'bitacora';
    case 'red':
    case 'desvincular':
    case 'qrPropio':
    case 'canje':
    case 'redVinculada':
    case 'asignaciones':
      return 'familia';
  }
}

export function FlujoPanelFamiliar({
  perfiles,
  red,
  actividades,
  redCuidadores,
  visor,
  bitacora,
  sos,
  ubicacion,
  realtime,
  guardia,
  usuario,
  alSesionVencida,
  alEmitirQr,
}: PropsFlujoPanelFamiliar): ReactElement | null {
  const [vista, setVista] = useState<Vista>('panel');
  /**
   * S1/S2: el adulto mayor sobre el que navega la barra. Se fija al abrir
   * cualquier tarjeta del panel: sin él, Rutina y Bitácora no tienen de quién
   * hablar y la barra vuelve al Inicio en vez de inventar un perfil.
   */
  const [perfilActivo, setPerfilActivo] = useState<PerfilSenior | null>(null);
  /**
   * S12: el 401 de cualquiera de las vistas apaga el flujo ENTERO —barra
   * incluida— y no deja media pantalla mintiendo mientras el navegador raíz
   * limpia la bóveda y va al login.
   */
  const [sesionVencida, setSesionVencida] = useState(false);
  const salidaVencida = useRef(alSesionVencida);

  useEffect(() => {
    salidaVencida.current = alSesionVencida;
  });

  const avisarSesionVencida = useCallback((): void | Promise<void> => {
    setSesionVencida(true);
    return salidaVencida.current();
  }, []);

  const [perfilEnRed, setPerfilEnRed] = useState<PerfilSenior | null>(null);
  const [perfilADesvincular, setPerfilADesvincular] = useState<PerfilSenior | null>(null);
  const [perfilEnRutina, setPerfilEnRutina] = useState<PerfilSenior | null>(null);
  /** P20: el perfil cuya bitácora del día se está leyendo y escribiendo. */
  const [perfilEnBitacora, setPerfilEnBitacora] = useState<PerfilSenior | null>(null);
  /** P22: el perfil cuyo centro de alertas se está mirando y atendiendo. */
  const [perfilEnAlertas, setPerfilEnAlertas] = useState<PerfilSenior | null>(null);
  /** P23: el perfil cuya ubicación del día se está mirando. */
  const [perfilEnUbicacion, setPerfilEnUbicacion] = useState<PerfilSenior | null>(null);
  const [actividadAEditar, setActividadAEditar] = useState<Actividad | null>(null);
  /** Forzar remount de la rutina tras crear/editar para que recargue del servidor. */
  const [rutinaKey, setRutinaKey] = useState(0);
  /** T8/S4: el perfil cuya administración de asignaciones está abierta. */
  const [perfilEnAsignaciones, setPerfilEnAsignaciones] = useState<{
    id: string;
    fullName: string;
  } | null>(null);
  /** T8/S7: la asignación del espacio cuidador cuya rutina está abierta. */
  const [asignacionEnRutina, setAsignacionEnRutina] = useState<AsignacionEnEspacioCuidador | null>(null);

  if (sesionVencida) {
    // S12: el flujo se apaga completo; el navegador raíz va al login.
    return null;
  }

  /**
   * S1/S2: el contenedor de las vistas de sesión. La barra inferior se monta
   * UNA vez acá —no dentro de cada pantalla— y el destino activo sale de la
   * vista que se está mostrando.
   */
  const marco = (vistaDeSesion: ReactElement): ReactElement => (
    <View style={estilosIntermedios.marco}>
      <View style={estilosIntermedios.contenido}>{vistaDeSesion}</View>
      <BarraInferior activo={destinoDeVista(vista)} alElegir={alElegirDestino} />
    </View>
  );

  /**
   * S2: la barra cambia de vista sin salir del manejo por estados. Inicio
   * vuelve al panel (que REMONTA y recarga del servidor) y Familia abre la red
   * de la cuenta; Rutina y Bitácora hablan del adulto mayor elegido, así que
   * sin uno elegido vuelven al panel en vez de inventar un perfil.
   */
  function alElegirDestino(destino: DestinoFamiliar): void {
    if (destino === 'inicio') {
      setVista('panel');
      return;
    }
    if (destino === 'familia') {
      if (destinoDeVista(vista) !== 'familia') {
        setVista('redVinculada');
      }
      return;
    }
    if (destino === 'rutina') {
      if (vista === 'actividades' || vista === 'rutinaAsignada') {
        return;
      }
      if (perfilActivo === null) {
        setVista('panel');
        return;
      }
      setPerfilEnRutina(perfilActivo);
      setActividadAEditar(null);
      setVista('actividades');
      return;
    }
    if (vista === 'bitacora') {
      return;
    }
    if (perfilActivo === null) {
      setVista('panel');
      return;
    }
    setPerfilEnBitacora(perfilActivo);
    setVista('bitacora');
  }

  if (vista === 'alta') {
    return marco(
      <AltaQueCrea
        perfiles={perfiles}
        alSesionVencida={avisarSesionVencida}
        alRegresar={() => setVista('panel')}
      />,
    );
  }

  if (vista === 'red' && perfilEnRed !== null) {
    return marco(
      <RedQueMira
        senior={perfilEnRed}
        red={red}
        alSesionVencida={avisarSesionVencida}
        alRegresar={() => {
          setPerfilEnRed(null);
          setVista('panel');
        }}
      />,
    );
  }

  if (vista === 'actividades' && perfilEnRutina !== null) {
    if (actividadAEditar !== null) {
      return marco(
        <FormularioQueEdita
          senior={perfilEnRutina}
          actividad={actividadAEditar}
          actividades={actividades}
          alSesionVencida={avisarSesionVencida}
          alGuardado={() => {
            // El regreso al listado lo REMONTA y recarga del servidor.
            setActividadAEditar(null);
            setRutinaKey(k => k + 1);
          }}
          alRegresar={() => setActividadAEditar(null)}
        />,
      );
    }
    return marco(
      <RutinaQueLista
        key={rutinaKey}
        senior={perfilEnRutina}
        actividades={actividades}
        red={red}
        usuario={usuario}
        alSesionVencida={avisarSesionVencida}
        alCrear={() => setActividadAEditar(ACTIVIDAD_VACIA)}
        alEditar={setActividadAEditar}
        alRegresar={() => {
          setPerfilEnRutina(null);
          setVista('panel');
        }}
      />,
    );
  }

  if (vista === 'bitacora' && perfilEnBitacora !== null) {
    return marco(
      <BitacoraQueEscribe
        senior={perfilEnBitacora}
        bitacora={bitacora}
        alSesionVencida={avisarSesionVencida}
        alRegresar={() => {
          setPerfilEnBitacora(null);
          setVista('panel');
        }}
      />,
    );
  }

  if (vista === 'alertas' && perfilEnAlertas !== null) {
    return marco(
      <AlertasQueVigilan
        senior={perfilEnAlertas}
        sos={sos}
        realtime={realtime}
        {...(guardia === undefined ? {} : { guardia })}
        alSesionVencida={avisarSesionVencida}
        alRegresar={() => {
          setPerfilEnAlertas(null);
          setVista('panel');
        }}
      />,
    );
  }

  if (vista === 'ubicacion' && perfilEnUbicacion !== null) {
    return marco(
      <UbicacionQueMira
        senior={perfilEnUbicacion}
        ubicacion={ubicacion}
        alSesionVencida={avisarSesionVencida}
        alRegresar={() => {
          setPerfilEnUbicacion(null);
          setVista('panel');
        }}
      />,
    );
  }

  if (vista === 'desvincular' && perfilADesvincular !== null) {
    return marco(
      <DesvinculacionQueConfirma
        senior={perfilADesvincular}
        perfiles={perfiles}
        red={red}
        alSesionVencida={avisarSesionVencida}
        alRegresar={() => {
          setPerfilADesvincular(null);
          setVista('panel');
        }}
      />,
    );
  }

  if (vista === 'qrPropio') {
    return marco(
      <QrPropioQueMuestra
        redCuidadores={redCuidadores}
        alSesionVencida={avisarSesionVencida}
        alRegresar={() => setVista('panel')}
      />,
    );
  }

  if (vista === 'canje') {
    return marco(
      <CanjeQueVincula
        redCuidadores={redCuidadores}
        visor={visor}
        alSesionVencida={avisarSesionVencida}
        // La salida del éxito vuelve al panel: se REMONTA y recarga del servidor.
        alRegresar={() => setVista('panel')}
      />,
    );
  }

  if (vista === 'redVinculada') {
    return marco(
      <RedVinculadaQueLista
        redCuidadores={redCuidadores}
        alSesionVencida={avisarSesionVencida}
        alRegresar={() => setVista('panel')}
      />,
    );
  }

  if (vista === 'asignaciones' && perfilEnAsignaciones !== null) {
    return marco(
      <AsignacionesQueAdministra
        perfil={perfilEnAsignaciones}
        redCuidadores={redCuidadores}
        alSesionVencida={avisarSesionVencida}
        alRegresar={() => {
          setPerfilEnAsignaciones(null);
          setVista('panel');
        }}
      />,
    );
  }

  if (vista === 'rutinaAsignada' && asignacionEnRutina !== null) {
    return marco(
      <RutinaAsignadaQueLee
        asignacion={asignacionEnRutina}
        perfiles={perfiles}
        actividades={actividades}
        alSesionVencida={avisarSesionVencida}
        alRegresar={() => {
          setAsignacionEnRutina(null);
          setVista('panel');
        }}
      />,
    );
  }

  return marco(
    <PanelQueLista
      perfiles={perfiles}
      redCuidadores={redCuidadores}
      realtime={realtime}
      alSesionVencida={avisarSesionVencida}
      alCrearPerfil={() => setVista('alta')}
      {...(alEmitirQr === undefined ? {} : { alEmitirQr })}
      // S1/S2: abrir la tarjeta de un adulto mayor lo deja como el elegido:
      // es el perfil sobre el que navegan Rutina y Bitácora en la barra.
      alVerRed={perfil => {
        setPerfilActivo(perfil);
        setPerfilEnRed(perfil);
        setVista('red');
      }}
      alDesvincularDispositivo={perfil => {
        setPerfilActivo(perfil);
        setPerfilADesvincular(perfil);
        setVista('desvincular');
      }}
      alAbrirRutina={perfil => {
        setPerfilActivo(perfil);
        setPerfilEnRutina(perfil);
        setActividadAEditar(null);
        setVista('actividades');
      }}
      alVerBitacora={perfil => {
        setPerfilActivo(perfil);
        setPerfilEnBitacora(perfil);
        setVista('bitacora');
      }}
      alAbrirAlertas={perfil => {
        setPerfilActivo(perfil);
        setPerfilEnAlertas(perfil);
        setVista('alertas');
      }}
      alVerUbicacion={perfil => {
        setPerfilActivo(perfil);
        setPerfilEnUbicacion(perfil);
        setVista('ubicacion');
      }}
      // T8/S3: las tres entradas del bloque global de red de la cuenta.
      alVerMiQr={() => setVista('qrPropio')}
      alEscanearQrFamiliar={() => setVista('canje')}
      alVerRedVinculada={() => setVista('redVinculada')}
      // T8/S4: la administración de asignaciones es del FAMILIAR, por tarjeta.
      alVerAsignaciones={perfil => {
        setPerfilEnAsignaciones(perfil);
        setVista('asignaciones');
      }}
      // T8/S7: la rutina del cuidador asignado, desde SU tarjeta del espacio cuidador.
      alVerRutinaAsignada={asignacion => {
        setAsignacionEnRutina(asignacion);
        setVista('rutinaAsignada');
      }}
    />,
  );
}

/** El centinela del modo crear: no es una actividad; abre el vacío (P17a). */
const ACTIVIDAD_VACIA: Actividad = {
  id: '',
  seniorId: '',
  title: '',
  scheduledAt: '',
  timezone: '',
  status: 'PENDING_APPROVAL',
  createdBy: '',
  createdAt: '',
  updatedAt: '',
};

/**
 * S2: la etiqueta de confianza la dice el SERVIDOR — `GET …/caregivers`
 * trae el `role` de cada vínculo — y se cruza con el id de la propia
 * sesión. Sin campo nuevo, sin endpoint nuevo y sin regla inventada acá:
 * la misma etiqueta que HU-005 declaró informativa es la que autoriza
 * decidir. Antes de saberlo, y si la red no se pudo leer, devuelve falso:
 * un control oculto de más se recupera recargando; un botón que el
 * contrato rechaza con `403 NOT_TRUSTED_CAREGIVER` mentiría al usuario.
 */
function useEsElPrincipal(
  seniorId: string,
  usuarioId: string | null,
  red: PuertoRed,
): boolean {
  const [esElPrincipal, setEsElPrincipal] = useState(false);
  useEffect(() => {
    let vivo = true;
    if (usuarioId === null) {
      setEsElPrincipal(false);
      return () => {
        vivo = false;
      };
    }
    red
      .listarCuidadores(seniorId)
      .then(cuidadores => {
        if (vivo) {
          setEsElPrincipal(cuidadores.some(c => c.id === usuarioId && c.role === 'OWNER'));
        }
      })
      .catch(() => {
        if (vivo) {
          setEsElPrincipal(false);
        }
      });
    return () => {
      vivo = false;
    };
  }, [seniorId, usuarioId, red]);
  return esElPrincipal;
}

interface PropsRutinaQueLista {
  senior: PerfilSenior;
  actividades: PuertoActividades;
  red: PuertoRed;
  usuario?: UsuarioFamiliar | undefined;
  alSesionVencida(): void | Promise<void>;
  alCrear(): void;
  alEditar(actividad: Actividad): void;
  /** El regreso al panel REMONTA el navegador: el estado del servidor manda. */
  alRegresar(): void;
}

function RutinaQueLista({
  senior,
  actividades,
  red,
  usuario,
  alSesionVencida,
  alCrear,
  alEditar,
  alRegresar,
}: PropsRutinaQueLista): ReactElement | null {
  const { estado, recargar, retirar, decidir } = useActividades({
    seniorId: senior.id,
    actividades,
    alSesionVencida,
  });
  // P19 · S2: quién puede decidir lo dice la red del perfil cruzada con la
  // sesión — no una etiqueta local ni una regla del cliente.
  const puedeDecidir = useEsElPrincipal(senior.id, usuario?.id ?? null, red);

  if (estado.tipo === 'sesionVencida') {
    // S12: el navegador raíz limpia la bóveda y va al login.
    return null;
  }

  return (
    <PantallaActividades
      nombreSenior={senior.fullName}
      estado={estado}
      alReintentar={recargar}
      alRegresar={alRegresar}
      alCrear={alCrear}
      alEditar={alEditar}
      alRetirarConfirmado={retirar}
      {...(puedeDecidir ? { puedeDecidir: true, alDecidir: decidir } : {})}
    />
  );
}

interface PropsBitacoraQueEscribe {
  senior: PerfilSenior;
  bitacora: PuertoBitacora;
  alSesionVencida(): void | Promise<void>;
  /** El regreso al panel REMONTA el navegador: el estado del servidor manda. */
  alRegresar(): void;
}

function BitacoraQueEscribe({
  senior,
  bitacora,
  alSesionVencida,
  alRegresar,
}: PropsBitacoraQueEscribe): ReactElement | null {
  const {
    estado,
    borrador,
    enviando,
    cambiarBorrador,
    recargar,
    retrocederDia,
    avanzarDia,
    enviarNota,
    estadoAvance,
    alcance,
    cambiarAlcance,
    reintentarAvance,
  } = useBitacora({
    seniorId: senior.id,
    bitacora,
    alSesionVencida,
  });

  if (estado.tipo === 'sesionVencida') {
    // S12: el navegador raíz limpia la bóveda y va al login.
    return null;
  }

  return (
    <PantallaBitacora
      nombreSenior={senior.fullName}
      // RG-5: la hora de cada nota se muestra en la zona del PERFIL, que es
      // la que el servidor usó para resolver el día — nunca la del teléfono.
      zonaDelPerfil={senior.timezone}
      estado={estado}
      alReintentar={recargar}
      alRegresar={alRegresar}
      alRetrocederDia={retrocederDia}
      alAvanzarDia={avanzarDia}
      // R3-001: el borrador es del gancho; la pantalla sólo lo pinta y avisa.
      borrador={borrador}
      enviando={enviando}
      alCambiarBorrador={cambiarBorrador}
      alEnviarNota={() => enviarNota()}
      // S8: la tarjeta de avance vive acá, en el panel del familiar, con las
      // cuatro cifras del servidor y los tres alcances del enumerado.
      estadoAvance={estadoAvance}
      alcance={alcance}
      alCambiarAlcance={cambiarAlcance}
      alReintentarAvance={reintentarAvance}
    />
  );
}

interface PropsAlertasQueVigilan {
  senior: PerfilSenior;
  sos: PuertoSos;
  realtime: PuertoRealtime;
  /** S5: el interruptor del modo guardia, traído desde la raíz. */
  guardia?: InterruptorDeGuardia | undefined;
  alSesionVencida(): void | Promise<void>;
  /** El regreso al panel REMONTA el navegador: el estado del servidor manda. */
  alRegresar(): void;
}

function AlertasQueVigilan({
  senior,
  sos,
  realtime,
  guardia,
  alSesionVencida,
  alRegresar,
}: PropsAlertasQueVigilan): ReactElement | null {
  const { estado, estadoCanal, recargar, atender } = useCentroAlertas({
    seniorId: senior.id,
    sos,
    realtime,
    alSesionVencida,
  });

  if (estado.tipo === 'sesionVencida') {
    // S12: el navegador raíz limpia la bóveda y va al login.
    return null;
  }

  return (
    <PantallaCentroAlertas
      nombreSenior={senior.fullName}
      // RG-5: la hora de la alerta se muestra en la zona del PERFIL.
      zonaDelPerfil={senior.timezone}
      estado={estado}
      estadoCanal={estadoCanal}
      {...(guardia === undefined ? {} : { guardia })}
      alRecargar={recargar}
      alAtender={atender}
      alRegresar={alRegresar}
    />
  );
}

interface PropsUbicacionQueMira {
  senior: PerfilSenior;
  ubicacion: PuertoUbicacion;
  alSesionVencida(): void | Promise<void>;
  /** El regreso al panel REMONTA el navegador: el estado del servidor manda. */
  alRegresar(): void;
}

function UbicacionQueMira({
  senior,
  ubicacion,
  alSesionVencida,
  alRegresar,
}: PropsUbicacionQueMira): ReactElement | null {
  const { estado, recargar, retrocederDia, avanzarDia } = useUbicacion({
    seniorId: senior.id,
    ubicacion,
    alSesionVencida,
  });

  if (estado.tipo === 'sesionVencida') {
    // S12: el navegador raíz limpia la bóveda y va al login.
    return null;
  }

  return (
    <PantallaUbicacion
      nombreSenior={senior.fullName}
      // RG-5: la hora del punto se muestra en la zona del PERFIL, la misma
      // que el servidor usó para resolver el día — nunca la del teléfono.
      zonaDelPerfil={senior.timezone}
      estado={estado}
      alReintentar={recargar}
      alRegresar={alRegresar}
      alRetrocederDia={retrocederDia}
      alAvanzarDia={avanzarDia}
    />
  );
}

interface PropsFormularioQueEdita {
  senior: PerfilSenior;
  /** El centinela ACTIVIDAD_VACIA manda el modo crear; actividad real, editar. */
  actividad: Actividad;
  actividades: PuertoActividades;
  alSesionVencida(): void | Promise<void>;
  alGuardado(sobre: SobreDeActividad): void | Promise<void>;
  alRegresar(): void;
}

function FormularioQueEdita({
  senior,
  actividad,
  actividades,
  alSesionVencida,
  alGuardado,
  alRegresar,
}: PropsFormularioQueEdita): ReactElement | null {
  const puertos: PuertosFormularioActividad =
    actividad.id === ''
      ? {
          modo: 'crear',
          seniorId: senior.id,
          crear: actividades.crear,
          alGuardado,
          alSesionVencida,
        }
      : {
          modo: 'editar',
          seniorId: senior.id,
          actividad,
          editar: (seniorIdDePaso, activityId, parche) =>
            actividades.editar(seniorIdDePaso, activityId, parche),
          alGuardado,
          alSesionVencida,
        };
  const { estado, formulario, enviar, ...cambios } = useFormularioActividad(puertos);

  if (estado.tipo === 'sesionVencida') {
    // S12: el navegador raíz limpia la bóveda y va al login.
    return null;
  }

  return (
    <PantallaFormularioActividad
      modo={puertos.modo}
      nombreSenior={senior.fullName}
      zonaSenior={senior.timezone}
      estado={estado}
      formulario={formulario}
      {...cambios}
      alEnviar={enviar}
      alRegresar={alRegresar}
    />
  );
}

interface PropsPanelQueLista {
  perfiles: PuertoPerfiles;
  /** T8/S3: el puerto de la red de CUIDADORES: alimenta el espacio cuidador. */
  redCuidadores: PuertoRedCuidadores;
  /** P24 · T1: el canal realtime que trae el aviso de desconexión (HU-028). */
  realtime: PuertoRealtime;
  alSesionVencida(): void | Promise<void>;
  alCrearPerfil(): void;
  alEmitirQr?(perfil: PerfilSenior): void;
  /**
   * P9 · HU-012: la tarjeta del panel avisa qué perfil quiere desvincular su
   * dispositivo; la vista del P9 ya vive acá dentro del flujo del panel.
   */
  alDesvincularDispositivo(perfil: PerfilSenior): void;
  alVerRed(perfil: PerfilSenior): void;
  /** P18: la tarjeta abre la rutina del día (HU-016/HU-018). */
  alAbrirRutina(perfil: PerfilSenior): void;
  /** P20: la tarjeta abre la bitácora del día (HU-021/HU-022). */
  alVerBitacora?(perfil: PerfilSenior): void;
  /** P22: la tarjeta abre el centro de alertas SOS (HU-026). */
  alAbrirAlertas?(perfil: PerfilSenior): void;
  /** P23: la tarjeta abre la ubicación del día (HU-027). */
  alVerUbicacion?(perfil: PerfilSenior): void;
  /** T8/S3: el bloque global de red abre el QR personal de la cuenta. */
  alVerMiQr(): void;
  /** T8/S3: el bloque global de red abre el canje del QR de un familiar. */
  alEscanearQrFamiliar(): void;
  /** T8/S3: el bloque global de red abre la red vinculada de la cuenta. */
  alVerRedVinculada(): void;
  /** T8/S4: la tarjeta del espacio FAMILIAR abre la administración de asignaciones. */
  alVerAsignaciones(perfil: { id: string; fullName: string }): void;
  /** T8/S7: la tarjeta del espacio CUIDADOR abre la rutina asignada (sólo leer/crear). */
  alVerRutinaAsignada(asignacion: AsignacionEnEspacioCuidador): void;
}

function PanelQueLista({
  perfiles,
  redCuidadores,
  realtime,
  alSesionVencida,
  alCrearPerfil,
  alEmitirQr,
  alDesvincularDispositivo,
  alVerRed,
  alAbrirRutina,
  alVerBitacora,
  alAbrirAlertas,
  alVerUbicacion,
  alVerMiQr,
  alEscanearQrFamiliar,
  alVerRedVinculada,
  alVerAsignaciones,
  alVerRutinaAsignada,
}: PropsPanelQueLista): ReactElement | null {
  const { estado, estadoCuidador, recargar, recargarEspacioCuidador, refrescarPerfil } = usePanelPerfiles({
    listar: perfiles.listar,
    obtener: perfiles.obtener,
    // T8/S1: el espacio cuidador lee SU endpoint del puerto de la red de cuidadores.
    listarEspacioCuidador: redCuidadores.listarEspacioCuidador,
    alSesionVencida,
  });
  // P24 · T1: el aviso de desconexión vive con el panel — el servidor
  // decide la regla y este gancho sólo guarda lo que llega (S1) y lo que
  // el familiar todavía no descartó (S3). El canal caído se dice y no es
  // un error del panel (S4).
  const aviso = useAvisoDesconexion(realtime);

  if (estado.tipo === 'sesionVencida' || estadoCuidador.tipo === 'sesionVencida') {
    // S12: nada de una lista vacía que mienta; el navegador raíz va al login.
    return null;
  }

  return (
    <PantallaPanelFamiliar
      estado={estado}
      estadoCuidador={estadoCuidador}
      avisoDesconexion={{
        avisos: aviso.avisos,
        estadoCanal: aviso.estadoCanal,
        alDescartar: aviso.descartar,
      }}
      alCerrarSesion={alSesionVencida}
      alReintentar={recargar}
      alReintentarCuidador={recargarEspacioCuidador}
      alRefrescarPerfil={refrescarPerfil}
      alCrearPerfil={alCrearPerfil}
      {...(alEmitirQr === undefined ? {} : { alEmitirQr })}
      {...(alDesvincularDispositivo === undefined ? {} : { alDesvincularDispositivo })}
      alVerRed={alVerRed}
      {...(alAbrirRutina === undefined ? {} : { alAbrirRutina })}
      {...(alVerBitacora === undefined ? {} : { alVerBitacora })}
      {...(alAbrirAlertas === undefined ? {} : { alAbrirAlertas })}
      {...(alVerUbicacion === undefined ? {} : { alVerUbicacion })}
      alVerAsignaciones={alVerAsignaciones}
      alVerRutinaAsignada={alVerRutinaAsignada}
      alVerMiQr={alVerMiQr}
      alEscanearQrFamiliar={alEscanearQrFamiliar}
      alVerRedVinculada={alVerRedVinculada}
    />
  );
}

interface PropsAltaQueCrea {
  perfiles: PuertoPerfiles;
  alSesionVencida(): void | Promise<void>;
  alRegresar(): void;
}

function AltaQueCrea({ perfiles, alSesionVencida, alRegresar }: PropsAltaQueCrea): ReactElement | null {
  const { estado, formulario, cambiarNombre, cambiarContactoNombre, cambiarContactoTelefono, cambiarBorrador, elegirZona, elegirGrupo, agregar, quitar, enviar } =
    useAltaPerfil({
      crear: perfiles.crear,
      alCreadoElPerfil: () => {
        // S5: el regreso remonta el panel, que RECARGA contra el servidor.
        alRegresar();
      },
      alSesionVencida,
    });

  if (estado.tipo === 'sesionVencida') {
    return null;
  }
  if (estado.tipo === 'exito') {
    return null;
  }

  return (
    <PantallaAltaPerfil
      estado={estado}
      formulario={formulario}
      alCambiarNombre={cambiarNombre}
      alCambiarBorrador={cambiarBorrador}
      alAgregar={agregar}
      alQuitar={quitar}
      alCambiarContactoNombre={cambiarContactoNombre}
      alCambiarContactoTelefono={cambiarContactoTelefono}
      alElegirZona={elegirZona}
      alElegirGrupo={elegirGrupo}
      alCrear={enviar}
    />
  );
}

interface PropsRedQueMira {
  senior: PerfilSenior;
  red: PuertoRed;
  alSesionVencida(): void | Promise<void>;
  alRegresar(): void;
}

function RedQueMira({ senior, red, alSesionVencida, alRegresar }: PropsRedQueMira): ReactElement | null {
  const { estado, recargar, asignarPrincipal, desvincular } = useRedCuidadores({
    seniorId: senior.id,
    red,
    alSesionVencida,
  });

  if (estado.tipo === 'sesionVencida') {
    // S12: el navegador raíz limpia la bóveda y va al login.
    return null;
  }

  return (
    <PantallaRedCuidadores
      senior={senior}
      estado={estado}
      alReintentar={recargar}
      alRegresar={alRegresar}
      alAsignarPrincipal={asignarPrincipal}
      alDesvincular={desvincular}
    />
  );
}

interface PropsDesvinculacionQueConfirma {
  senior: PerfilSenior;
  perfiles: PuertoPerfiles;
  red: PuertoRed;
  alSesionVencida(): void | Promise<void>;
  /**
   * P9b · RF-9.2: tras el 204 el gancho avisa a la vista y acá vuelve el
   * navegador al panel; se REMONTA y el estado del servidor manda.
   */
  alRegresar(): void;
}

function DesvinculacionQueConfirma({
  senior,
  perfiles,
  red,
  alSesionVencida,
  alRegresar,
}: PropsDesvinculacionQueConfirma): ReactElement | null {
  const { estado, reintentar, desvincular, transferirA } = useDesvinculacionDispositivo({
    seniorId: senior.id,
    perfiles,
    red,
    alSesionVencida,
    // P9b · RF-9.2: al 204 la desvinculación remonta el panel refrescando.
    alDesvinculacionExitosa: alRegresar,
  });

  if (estado.tipo === 'sesionVencida') {
    // S12: el navegador raíz limpia la bóveda y va al login.
    return null;
  }

  return (
    <PantallaDesvinculacionDispositivo
      senior={senior}
      estado={estado}
      alReintentar={reintentar}
      alDesvincular={desvincular}
      alTransferirA={transferirA}
    />
  );
}

// ---------------------------------------------------------------------------
// T8/S3: las tres vistas de la red de CUIDADORES de la cuenta. El puerto y
// el visor ya llegaron atados desde composición; acá sólo se inyectan.
// ---------------------------------------------------------------------------

interface PropsQrPropioQueMuestra {
  redCuidadores: PuertoRedCuidadores;
  alSesionVencida(): void | Promise<void>;
  alRegresar(): void;
}

function QrPropioQueMuestra({
  redCuidadores,
  alSesionVencida,
  alRegresar,
}: PropsQrPropioQueMuestra): ReactElement {
  const { estado, emitir } = useQrPropio({ red: redCuidadores, alSesionVencida });

  return <PantallaQrPropio estado={estado} alRegenerar={emitir} alRegresar={alRegresar} />;
}

interface PropsCanjeQueVincula {
  redCuidadores: PuertoRedCuidadores;
  visor: VisorQrFamiliar;
  alSesionVencida(): void | Promise<void>;
  alRegresar(): void;
}

function CanjeQueVincula({
  redCuidadores,
  visor,
  alSesionVencida,
  alRegresar,
}: PropsCanjeQueVincula): ReactElement {
  const { estado, aceptarConsentimiento, cancelarConsentimiento, reintentar } = useCanjeQrFamiliar({
    red: redCuidadores,
    visor,
    alSesionVencida,
  });

  return (
    <PantallaCanjeQrFamiliar
      estado={estado}
      visor={visor}
      alAceptarConsentimiento={aceptarConsentimiento}
      alCancelarConsentimiento={cancelarConsentimiento}
      alReintentar={reintentar}
      alRegresar={alRegresar}
    />
  );
}

interface PropsRedVinculadaQueLista {
  redCuidadores: PuertoRedCuidadores;
  alSesionVencida(): void | Promise<void>;
  alRegresar(): void;
}

function RedVinculadaQueLista({
  redCuidadores,
  alSesionVencida,
  alRegresar,
}: PropsRedVinculadaQueLista): ReactElement {
  const { estado, recargar, desvincular } = useRedVinculada({
    red: redCuidadores,
    alSesionVencida,
  });

  return (
    <PantallaRedVinculada
      estado={estado}
      alReintentar={recargar}
      alRegresar={alRegresar}
      alDesvincular={desvincular}
    />
  );
}

interface PropsAsignacionesQueAdministra {
  perfil: { id: string; fullName: string };
  redCuidadores: PuertoRedCuidadores;
  alSesionVencida(): void | Promise<void>;
  alRegresar(): void;
}

/** T8/S4: la administración de asignaciones es del FAMILIAR; la pantalla monta SU gancho. */
function AsignacionesQueAdministra({
  perfil,
  redCuidadores,
  alSesionVencida,
  alRegresar,
}: PropsAsignacionesQueAdministra): ReactElement {
  return (
    <PantallaAsignaciones
      perfil={perfil}
      red={redCuidadores}
      alVolver={alRegresar}
      alSesionVencida={alSesionVencida}
    />
  );
}

// ---------------------------------------------------------------------------
// T8/S7: la rutina del cuidador asignado. La asignación NO trae timezone y
// el formulario de creación la necesita, así que esta vista primero pide el
// perfil (`perfiles.obtener(seniorId)`, con SU carga y SU error) y después
// monta la MISMA pantalla de rutina SIN `alEditar` ni `alRetirarConfirmado`
// — el cuidador crea (queda pendiente de aprobación) y lee, pero no
// administra. Tampoco recibe la decisión (S7: no decide; la decisión es del
// familiar, S2), así que la tarjeta pendiente no ofrece decidir. La rutina
// del espacio familiar sigue pasando todos los actos.
// ---------------------------------------------------------------------------

interface PropsRutinaAsignadaQueLee {
  asignacion: AsignacionEnEspacioCuidador;
  perfiles: PuertoPerfiles;
  actividades: PuertoActividades;
  alSesionVencida(): void | Promise<void>;
  alRegresar(): void;
}

type EstadoPerfilAsignado =
  | { tipo: 'cargando' }
  | { tipo: 'exito'; perfil: PerfilSenior }
  | { tipo: 'error'; mensaje: string }
  | { tipo: 'sesionVencida' };

/** RG-2: el mensaje del sobre del contrato; el resto es el del transporte. */
function mensajeDePerfil(error: unknown): string {
  if (error instanceof ErrorDelContrato) {
    return error.message;
  }
  return error instanceof ErrorSinConexion ? error.message : 'sin conexión';
}

function RutinaAsignadaQueLee({
  asignacion,
  perfiles,
  actividades,
  alSesionVencida,
  alRegresar,
}: PropsRutinaAsignadaQueLee): ReactElement | null {
  const [estado, setEstado] = useState<EstadoPerfilAsignado>({ tipo: 'cargando' });
  const [intento, setIntento] = useState(0);
  const vivo = useRef(true);
  // La salida al navegador va en ref: una función nueva en cada render no
  // debe re-disparar la carga (mismo criterio de useAsignaciones).
  const salidaVencida = useRef(alSesionVencida);

  useEffect(() => {
    salidaVencida.current = alSesionVencida;
  });

  useEffect(() => {
    return () => {
      vivo.current = false;
    };
  }, []);

  useEffect(() => {
    let vigente = true;
    setEstado({ tipo: 'cargando' });
    perfiles
      .obtener(asignacion.seniorId)
      .then(perfil => {
        if (vivo.current && vigente) {
          setEstado({ tipo: 'exito', perfil });
        }
      })
      .catch((error: unknown) => {
        if (!vivo.current || !vigente) {
          return;
        }
        if (error instanceof ErrorDelContrato && error.estado === 401) {
          // S12: el navegador cierra la sesión; nada de una rutina que mienta.
          salidaVencida.current();
          setEstado({ tipo: 'sesionVencida' });
          return;
        }
        setEstado({ tipo: 'error', mensaje: mensajeDePerfil(error) });
      });
    return () => {
      vigente = false;
    };
  }, [asignacion.seniorId, perfiles, intento]);

  if (estado.tipo === 'sesionVencida') {
    return null;
  }

  if (estado.tipo === 'cargando') {
    return (
      <View style={estilosIntermedios.centro}>
        <Text style={estilosIntermedios.estado} allowFontScaling>
          {`Mirando la rutina de ${asignacion.fullName}...`}
        </Text>
        <Pressable
          style={estilosIntermedios.botonSecundario}
          accessibilityRole="button"
          accessibilityLabel="Volver"
          accessibilityHint="Regresa al panel del familiar"
          onPress={alRegresar}
        >
          <Text style={estilosIntermedios.textoTinta} allowFontScaling>
            Volver
          </Text>
        </Pressable>
      </View>
    );
  }

  if (estado.tipo === 'error') {
    return (
      <View style={estilosIntermedios.centro}>
        <Text
          style={[estilosIntermedios.estado, estilosIntermedios.textoAviso]}
          accessibilityRole="alert"
          allowFontScaling
        >
          {estado.mensaje}
        </Text>
        <Pressable
          style={estilosIntermedios.botonPrincipal}
          accessibilityRole="button"
          accessibilityLabel="Volver a intentar"
          accessibilityHint="Vuelve a pedir el perfil del adulto mayor al servidor"
          onPress={() => setIntento(intentoAnterior => intentoAnterior + 1)}
        >
          <Text style={estilosIntermedios.textoFondo} allowFontScaling>
            Volver a intentar
          </Text>
        </Pressable>
        <Pressable
          style={estilosIntermedios.botonSecundario}
          accessibilityRole="button"
          accessibilityLabel="Volver"
          accessibilityHint="Regresa al panel del familiar"
          onPress={alRegresar}
        >
          <Text style={estilosIntermedios.textoTinta} allowFontScaling>
            Volver
          </Text>
        </Pressable>
      </View>
    );
  }

  return (
    <RutinaAsignadaCargada
      perfil={estado.perfil}
      actividades={actividades}
      alSesionVencida={alSesionVencida}
      alRegresar={alRegresar}
    />
  );
}

interface PropsRutinaAsignadaCargada {
  perfil: PerfilSenior;
  actividades: PuertoActividades;
  alSesionVencida(): void | Promise<void>;
  alRegresar(): void;
}

function RutinaAsignadaCargada({
  perfil,
  actividades,
  alSesionVencida,
  alRegresar,
}: PropsRutinaAsignadaCargada): ReactElement {
  const [enFormulario, setEnFormulario] = useState(false);

  if (enFormulario) {
    // Sólo crear (ACTIVIDAD_VACIA): el cuidador nunca edita ni retira (S7).
    return (
      <FormularioQueEdita
        senior={perfil}
        actividad={ACTIVIDAD_VACIA}
        actividades={actividades}
        alSesionVencida={alSesionVencida}
        alGuardado={() => {
          // El regreso al listado lo REMONTA: la rutina se recarga del servidor.
          setEnFormulario(false);
        }}
        alRegresar={() => setEnFormulario(false)}
      />
    );
  }

  return (
    <RutinaAsignadaQueLista
      senior={perfil}
      actividades={actividades}
      alSesionVencida={alSesionVencida}
      alCrear={() => setEnFormulario(true)}
      alRegresar={alRegresar}
    />
  );
}

interface PropsRutinaAsignadaQueLista {
  senior: PerfilSenior;
  actividades: PuertoActividades;
  alSesionVencida(): void | Promise<void>;
  alCrear(): void;
  alRegresar(): void;
}

/** La MISMA pantalla de rutina, SIN los actos de administración (S7). */
function RutinaAsignadaQueLista({
  senior,
  actividades,
  alSesionVencida,
  alCrear,
  alRegresar,
}: PropsRutinaAsignadaQueLista): ReactElement | null {
  const { estado, recargar } = useActividades({
    seniorId: senior.id,
    actividades,
    alSesionVencida,
  });

  if (estado.tipo === 'sesionVencida') {
    // S12: el navegador raíz limpia la bóveda y va al login.
    return null;
  }

  return (
    <PantallaActividades
      nombreSenior={senior.fullName}
      estado={estado}
      alReintentar={recargar}
      alRegresar={alRegresar}
      alCrear={alCrear}
    />
  );
}

const estilosIntermedios = StyleSheet.create({
  /** S1/S2: el contenedor de las vistas de sesión — contenido arriba, barra al pie. */
  marco: {
    flex: 1,
    backgroundColor: colores.fondo,
  },
  contenido: {
    flex: 1,
  },
  centro: {
    flex: 1,
    backgroundColor: colores.fondo,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: aire.margenLateral,
    paddingVertical: aire.aireVertical,
    gap: aire.separacionBloques,
  },
  estado: {
    fontSize: tipografia.cuerpo,
    color: colores.tinta,
    textAlign: 'center',
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
  },
  textoAviso: {
    color: colores.aviso,
  },
  botonPrincipal: {
    minHeight: 48,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 12,
    backgroundColor: colores.tinta,
    paddingHorizontal: espaciado.xl,
    alignSelf: 'stretch',
  },
  botonSecundario: {
    minHeight: 48,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colores.linea,
    backgroundColor: colores.superficie,
    paddingHorizontal: espaciado.xl,
    alignSelf: 'stretch',
  },
  textoFondo: {
    fontSize: tipografia.cuerpo,
    color: colores.fondo,
  },
  textoTinta: {
    fontSize: tipografia.cuerpo,
    color: colores.tinta,
  },
});
