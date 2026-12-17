import { useEffect, useState, useCallback } from 'react';
import type { ReactElement } from 'react';
import { AppState, StyleSheet, Text, View } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator, type NativeStackNavigationProp } from '@react-navigation/native-stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { PantallaRutina } from '../rutina/ui/PantallaRutina';
import { PantallaFichaMedica } from '../medico/ui/PantallaFichaMedica';
import { PantallaBitacora } from '../bitacora/ui/PantallaBitacora';
import { PantallaUbicacion } from '../ubicacion/ui/PantallaUbicacion';
import { EntradaBitacora } from '../bitacora/ui/EntradaBitacora';
import { EntradaUbicacion } from '../ubicacion/ui/EntradaUbicacion';
import { BotonSos } from '../sos/ui/BotonSos';
import { BarraInferior, type DestinoAdulto } from './BarraInferior';
import type { EstadoSos } from '../sos/ui/useSos';
import type { SesionSenior } from '../../compartido/sesion/sesion';
import { colores, espaciado, tipografia, toque } from '../tema';
import { USE_RUTINA, USE_FICHA, USE_BITACORA, USE_UBICACION, USE_SOS_VINCULO, CANJE_VINCULO, almacen, cargarSesion, secretos, limpiarVinculoMuerto } from './composicion';
import type { UbicacionCompuesta } from './composicion';
import { PantallaVinculoMontada } from '../vinculo/adaptadorVisionCamera';
import { avisoDeRevocacion } from '../desvinculacion/guardia';
import { fijarSesion } from '../../compartido/sesion/sesion';
import { ErrorDelContrato } from '../../compartido/http/errores';
import type { DatosSesionCanjeada } from '../vinculo/datos/canjeador';

/**
 * Navegador raíz del binario ADULTO MAYOR. Uno solo por binario (F2): este
 * archivo no importa nada de `src/familiar` y una regla de eslint lo impide.
 *
 * SN-12: la rutina es la pantalla inicial y ninguna otra se abre sola. Las
 * únicas excepciones, ahora presentes, son la tarjeta médica (P15) y la
 * bitácora del día (P20 · T3): las dos se abren SOLO con el toque de una
 * entrada de la rutina y su vuelta regresa a la rutina (T4).
 *
 * P14 S1 (SN-10): el SOS nunca queda detrás de otra pantalla del binario —
 * la tarjeta médica y la bitácora también reservan su banda y la sostienen
 * con el mismo estado del SOS que vive en la cabecera del navegador.
 * La ENTRADA de la bitácora va encima de la rutina, como parte de la
 * pantalla: nunca empuja la banda del SOS fuera de vista.
 *
 * S5 (HU-009): la sesión se lee de forma asíncrona —el token vive en el
 * Keystore— y ocurre UNA vez al abrir la app. Mientras corre, este
 * navegador muestra el estado de arranque: no se decide «sin vínculo» por
 * una lectura que todavía no terminó. El canje (PantallaVinculo) se monta
 * acá en `sinVinculo`: pantalla + adaptador de escaneo v4
 * (`vinculo/adaptadorVisionCamera.tsx`), y el éxito navega a la rutina.
 *
 * P16a (RF-16.1): la desvinculación del dispositivo DETECTADA aterriza acá
 * con el aviso del sobre a la vista. La revocación se descubre SOLO cuando
 * falla la sesión local — no hay deep link ni realtime (R4 diferido). El
 * corte limpia la bóveda del token del vínculo sin tocar el almacén del
 * dispositivo (la cola del SOS sobrevive).
 * P16b (RF-16.2, SN-10): la misma banda del SOS, ahora también en P10.
 *
 * F1: el navegador de AFUERA siempre lleva UNA sola `Pila.Screen` envolvente:
 * el que envuelve el tablero vivo, con su pila ANIDADA propia (Rutina + Ficha),
 * sí es válido — pero el hijo directo de `Navigator` ha de ser `Screen`.
 * React Navigation rechaza cualquier otro tipo de hijo y su `throw` NO es
 * sólo de desarrollo: un teléfono ENLAZADO se cae al abrir la app y de nuevo
 * justo tras canjear el QR. La rama `sinVinculo` y la canjeada conservan su
 * semántica EXACTA de antes.
 */
