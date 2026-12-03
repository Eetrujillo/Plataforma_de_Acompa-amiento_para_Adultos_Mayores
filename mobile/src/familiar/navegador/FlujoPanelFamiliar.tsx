import { useState } from 'react';
import type { ReactElement } from 'react';
import type { PerfilSenior, PuertoPerfiles } from '../perfiles/datos/puertoPerfiles';
import { usePanelPerfiles } from '../perfiles/ui/usePanelPerfiles';
import { PantallaPanelFamiliar } from '../perfiles/ui/PantallaPanelFamiliar';
import { useAltaPerfil } from '../perfiles/ui/useAltaPerfil';
import { PantallaAltaPerfil } from '../perfiles/ui/PantallaAltaPerfil';

/**
 * Navegador del panel del familiar (tramo B, T4): panel ⇄ alta AHÍ. El
 * regreso del alta NO agrega el perfil nuevo a mano (S5): la pantalla del
 * panel se remonta y vuelve a pedirle la lista al servidor. Un 401 en
 * cualquiera de las dos ayuda al navegador raíz (S12): cierra la sesión del
 * cuidador y vuelve al login, sin una lista vacía que mienta.
 */
export interface PropsFlujoPanelFamiliar {
  perfiles: PuertoPerfiles;
  /** S12: limpia la bóveda del cuidador y vuelve al login. */
  alSesionVencida(): void | Promise<void>;
  /** P7/T3: el panel avisa qué perfil se quiere vincular; el navegador raíz abre el QR. */
  alEmitirQr?(perfil: PerfilSenior): void;
}

export function FlujoPanelFamiliar({ perfiles, alSesionVencida, alEmitirQr }: PropsFlujoPanelFamiliar): ReactElement {
  const [vista, setVista] = useState<'panel' | 'alta'>('panel');

  if (vista === 'alta') {
    return (
      <AltaQueCrea
        perfiles={perfiles}
        alSesionVencida={alSesionVencida}
        alRegresar={() => setVista('panel')}
      />
    );
  }

  return (
    <PanelQueLista
      perfiles={perfiles}
      alSesionVencida={alSesionVencida}
      alCrearPerfil={() => setVista('alta')}
      {...(alEmitirQr === undefined ? {} : { alEmitirQr })}
    />
  );
}

interface PropsPanelQueLista {
  perfiles: PuertoPerfiles;
  alSesionVencida(): void | Promise<void>;
  alCrearPerfil(): void;
  alEmitirQr?(perfil: PerfilSenior): void;
}

function PanelQueLista({ perfiles, alSesionVencida, alCrearPerfil, alEmitirQr }: PropsPanelQueLista): ReactElement | null {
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
