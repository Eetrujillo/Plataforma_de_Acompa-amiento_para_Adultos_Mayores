import { useEffect, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { PerfilSenior, PuertoPerfiles } from '../perfiles/datos/puertoPerfiles';
import type { PuertoRed } from '../perfiles/datos/redApi';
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
import { colores, espaciado, tipografia } from '../tema';

/**
 * Navegador del panel del familiar (tramo B, T4): panel ⇄ alta ⇄ red de
 * cuidadores (P8) ⇄ desvinculación del dispositivo (P9 · HU-012), y desde
 * T8 del `odd/tasks/rol-cuidador.md` también la red de CUIDADORES de la
 * cuenta (S3): el QR personal propio ⇠ «Mi QR para vincular cuidadores»,
 * el canje del QR de un familiar ⇠ «Escanear el QR de un familiar», la red
 * vinculada ⇠ «Mis cuidadores vinculados», la administración de
 * asignaciones de un perfil (S4) y la rutina del espacio cuidador (S7),
 * que el cuidador LEE y CREA pero nunca administra. El regreso del alta NO
 * agrega el perfil nuevo a mano (S5): la pantalla del panel se remonta y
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
  | 'rutinaAsignada';

export function FlujoPanelFamiliar({
  perfiles,
  red,
  actividades,
  redCuidadores,
  visor,
  alSesionVencida,
  alEmitirQr,
}: PropsFlujoPanelFamiliar): ReactElement {
  const [vista, setVista] = useState<Vista>('panel');
  const [perfilEnRed, setPerfilEnRed] = useState<PerfilSenior | null>(null);
  const [perfilADesvincular, setPerfilADesvincular] = useState<PerfilSenior | null>(null);
  const [perfilEnRutina, setPerfilEnRutina] = useState<PerfilSenior | null>(null);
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
            // El regreso al listado lo REMONTA y recarga del servidor.
            setActividadAEditar(null);
            setRutinaKey(k => k + 1);
          }}
          alRegresar={() => setActividadAEditar(null)}
        />
      );
    }
    return (
      <RutinaQueLista
        key={rutinaKey}
        senior={perfilEnRutina}
        actividades={actividades}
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

  if (vista === 'qrPropio') {
    return (
      <QrPropioQueMuestra
        redCuidadores={redCuidadores}
        alSesionVencida={alSesionVencida}
        alRegresar={() => setVista('panel')}
      />
    );
  }

  if (vista === 'canje') {
    return (
      <CanjeQueVincula
        redCuidadores={redCuidadores}
        visor={visor}
        alSesionVencida={alSesionVencida}
        // La salida del éxito vuelve al panel: se REMONTA y recarga del servidor.
        alRegresar={() => setVista('panel')}
      />
    );
  }

  if (vista === 'redVinculada') {
    return (
      <RedVinculadaQueLista
        redCuidadores={redCuidadores}
        alSesionVencida={alSesionVencida}
        alRegresar={() => setVista('panel')}
      />
    );
  }

  if (vista === 'asignaciones' && perfilEnAsignaciones !== null) {
    return (
      <AsignacionesQueAdministra
        perfil={perfilEnAsignaciones}
        redCuidadores={redCuidadores}
        alSesionVencida={alSesionVencida}
        alRegresar={() => {
          setPerfilEnAsignaciones(null);
          setVista('panel');
        }}
      />
    );
  }

  if (vista === 'rutinaAsignada' && asignacionEnRutina !== null) {
    return (
      <RutinaAsignadaQueLee
        asignacion={asignacionEnRutina}
        perfiles={perfiles}
        actividades={actividades}
        alSesionVencida={alSesionVencida}
        alRegresar={() => {
          setAsignacionEnRutina(null);
          setVista('panel');
        }}
      />
    );
  }

  return (
    <PanelQueLista
      perfiles={perfiles}
      redCuidadores={redCuidadores}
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

interface PropsRutinaQueLista {
  senior: PerfilSenior;
  actividades: PuertoActividades;
  alSesionVencida(): void | Promise<void>;
  alCrear(): void;
  alEditar(actividad: Actividad): void;
  /** El regreso al panel REMONTA el navegador: el estado del servidor manda. */
  alRegresar(): void;
}

function RutinaQueLista({
  senior,
  actividades,
  alSesionVencida,
  alCrear,
  alEditar,
  alRegresar,
}: PropsRutinaQueLista): ReactElement | null {
  const { estado, recargar, retirar, decidir, decidiendo } = useActividades({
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
      alEditar={alEditar}
      alRetirarConfirmado={retirar}
      // S2/HU-017: la decisión es del ESPACIO FAMILIAR — acá sí se cablea.
      alAprobar={activityId => decidir(activityId, 'APPROVED')}
      alRechazar={activityId => decidir(activityId, 'REJECTED')}
      decidiendo={decidiendo}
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
  alSesionVencida,
  alCrearPerfil,
  alEmitirQr,
  alDesvincularDispositivo,
  alVerRed,
  alAbrirRutina,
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

  if (estado.tipo === 'sesionVencida' || estadoCuidador.tipo === 'sesionVencida') {
    // S12: nada de una lista vacía que mienta; el navegador raíz va al login.
    return null;
  }

  return (
    <PantallaPanelFamiliar
      estado={estado}
      estadoCuidador={estadoCuidador}
      alCerrarSesion={alSesionVencida}
      alReintentar={recargar}
      alReintentarCuidador={recargarEspacioCuidador}
      alRefrescarPerfil={refrescarPerfil}
      alCrearPerfil={alCrearPerfil}
      {...(alEmitirQr === undefined ? {} : { alEmitirQr })}
      {...(alDesvincularDispositivo === undefined ? {} : { alDesvincularDispositivo })}
      alVerRed={alVerRed}
      {...(alAbrirRutina === undefined ? {} : { alAbrirRutina })}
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
// administra. Tampoco recibe `alAprobar` ni `alRechazar` (S7: no decide;
// la decisión es del familiar, S2), así que la tarjeta pendiente no ofrece
// decidir. La rutina del espacio familiar sigue pasando los cinco actos.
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
  centro: {
    flex: 1,
    backgroundColor: colores.fondo,
    alignItems: 'center',
    justifyContent: 'center',
    padding: espaciado.xxl,
    gap: espaciado.lg,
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