const PilaRaiz = createNativeStackNavigator<PantallasRaiz>();
const PilaTablero = createNativeStackNavigator<PantallasTablero>();

/**
 * F6: los nombres de pantalla son UNIONS reales, sin índice abierto (`[
 * clave: string]: undefined` deja COMPILAR cualquier nombre). Dos pilas
 * distintas, dos listas propias: la raíz envuelve con UNA pantalla y el
 * tablero vivo anida las suyas — así ningún alias coexiste ('Arrancando' y
 * 'Arranque' ya no pueden ser dos nombres para lo mismo), y 'Ficha' o
 * 'Rutina' sólo existen en la pila del tablero.
 */
// Type-literal (no `interface`): `ParamListBase` pide un índice de cadenas y
// una `interface` no lo satisface; el literal SÍ, y su unión de nombres es AN
// CERRADA — fuera de {Arranque, Rutina, Ficha} no compila nada.
type PantallasRaiz = {
  Arranque: undefined;
};

type PantallasTablero = {
  Rutina: undefined;
  Ficha: undefined;
  Bitacora: undefined;
  Ubicacion: undefined;
};

type Arranque =
  | { tipo: 'cargando' }
  | { tipo: 'sinVinculo'; aviso: string | null }
  | { tipo: 'conSesion'; sesion: SesionSenior };

type NavegacionDelTablero = NativeStackNavigationProp<PantallasTablero>;

/**
 * S2: los cuatro destinos de la barra inferior llevan a las cuatro pantallas
 * del tablero. «Auxilio» es la tarjeta médica; las demás conservan su nombre.
 */
function navegarADestino(navigation: NavegacionDelTablero, destino: DestinoAdulto): void {
  switch (destino) {
    case 'Rutina':
      navigation.navigate('Rutina');
      break;
    case 'Auxilio':
      navigation.navigate('Ficha');
      break;
    case 'Bitacora':
      navigation.navigate('Bitacora');
      break;
    case 'Ubicacion':
      navigation.navigate('Ubicacion');
      break;
  }
}

/**
 * Componente separado para llamar el gancho con la sesión ya resuelta: las
 * reglas de los ganchos no permiten condicionar la llamada.
 */
