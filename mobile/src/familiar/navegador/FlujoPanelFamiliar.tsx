import { useState } from 'react';
import type { ReactElement } from 'react';
import type { PerfilSenior, PuertoPerfiles } from '../perfiles/datos/puertoPerfiles';
import type { PuertoRed } from '../perfiles/datos/redApi';
import { usePanelPerfiles } from '../perfiles/ui/usePanelPerfiles';
import { PantallaPanelFamiliar } from '../perfiles/ui/PantallaPanelFamiliar';
import { useAltaPerfil } from '../perfiles/ui/useAltaPerfil';
import { PantallaAltaPerfil } from '../perfiles/ui/PantallaAltaPerfil';
import { useRedCuidadores } from '../perfiles/ui/useRedCuidadores';
import { PantallaRedCuidadores } from '../perfiles/ui/PantallaRedCuidadores';

/**
 * Navegador del panel del familiar (tramo B, T4): panel ⇄ alta ⇄ red de
 * cuidadores (P8). El regreso del alta NO agrega el perfil nuevo a mano (S5):
 * la pantalla del panel se remonta y vuelve a pedirle la lista al servidor.
 * La red de cuidadores se monta AHÍ, con el perfil seleccionado desde la
 * tarjeta del panel; si se pierde la sesión, avisa al navegador raíz.
 * P9 (modal de desvinculación del DISPOSITIVO) no entra acá: es la siguiente
 * pieza. Un 401 en cualquiera de las tres ayuda al navegador raíz (S12):
 * cierra la sesión del cuidador y vuelve al login, sin una lista vacía que
 * mienta.
 */
export interface PropsFlujoPanelFamiliar {
  perfiles: PuertoPerfiles;
  /** P8: el puerto de la red de cuidadores (caregivers / invitations / primary). */
  red: PuertoRed;
  /** S12: limpia la bóveda del cuidador y vuelve al login. */
  alSesionVencida(): void | Promise<void>;
  /** P7/T3: el panel avisa qué perfil se quiere vincular; el navegador raíz abre el QR. */
  alEmitirQr?(perfil: PerfilSenior): void;
}

type Vista = 'panel' | 'alta' | 'red';

export function FlujoPanelFamiliar({ perfiles, red, alSesionVencida, alEmitirQr }: PropsFlujoPanelFamiliar): ReactElement {
  const [vista, setVista] = useState<Vista>('panel');
  const [perfilEnRed, setPerfilEnRed] = useState<PerfilSenior | null>(null);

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

  return (
    <PanelQueLista
      perfiles={perfiles}
      alSesionVencida={alSesionVencida}
      alCrearPerfil={() => setVista('alta')}
      {...(alEmitirQr === undefined ? {} : { alEmitirQr })}
      alVerRed={perfil => {
        setPerfilEnRed(perfil);
        setVista('red');
      }}
    />
  );
}

interface PropsPanelQueLista {
  perfiles: PuertoPerfiles;
  alSesionVencida(): void | Promise<void>;
  alCrearPerfil(): void;
  alEmitirQr?(perfil: PerfilSenior): void;
  alVerRed(perfil: PerfilSenior): void;
}

function PanelQueLista({ perfiles, alSesionVencida, alCrearPerfil, alEmitirQr, alVerRed }: PropsPanelQueLista): ReactElement | null {
  const { estado, recargar, refrescarPerfil } = usePanelPerfiles({
    listar: perfiles.listar,
    obtener: perfiles.obtener,
    alSesionVencida,
  });

  if (estado.tipo === 'sesionVencida') {
    // S12: nada de una lista vacía que mienta; el navegador raíz va al login.
    return null;
  }

  return (
    <PantallaPanelFamiliar
      estado={estado}
      alReintentar={recargar}
      alRefrescarPerfil={refrescarPerfil}
      alCrearPerfil={alCrearPerfil}
      {...(alEmitirQr === undefined ? {} : { alEmitirQr })}
      alVerRed={alVerRed}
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
