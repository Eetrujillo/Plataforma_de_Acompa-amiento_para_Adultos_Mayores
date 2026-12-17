import { useState } from 'react';
import type { ReactElement } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { useArranqueFamiliar } from './useArranqueFamiliar';
import {
  AUTENTICACION,
  PAIRING,
  PERFILES,
  PROGRAMADOR,
  RELOJ,
  RED,
  RED_CUIDADORES,
  VISOR_QR_FAMILIAR,
  borrarSesion,
  guardarSesion,
  leerSesion,
} from './composicion';
import { FlujoPanelFamiliar } from './FlujoPanelFamiliar';
import { ACTIVIDADES, BITACORA, GUARDIA, REALTIME, SOS, UBICACION } from './composicion';
import { useGuardia } from '../guardia/ui/useGuardia';
import { FlujoQrVinculacion } from './FlujoQrVinculacion';
import type { PerfilSenior } from '../perfiles/datos/puertoPerfiles';
import { PantallaLoginFamiliar } from '../auth/ui/PantallaLoginFamiliar';
import { PantallaRegistroFamiliar } from '../auth/ui/PantallaRegistroFamiliar';
import { PantallaPendienteVerificacion } from '../auth/ui/PantallaPendienteVerificacion';
import { PantallaOlvidoClave } from '../auth/ui/PantallaOlvidoClave';
import { PantallaNuevaClave } from '../auth/ui/PantallaNuevaClave';
import { aire } from '../diseno';
import { colores, espaciado, tipografia } from '../tema';

/**
 * Navegador raíz del binario FAMILIAR (T6). S2/S13: decide login o panel con
 * el arranque asíncrono de la bóveda del cuidador y la pregunta real al
 * servidor (`me`); un `sv` inválido limpia la sesión y vuelve acá (S2) —
 * sin bucle. S5: el 201 del registro aterriza en la pantalla pendiente.
 * El panel es el tramo B: con sesión válida se muestra el panel (P5) con su
 * alta (P6) y su red de cuidadores (P8), sin inventar pantallas. Nada de
 * este binario importa `src/adulto/` (S15).
 */
const Pila = createNativeStackNavigator();