function TableroVivo({
  sesion,
  alRevocar,
}: {
  sesion: SesionSenior;
  alRevocar: (error: ErrorDelContrato) => void;
}): ReactElement {
  const {
    estado,
    recargar,
    confirmar,
    deshacer,
    sobreescrituras,
    ventanas,
    aviso,
    timezone,
    alarmas,
    activarAlarmas,
    sos,
  } = USE_RUTINA(sesion, alRevocar);

  /**
   * P23 (S3): el envío periódico y el consentimiento viven AQUÍ — en el
   * tablero, mientras la app está viva — y la pantalla de ubicación recibe
   * LA MISMA instancia: un solo reloj de envío, no uno por pantalla.
   */
  const ubicacion = USE_UBICACION(sesion, alRevocar);

  // Cuando la app vuelve al foreground, recargar la rutina para reflejar
  // cambios hechos desde el familiar (nueva actividad, etc.).
  useEffect(() => {
    const suscripcion = AppState.addEventListener('change', estadoApp => {
      if (estadoApp === 'active') {
        recargar();
      }
    });
    return () => suscripcion.remove();
  }, [recargar]);

  return (
    <PilaTablero.Navigator screenOptions={{ headerShown: false }}>
      <PilaTablero.Screen name="Rutina">
        {({ navigation }: { navigation: NavegacionDelTablero }) => (
          /* P20 · T3: la entrada de la bitácora vive en la composición del
           * navegador, ENCIMA de la rutina: botón grande con texto (SN-6,
           * SN-11) que no roba el lugar del SOS (SN-10), que sigue al pie
           * de la rutina, dentro de PantallaRutina. */
          <View style={estilos.columnaTablero}>
            {/* P23: las dos entradas del tablero van en una fila — el alto
             * vertical no crece y la banda del SOS (SN-10) sigue al pie de
             * la rutina, tan visible como antes. */}
            <View style={estilos.filaEntradas}>
              <View style={estilos.entradaMitad}>
                <EntradaBitacora
                  onAbrir={() => {
                    navigation.navigate('Bitacora');
                  }}
                />
              </View>
              <View style={estilos.entradaMitad}>
                <EntradaUbicacion
                  onAbrir={() => {
                    navigation.navigate('Ubicacion');
                  }}
                />
              </View>
            </View>
            <PantallaRutina
              estado={estado}
              onRecargar={recargar}
              ahora={Date.now()}
              sobreescrituras={sobreescrituras}
              ventanas={ventanas}
              onConfirmar={confirmar}
              onDeshacer={deshacer}
              aviso={aviso}
              timezone={timezone}
              alarmas={alarmas}
              onActivarAlarmas={activarAlarmas}
              /* P15 S3: la ficha queda a un toque, sin menús ni pasos. */
              onAbrirFicha={() => {
                navigation.navigate('Ficha');
              }}
              botonSos={
                <BotonSos
                  estado={sos.estado}
                  iniciarPresion={sos.iniciarPresion}
                  soltarPresion={sos.soltarPresion}
                />
              }
            />
            {/* S2: la barra inferior queda al pie, debajo de la banda del SOS. */}
            <BarraInferior
              activo="Rutina"
              onNavegar={destino => {
                navegarADestino(navigation, destino);
              }}
            />
          </View>
        )}
      </PilaTablero.Screen>
      <PilaTablero.Screen name="Ficha">
        {({ navigation }: { navigation: NavegacionDelTablero }) => (
          <View style={estilos.columnaTablero}>
            <TarjetaViva
              sesion={sesion}
              alRevocar={alRevocar}
              sos={sos}
              volver={() => navigation.goBack()}
            />
            <BarraInferior
              activo="Auxilio"
              onNavegar={destino => {
                navegarADestino(navigation, destino);
              }}
            />
          </View>
        )}
      </PilaTablero.Screen>
      <PilaTablero.Screen name="Bitacora">
        {({ navigation }: { navigation: NavegacionDelTablero }) => (
          <View style={estilos.columnaTablero}>
            <BitacoraViva
              sesion={sesion}
              alRevocar={alRevocar}
              sos={sos}
              volver={() => navigation.goBack()}
            />
            <BarraInferior
              activo="Bitacora"
              onNavegar={destino => {
                navegarADestino(navigation, destino);
              }}
            />
          </View>
        )}
      </PilaTablero.Screen>
      <PilaTablero.Screen name="Ubicacion">
        {({ navigation }: { navigation: NavegacionDelTablero }) => (
          <View style={estilos.columnaTablero}>
            <UbicacionViva
              sesion={sesion}
              ubicacion={ubicacion}
              sos={sos}
              volver={() => navigation.goBack()}
            />
            <BarraInferior
              activo="Ubicacion"
              onNavegar={destino => {
                navegarADestino(navigation, destino);
              }}
            />
          </View>
        )}
      </PilaTablero.Screen>
    </PilaTablero.Navigator>
  );
}

interface SosMontado {
  estado: EstadoSos;
  iniciarPresion: () => void;
  soltarPresion: () => void;
}

/**
 * P23: la pantalla de ubicación del adulto. Se monta SÓLO al llegar por la
 * entrada de la rutina — el par del consentimiento y el estado del envío
 * llegan de la MISMA compuesta del tablero, el envío no se duplica — y su
 * SOS comparte la prensa del binario (SN-10).
 */
function UbicacionViva({
  sesion,
  ubicacion,
  sos,
  volver,
}: {
  sesion: SesionSenior;
  ubicacion: UbicacionCompuesta;
  sos: SosMontado;
  volver: () => void;
}): ReactElement {
  return (
    <PantallaUbicacion
      zonaDelPerfil={sesion.timezone}
      consentimiento={ubicacion.consentimiento}
      envio={ubicacion.envio}
      alRegresar={volver}
      botonSos={
        <BotonSos
          estado={sos.estado}
          iniciarPresion={sos.iniciarPresion}
          soltarPresion={sos.soltarPresion}
        />
      }
    />
  );
}

