import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator, type NativeStackNavigationProp } from '@react-navigation/native-stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { PantallaRutina } from '../rutina/ui/PantallaRutina';
import { PantallaFichaMedica } from '../medico/ui/PantallaFichaMedica';
import { BotonSos } from '../sos/ui/BotonSos';
import type { EstadoSos } from '../sos/ui/useSos';
import type { SesionSenior } from '../../compartido/sesion/sesion';
import { colores, espaciado, tipografia } from '../tema';
import { USE_RUTINA, USE_FICHA, CANJE_VINCULO, almacen, cargarSesion, secretos } from './composicion';
import { PantallaVinculoMontada } from '../vinculo/adaptadorVisionCamera';

/**
 * Navegador raíz del binario ADULTO MAYOR. Uno solo por binario (F2): este
 * archivo no importa nada de `src/familiar` y una regla de eslint lo impide.
 *
 * SN-12: la rutina es la pantalla inicial y ninguna otra se abre sola. La
 * única excepción, ahora presente, es la tarjeta médica (P15): se abre SOLO
 * con el toque de la entrada de la rutina y su vuelta regresa a la rutina (T4).
 *
 * P14 S1 (SN-10): el SOS nunca queda detrás de otra pantalla del binario — la
 * tarjeta médica también reserva su banda y la sostiene con el mismo estado
 * del SOS que vive en la cabecera del navegador.
 *
 * S5 (HU-009): la sesión se lee de forma asíncrona —el token vive en el
 * Keystore— y ocurre UNA vez al abrir la app. Mientras corre, este
 * navegador muestra el estado de arranque: no se decide «sin vínculo» por
 * una lectura que todavía no terminó. El canje (PantallaVinculo) se monta
 * acá en `sinVinculo`: pantalla + adaptador de escaneo v4
 * (`vinculo/adaptadorVisionCamera.tsx`), y el éxito navega a la rutina.
 */
const Pila = createNativeStackNavigator<Pantallas>();

interface Pantallas {
  Arranque: undefined;
  Rutina: undefined;
  Ficha: undefined;
  [clave: string]: undefined;
}

type Arranque =
  | { tipo: 'cargando' }
  | { tipo: 'sinVinculo' }
  | { tipo: 'conSesion'; sesion: SesionSenior };

type NavegacionDeLaPila = NativeStackNavigationProp<Pantallas>;

/**
 * Componente separado para llamar el gancho con la sesión ya resuelta: las
 * reglas de los ganchos no permiten condicionar la llamada.
 */
function TableroVivo({ sesion }: { sesion: SesionSenior }): ReactElement {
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
  } = USE_RUTINA(sesion);

  return (
    <Pila.Navigator screenOptions={{ headerShown: false }}>
      <Pila.Screen name="Rutina">
        {({ navigation }: { navigation: NavegacionDeLaPila }) => (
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
        )}
      </Pila.Screen>
      <Pila.Screen name="Ficha">
        {({ navigation }: { navigation: NavegacionDeLaPila }) => (
          <TarjetaViva sesion={sesion} sos={sos} volver={() => navigation.goBack()} />
        )}
      </Pila.Screen>
    </Pila.Navigator>
  );
}

interface SosMontado {
  estado: EstadoSos;
  iniciarPresion: () => void;
  soltarPresion: () => void;
}

/**
 * P15: la tarjeta médica. Se monta SÓLO al llegar por la entrada de la
 * rutina — la ficha se lee en el viaje, no en el arranque (S3) — y su SOS
 * comparte la prensa del binario: la misma emergencia, la misma cola.
 */
function TarjetaViva({
  sesion,
  sos,
  volver,
}: {
  sesion: SesionSenior;
  sos: SosMontado;
  volver: () => void;
}): ReactElement {
  const ficha = USE_FICHA(sesion);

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
 * Sin vínculo no hay rutina: P10 (canje del QR, HU-009) es la puerta. Acá se
 * monta con la cámara viva (`vinculo/adaptadorVisionCamera.tsx`) y el canje
 * de un solo uso navega a la rutina: pantalla provisional no hay (S5, S7).
 */
export function RaizAdulto(): ReactElement {
  const [arranque, setArranque] = useState<Arranque>({ tipo: 'cargando' });

  useEffect(() => {
    let vigente = true;
    cargarSesion()
      .then(sesion => {
        if (!vigente) {
          return;
        }
        setArranque(sesion === null ? { tipo: 'sinVinculo' } : { tipo: 'conSesion', sesion });
      })
      .catch(() => {
        // Un almacén que falla no decide por el adulto: se queda en «sin
        // vínculo», que es el estado que ya sabe pedir el QR.
        if (vigente) {
          setArranque({ tipo: 'sinVinculo' });
        }
      });
    return () => {
      vigente = false;
    };
  }, []);

  const Componente =
    arranque.tipo === 'cargando' ? (
      <Pila.Screen name="Arrancando">{() => <Arrancando />}</Pila.Screen>
    ) : arranque.tipo === 'sinVinculo' ? (
      <Pila.Screen name="Arranque">
        {() => (
          <PantallaVinculoMontada
            canje={CANJE_VINCULO}
            secretos={secretos}
            almacen={almacen}
            /* S5: el canje navega — la sesión queda guardada por el gancho,
               acá entra con el token ya en el Keystore. */
            alVincular={sesionCanjeada =>
              setArranque({ tipo: 'conSesion', sesion: sesionCanjeada })
            }
          />
        )}
      </Pila.Screen>
    ) : (
      <TableroVivo sesion={arranque.sesion} />
    );

  return (
    <SafeAreaProvider>
      <NavigationContainer>
        <Pila.Navigator screenOptions={{ headerShown: false }}>{Componente}</Pila.Navigator>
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
