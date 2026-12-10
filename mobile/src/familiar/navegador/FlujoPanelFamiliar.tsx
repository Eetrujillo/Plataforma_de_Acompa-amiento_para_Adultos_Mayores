import { useState, useEffect } from 'react';
import type { ReactElement } from 'react';
import type { PerfilSenior, PuertoPerfiles } from '../perfiles/datos/puertoPerfiles';
import type { PuertoRed } from '../perfiles/datos/redApi';
import type { UsuarioFamiliar } from '../../compartido/sesion/sesionFamiliar';
import { usePanelPerfiles } from '../perfiles/ui/usePanelPerfiles';
import { PantallaPanelFamiliar } from '../perfiles/ui/PantallaPanelFamiliar';
import { useAltaPerfil } from '../perfiles/ui/useAltaPerfil';
import { PantallaAltaPerfil } from '../perfiles/ui/PantallaAltaPerfil';
import { useRedCuidadores } from '../perfiles/ui/useRedCuidadores';
import { PantallaRedCuidadores } from '../perfiles/ui/PantallaRedCuidadores';
import { useDesvinculacionDispositivo } from '../perfiles/ui/useDesvinculacionDispositivo';
import { PantallaDesvinculacionDispositivo } from '../perfiles/ui/PantallaDesvinculacionDispositivo';
import type { PuertoActividades, Actividad, SobreDeActividad } from '../actividades/datos/puertoActividades';
import { useActividades } from '../actividades/ui/useActividades';
import { PantallaActividades } from '../actividades/ui/PantallaActividades';
import type { PuertoBitacora } from '../../compartido/bitacora/puertoBitacora';
import { useBitacora } from '../bitacora/ui/useBitacora';
import { PantallaBitacora } from '../bitacora/ui/PantallaBitacora';
import type { PuertoRealtime } from '../../compartido/realtime/puertoRealtime';
import type { PuertoSos } from '../sos/datos/puertoSos';
import { useCentroAlertas } from '../sos/ui/useCentroAlertas';
import { PantallaCentroAlertas } from '../sos/ui/PantallaCentroAlertas';
import type { PuertoUbicacion } from '../ubicacion/datos/puertoUbicacion';
import { useUbicacion } from '../ubicacion/ui/useUbicacion';
import { PantallaUbicacion } from '../ubicacion/ui/PantallaUbicacion';
import { useAvisoDesconexion } from '../dispositivo/ui/useAvisoDesconexion';
import {
  useFormularioActividad,
  type PuertosFormularioActividad,
} from '../actividades/ui/useFormularioActividad';
import { PantallaFormularioActividad } from '../actividades/ui/PantallaFormularioActividad';

/**
 * Navegador del panel del familiar (tramo B, T4): panel ⇄ alta ⇄ red de
 * cuidadores (P8) ⇄ desvinculación del dispositivo (P9 · HU-012). El regreso
 * del alta NO agrega el perfil nuevo a mano (S5): la pantalla del panel se
 * remonta y vuelve a pedirle la lista al servidor. Lo mismo pasa al volver
 * del P9: tras el 204 la desvinculación remonta el panel, que RECARGA y el
 * estado mostrado vuelve a "Pendiente de vincular" (RF-9.2). La red y la
 * desvinculación se montan AHÍ, con el perfil seleccionado desde la tarjeta
 * del panel; si se pierde la sesión, avisa al navegador raíz. Un 401 en
 * cualquiera de las cuatro ayuda al navegador raíz (S12): cierra la sesión
 * del cuidador y vuelve al login, sin una lista vacía que mienta.
 */