/**
 * P20 · T3: la bitácora del día del adulto. Se monta SÓLO al llegar por la
 * entrada de la rutina — el día se lee en el viaje, no en el arranque — y su
 * SOS comparte la prensa del binario: la misma emergencia, la misma cola
 * (SN-10). La sesión del adulto SÓLO LEE (S7): el `POST` del contrato sería
 * `403`, y la pantalla no ofrece escritura ni borrado (SN-5, S10).
 */
function BitacoraViva({
  sesion,
  alRevocar,
  sos,
  volver,
}: {
  sesion: SesionSenior;
  alRevocar: (error: ErrorDelContrato) => void;
  sos: SosMontado;
  volver: () => void;
}): ReactElement {
  const bitacora = USE_BITACORA(sesion, alRevocar);

  return (
    <PantallaBitacora
      zonaDelPerfil={sesion.timezone}
      estado={bitacora.estado}
      alReintentar={bitacora.reintentar}
      alRegresar={volver}
      botonSos={
        <BotonSos
          estado={sos.estado}
          iniciarPresion={sos.iniciarPresion}
          soltarPresion={sos.soltarPresion}
        />
      }
    />
  );
}

/**
 * P15: la tarjeta médica. Se monta SÓLO al llegar por la entrada de la
 * rutina — la ficha se lee en el viaje, no en el arranque (S3) — y su SOS
 * comparte la prensa del binario: la misma emergencia, la misma cola.
 */
function TarjetaViva({
  sesion,
  alRevocar,
  sos,
  volver,
}: {
  sesion: SesionSenior;
  alRevocar: (error: ErrorDelContrato) => void;
  sos: SosMontado;
  volver: () => void;
}): ReactElement {
  const ficha = USE_FICHA(sesion, alRevocar);

  return (
    <PantallaFichaMedica
      estado={ficha.estado}
      reintentar={ficha.reintentar}
      volver={volver}
      abrirMarcador={ficha.abrirMarcador}
      botonSos={
        <BotonSos
          estado={sos.estado}
          iniciarPresion={sos.iniciarPresion}
          soltarPresion={sos.soltarPresion}
        />
      }
    />
  );
}

/**
 * P16 · la pantalla del vínculo con el SOS siempre a la vista. Componente
 * separado porque los ganchos no se llaman condicionalmente: el SOS sin
 * vínculo vive acá (una sola instancia por rama montada; el tablero vivo
 * mantiene el suyo con la sesión).
 */
function VinculoVivo({
  aviso,
  alVincular,
}: {
  aviso: string | null;
  alVincular: (sesionCanjeada: DatosSesionCanjeada) => void;
}): ReactElement {
  const sos = USE_SOS_VINCULO();

  return (
    <PantallaVinculoMontada
      canje={CANJE_VINCULO}
      secretos={secretos}
      almacen={almacen}
      /* S5: el canje navega — la sesión queda guardada por el gancho,
         acá entra con el token ya en el Keystore. */
      alVincular={alVincular}
      /* P16a: el aviso del sobre queda a la vista hasta que el nuevo
         QR canjea — la transición empuja la pantalla, no borra contenido. */
      aviso={aviso}
      /* P16b (SN-10): el SOS real del binario, sostenido por la banda
         reservada de la pantalla del vínculo. */
      botonSos={
        <BotonSos
          estado={sos.estado}
          iniciarPresion={sos.iniciarPresion}
          soltarPresion={sos.soltarPresion}
        />
      }
    />
  );
}

/**
 * Sin vínculo no hay rutina: P10 (canje del QR, HU-009) es la puerta. Acá se
 * monta con la cámara viva (`vinculo/adaptadorVisionCamera.tsx`) y el canje
 * de un solo uso navega a la rutina: pantalla provisional no hay (S5, S7).
 */