export function RaizFamiliar(): ReactElement {
  const { arranque, login, registro, pendiente, olvido, nuevaClave, reintentarArranque, cerrarSesionYVolverAlLogin } = useArranqueFamiliar({
    leerSesion,
    guardarSesion,
    borrarSesion,
    autenticacion: AUTENTICACION,
    reloj: RELOJ,
    programador: PROGRAMADOR,
  });

  /**
   * Modo guardia (T3 · S4/S5): el gancho vive en la raíz porque la
   * reanudación es del ARRANQUE — si quedó activa (S4, MMKV), al entrar al
   * panel se reanuda. El interruptor se muestra en el centro de alertas
   * (S5). El APAGADO es del cierre de sesión o de la revocación: ambos pasan
   * por `borrarSesion` de la composición, que detiene la tarea, el servicio
   * y el estado persistido.
   */
  const guardia = useGuardia(GUARDIA, arranque.tipo === 'panel');

  const [correoDeLogin, setCorreoDeLogin] = useState('');
  const [claveDeLogin, setClaveDeLogin] = useState('');
  const [nombreDeRegistro, setNombreDeRegistro] = useState('');
  const [correoDeRegistro, setCorreoDeRegistro] = useState('');
  const [claveDeRegistro, setClaveDeRegistro] = useState('');
  const [aceptaRegistro, setAceptaRegistro] = useState(false);
  /**
   * P7/T3: el perfil cuyo QR se está mostrando. Mientras esté puesto, el panel
   * cede el lugar al flujo del QR; al volver se limpia y el panel recalcula su
   * lista (no se guarda nada del código emitido: el QR vive sólo en memoria de
   * la pantalla, S5/S7).
   */
  const [perfilAVincular, setPerfilAVincular] = useState<PerfilSenior | null>(null);
  /** P4a/P4b: el texto de la pantalla de recuperación y de la clave nueva. */
  const [correoOlvido, setCorreoOlvido] = useState('');
  const [claveNueva, setClaveNueva] = useState('');

  /** Al cerrar sesión también se borran los campos del formulario de login. */
  const cerrarSesionYLimpiarCampos = (): void => {
    cerrarSesionYVolverAlLogin();
    setCorreoDeLogin('');
    setClaveDeLogin('');
  };

  if (arranque.tipo === 'arrancando') {
    return (
      <Envolvente>
        <Text style={estilos.texto} allowFontScaling>
          Leyendo tu sesión...
        </Text>
      </Envolvente>
    );
  }

  if (arranque.tipo === 'errorArranque') {
    // RG-4: el arranque tiene su error con UNA salida; la bóveda no se toca.
    return (
      <Envolvente>
        <Text style={estilos.texto} allowFontScaling>
          No pudimos mirar tu sesión.
        </Text>
        <Pressable
          style={estilos.boton}
          accessibilityRole="button"
          accessibilityLabel="Volver a intentar"
          accessibilityHint="Repone la revisión de la sesión al abrir la app"
          onPress={reintentarArranque}
        >
          <Text style={estilos.textoBoton} allowFontScaling>
            Volver a intentar
          </Text>
        </Pressable>
      </Envolvente>
    );
  }

  if (arranque.tipo === 'panel') {
    if (perfilAVincular !== null) {
      return (
        <Envolvente>
          <FlujoQrVinculacion
            perfil={perfilAVincular}
            pairing={PAIRING}
            alSesionVencida={cerrarSesionYLimpiarCampos}
            alRegresar={() => setPerfilAVincular(null)}
          />
        </Envolvente>
      );
    }
    // Tramo B: el panel real (P5) con su alta P6, dentro del navegador del flujo.
    return (
      <Envolvente>
        <FlujoPanelFamiliar
          perfiles={PERFILES}
          red={RED}
          actividades={ACTIVIDADES}
          redCuidadores={RED_CUIDADORES}
          visor={VISOR_QR_FAMILIAR}
          bitacora={BITACORA}
          // P22: el centro de alertas lee por HTTP y escucha el canal con
          // la MISMA sesión del cuidador (S3).
          sos={SOS}
          // P23: la ubicación del día lee por el MISMO cliente con el
          // Bearer de la sesión del cuidador (docs/location-api.md).
          ubicacion={UBICACION}
          realtime={REALTIME}
          // S5: el interruptor del modo guardia vive en el centro de alertas.
          guardia={{ activa: guardia.activa, alternar: guardia.alternar }}
          // P19 · S2: el id de la sesión es el que se cruza contra la red
          // del perfil para saber si esta sesión es el OWNER.
          usuario={arranque.sesion.usuario}
          alSesionVencida={cerrarSesionYLimpiarCampos}
          alEmitirQr={setPerfilAVincular}
        />
      </Envolvente>
    );
  }

  if (arranque.tipo === 'pendiente') {
    return (
      <Envolvente>
        <PantallaPendienteVerificacion
          estado={pendiente.estado}
          correo={arranque.correo}
          restante={pendiente.restante}
          alPedirOtroEnlace={pendiente.pedirOtroEnlace}
          alEntrar={pendiente.entrar}
          alYaTengoCuenta={pendiente.yaTengoCuenta}
        />
      </Envolvente>
    );
  }

  if (arranque.tipo === 'registro') {
    return (
      <Envolvente>
        <PantallaRegistroFamiliar
          estado={registro.estado}
          nombre={nombreDeRegistro}
          correo={correoDeRegistro}
          clave={claveDeRegistro}
          acepta={aceptaRegistro}
          alCambiarNombre={setNombreDeRegistro}
          alCambiarCorreo={setCorreoDeRegistro}
          alCambiarClave={setClaveDeRegistro}
          alCambiarAcepta={() => { setAceptaRegistro(v => !v); }}
          alCrearCuenta={() => {
            registro.enviar(nombreDeRegistro, correoDeRegistro, claveDeRegistro, aceptaRegistro);
          }}
          alVolverALogin={registro.volverAlLogin}
        />
      </Envolvente>
    );
  }

  if (arranque.tipo === 'olvido') {
    return (
      <Envolvente>
        <PantallaOlvidoClave
          estado={olvido.estado}
          restante={olvido.restante}
          correo={correoOlvido}
          alCambiarCorreo={setCorreoOlvido}
          // S1: el 202 no distingue; el envío viaja ya normalizado.
          alPedirEnlace={() => {
            olvido.enviar(correoOlvido);
          }}
          alVolverALogin={olvido.volverAlLogin}
        />
      </Envolvente>
    );
  }

  if (arranque.tipo === 'nuevaClave') {
    return (
      <Envolvente>
        <PantallaNuevaClave
          estado={nuevaClave.estado}
          clave={claveNueva}
          alCambiarClave={setClaveNueva}
          // S2: UNA llamada por entrada; el token vive en el gancho.
          alGuardar={() => {
            nuevaClave.enviar(claveNueva);
          }}
          // S3: al éxito cerrarSesionYa quitó la sesión vieja de la bóveda;
          // el botón es la puerta visible durante ese instante.
          alVolverALogin={cerrarSesionYLimpiarCampos}
        />
      </Envolvente>
    );
  }

  return (
    <Envolvente>
      <PantallaLoginFamiliar
        estado={login.estado}
        restante={login.restante}
        correo={correoDeLogin}
        clave={claveDeLogin}
        alCambiarCorreo={setCorreoDeLogin}
        alCambiarClave={setClaveDeLogin}
        alEntrar={() => { login.enviar(correoDeLogin, claveDeLogin); }}
        alIrACrearCuenta={login.irACrearCuenta}
        alIrAVerificarCorreo={login.irAVerificarCorreo}
        alOlvidarClave={login.irAOlvidarClave}
      />
    </Envolvente>
  );
}

/**
 * El navegador raíz: una pila de una pantalla cuyo contenido cambia con el
 * arranque (igual que el binario del adulto mayor); react-navigation vive
 * acá y ninguna pantalla lo conoce.
 */
function Envolvente({ children }: { children: React.ReactNode }): ReactElement {
  return (
    <SafeAreaProvider>
      <NavigationContainer>
        <Pila.Navigator screenOptions={{ headerShown: false }}>
          <Pila.Screen name="Arranque">{() => children}</Pila.Screen>
        </Pila.Navigator>
      </NavigationContainer>
    </SafeAreaProvider>
  );
}

const estilos = StyleSheet.create({
  centro: {
    flex: 1,
    backgroundColor: colores.fondo,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: aire.margenLateral,
    paddingVertical: aire.aireVertical,
  },
  texto: {
    fontSize: tipografia.cuerpo,
    color: colores.tinta,
    textAlign: 'center',
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
  },
  boton: {
    minHeight: 48,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 12,
    backgroundColor: colores.tinta,
    paddingHorizontal: espaciado.xl,
    marginTop: espaciado.lg,
  },
  textoBoton: {
    fontSize: tipografia.cuerpo,
    color: colores.fondo,
  },
});