export interface PropsFlujoPanelFamiliar {
  perfiles: PuertoPerfiles;
  /** P8: el puerto de la red de cuidadores (caregivers / invitations / primary). */
  red: PuertoRed;
  /** P18: el puerto de actividades (rutina, crear, editar y retirar suaves). */
  actividades: PuertoActividades;
  /** P20: el puerto de la bitácora (leer las notas del día y escribir una). */
  bitacora: PuertoBitacora;
  /** P22: el puerto SOS del centro de alertas (leer la abierta y atender). */
  sos: PuertoSos;
  /** P23: el puerto de la ubicación (leer los puntos del día). */
  ubicacion: PuertoUbicacion;
  /** P22 · T1: el canal realtime con la MISMA sesión del cuidador (S3). */
  realtime: PuertoRealtime;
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
  | 'bitacora'
  | 'alertas'
  | 'ubicacion';

export function FlujoPanelFamiliar({ perfiles, red, actividades, bitacora, sos, ubicacion, realtime, usuario, alSesionVencida, alEmitirQr }: PropsFlujoPanelFamiliar): ReactElement {
  const [vista, setVista] = useState<Vista>('panel');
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

  if (vista === 'alta') {
    return (
      <AltaQueCrea
        perfiles={perfiles}
        alSesionVencida={alSesionVencida}
        alRegresar={() => setVista('panel')}
      />
    );
  }

  if (vista === 'red' && perfilEnRed !== null) {
    return (
      <RedQueMira
        senior={perfilEnRed}
        red={red}
        alSesionVencida={alSesionVencida}
        alRegresar={() => {
          setPerfilEnRed(null);
          setVista('panel');
        }}
      />
    );
  }

  if (vista === 'actividades' && perfilEnRutina !== null) {
    if (actividadAEditar !== null) {
      return (
        <FormularioQueEdita
          senior={perfilEnRutina}
          actividad={actividadAEditar}
          actividades={actividades}
          alSesionVencida={alSesionVencida}
          alGuardado={() => {
            // El regreso al listado lo REMONTA: la rutina se recarga del servidor.
            setActividadAEditar(null);
          }}
          alRegresar={() => setActividadAEditar(null)}
        />
      );
    }
    return (
      <RutinaQueLista
        senior={perfilEnRutina}
        actividades={actividades}
        red={red}
        usuario={usuario}
        alSesionVencida={alSesionVencida}
        alCrear={() => setActividadAEditar(ACTIVIDAD_VACIA)}
        alEditar={setActividadAEditar}
        alRegresar={() => {
          setPerfilEnRutina(null);
          setVista('panel');
        }}
      />
    );
  }

  if (vista === 'bitacora' && perfilEnBitacora !== null) {
    return (
      <BitacoraQueEscribe
        senior={perfilEnBitacora}
        bitacora={bitacora}
        alSesionVencida={alSesionVencida}
        alRegresar={() => {
          setPerfilEnBitacora(null);
          setVista('panel');
        }}
      />
    );
  }

  if (vista === 'alertas' && perfilEnAlertas !== null) {
    return (
      <AlertasQueVigilan
        senior={perfilEnAlertas}
        sos={sos}
        realtime={realtime}
        alSesionVencida={alSesionVencida}
        alRegresar={() => {
          setPerfilEnAlertas(null);
          setVista('panel');
        }}
      />
    );
  }

  if (vista === 'ubicacion' && perfilEnUbicacion !== null) {
    return (
      <UbicacionQueMira
        senior={perfilEnUbicacion}
        ubicacion={ubicacion}
        alSesionVencida={alSesionVencida}
        alRegresar={() => {
          setPerfilEnUbicacion(null);
          setVista('panel');
        }}
      />
    );
  }

  if (vista === 'desvincular' && perfilADesvincular !== null) {
    return (
      <DesvinculacionQueConfirma
        senior={perfilADesvincular}
        perfiles={perfiles}
        red={red}
        alSesionVencida={alSesionVencida}
        alRegresar={() => {
          setPerfilADesvincular(null);
          setVista('panel');
        }}
      />
    );
  }

  return (
    <PanelQueLista
      perfiles={perfiles}
      realtime={realtime}
      alSesionVencida={alSesionVencida}
      alCrearPerfil={() => setVista('alta')}
      {...(alEmitirQr === undefined ? {} : { alEmitirQr })}
      alVerRed={perfil => {
        setPerfilEnRed(perfil);
        setVista('red');
      }}
      alDesvincularDispositivo={perfil => {
        setPerfilADesvincular(perfil);
        setVista('desvincular');
      }}
      alAbrirRutina={perfil => {
        setPerfilEnRutina(perfil);
        setActividadAEditar(null);
        setVista('actividades');
      }}
      alVerBitacora={perfil => {
        setPerfilEnBitacora(perfil);
        setVista('bitacora');
      }}
      alAbrirAlertas={perfil => {
        setPerfilEnAlertas(perfil);
        setVista('alertas');
      }}
      alVerUbicacion={perfil => {
        setPerfilEnUbicacion(perfil);
        setVista('ubicacion');
      }}
    />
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
  alSesionVencida(): void | Promise<void>;
  /** El regreso al panel REMONTA el navegador: el estado del servidor manda. */
  alRegresar(): void;
}

function AlertasQueVigilan({
  senior,
  sos,
  realtime,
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
}

function PanelQueLista({
  perfiles,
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
}: PropsPanelQueLista): ReactElement | null {
  const { estado, recargar, refrescarPerfil } = usePanelPerfiles({
    listar: perfiles.listar,
    obtener: perfiles.obtener,
    alSesionVencida,
  });
  // P24 · T1: el aviso de desconexión vive con el panel — el servidor
  // decide la regla y este gancho sólo guarda lo que llega (S1) y lo que
  // el familiar todavía no descartó (S3). El canal caído se dice y no es
  // un error del panel (S4).
  const aviso = useAvisoDesconexion(realtime);

  if (estado.tipo === 'sesionVencida') {
    // S12: nada de una lista vacía que mienta; el navegador raíz va al login.
    return null;
  }

  return (
    <PantallaPanelFamiliar
      estado={estado}
      avisoDesconexion={{
        avisos: aviso.avisos,
        estadoCanal: aviso.estadoCanal,
        alDescartar: aviso.descartar,
      }}
      alReintentar={recargar}
      alRefrescarPerfil={refrescarPerfil}
      alCrearPerfil={alCrearPerfil}
      {...(alEmitirQr === undefined ? {} : { alEmitirQr })}
      {...(alDesvincularDispositivo === undefined ? {} : { alDesvincularDispositivo })}
      alVerRed={alVerRed}
      {...(alAbrirRutina === undefined ? {} : { alAbrirRutina })}
      {...(alVerBitacora === undefined ? {} : { alVerBitacora })}
      {...(alAbrirAlertas === undefined ? {} : { alAbrirAlertas })}
      {...(alVerUbicacion === undefined ? {} : { alVerUbicacion })}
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
  const { estado, recargar, invitar, revocarInvitacion, asignarPrincipal, desvincular } = useRedCuidadores({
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
      alInvitar={invitar}
      alRevocarInvitacion={revocarInvitacion}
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