export function RaizAdulto(): ReactElement {
  const [arranque, setArranque] = useState<Arranque>({ tipo: 'cargando' });

  /**
   * P16a (RF-16.1): el único punto donde la revocación decide. El aviso
   * sube CON SU MENSAJE del sobre (`avisoDeRevocacion`, RG-2) y la
   * transición pasa SIEMPRE — la limpieza de la bóveda corre aparte y su
   * fallo se registra, no bloquea la salida (C2 del binario familiar).
   * `TextInput` nunca: el adulto no tipea nada (SN-5).
   */
  const alRevocar = useCallback((error: ErrorDelContrato): void => {
    setArranque({ tipo: 'sinVinculo', aviso: avisoDeRevocacion(error) });
    limpiarVinculoMuerto().catch((limpieza: unknown) => {
      console.warn('La limpieza de la sesión falló tras la desvinculación; se sale igual.');
      console.warn(limpieza);
    });
  }, []);

  useEffect(() => {
    let vigente = true;
    cargarSesion()
      .then(sesion => {
        if (!vigente) {
          return;
        }
        setArranque(
          sesion === null ? { tipo: 'sinVinculo', aviso: null } : { tipo: 'conSesion', sesion },
        );
      })
      .catch(() => {
        // Un almacén que falla no decide por el adulto: se queda en «sin
        // vínculo», que es el estado que ya sabe pedir el QR.
        if (vigente) {
          setArranque({ tipo: 'sinVinculo', aviso: null });
        }
      });
    return () => {
      vigente = false;
    };
  }, []);

  const Componente = (
    <PilaRaiz.Screen
      name="Arranque"
      /* F1: la envoltura raíz ES esta única Screen, siempre. El interior
         cambia según el arranque (cargando / sin vínculo / con sesión);
         con SESIÓN, el hijo es el tablero vivo con su pila anidada. */
    >
      {() =>
        arranque.tipo === 'cargando' ? (
          <Arrancando />
        ) : arranque.tipo === 'sinVinculo' ? (
          <VinculoVivo
            aviso={arranque.aviso}
            alVincular={async (sesionCanjeada) => {
              await fijarSesion(almacen, secretos, sesionCanjeada);
              setArranque({ tipo: 'conSesion', sesion: sesionCanjeada });
            }}
          />
        ) : (
          <TableroVivo sesion={arranque.sesion} alRevocar={alRevocar} />
        )
      }
    </PilaRaiz.Screen>
  );

  return (
    <SafeAreaProvider>
      <NavigationContainer>
        <PilaRaiz.Navigator screenOptions={{ headerShown: false }}>
          {Componente}
        </PilaRaiz.Navigator>
      </NavigationContainer>
    </SafeAreaProvider>
  );
}

/** Estado de carga con texto, nunca pantalla en blanco (S7, SN-5). */
function Arrancando(): ReactElement {
  return (
    <View style={estilos.centro}>
      <Text style={estilos.texto} allowFontScaling>
        Buscando tu rutina...
      </Text>
    </View>
  );
}

const estilos = StyleSheet.create({
  /**
   * P20 · T3: la columna del tablero sostiene la entrada de la bitácora
   * ENCIMA de la rutina, con el mismo fondo y márgenes de la pantalla: la
   * entrada se ve como parte de la rutina, no como un menú (SN-11).
   */
  columnaTablero: {
    flex: 1,
    backgroundColor: colores.fondo,
  },
  filaEntradas: {
    flexDirection: 'row',
    gap: toque.separacion,
    // S1: margen lateral de pantalla 24 (espaciado.xl + 4), igual que las pantallas.
    paddingHorizontal: espaciado.xl + 4,
    paddingTop: espaciado.sm,
    marginBottom: espaciado.md,
  },
  entradaMitad: {
    flex: 1,
  },
  centro: {
    flex: 1,
    backgroundColor: colores.fondo,
    alignItems: 'center',
    justifyContent: 'center',
    padding: espaciado.xl,
  },
  texto: {
    fontSize: tipografia.cuerpo,
    color: colores.tinta,
    textAlign: 'center',
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
  },
});
