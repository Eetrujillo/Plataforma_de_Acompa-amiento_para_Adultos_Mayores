import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { PantallaRutina } from '../rutina/ui/PantallaRutina';
import { BotonSos } from '../sos/ui/BotonSos';
import type { SesionSenior } from '../../compartido/sesion/sesion';
import { colores, espaciado, tipografia } from '../tema';
import { USE_RUTINA, CANJE_VINCULO, almacen, cargarSesion, secretos } from './composicion';
import { PantallaVinculoMontada } from '../vinculo/adaptadorVisionCamera';

/**
 * Navegador raíz del binario ADULTO MAYOR. Uno solo por binario (F2): este
 * archivo no importa nada de `src/familiar` y una regla de eslint lo impide.
 *
 * SN-12: la rutina es la pantalla inicial y ninguna otra se abre sola.
 *
 * S5 (HU-009): la sesión se lee de forma asíncrona —el token vive en el
 * Keystore— y ocurre UNA vez al abrir la app. Mientras corre, este
 * navegador muestra el estado de arranque: no se decide «sin vínculo» por
 * una lectura que todavía no terminó. El canje (PantallaVinculo) se monta
 * acá en `sinVinculo`: pantalla + adaptador de escaneo v4
 * (`vinculo/adaptadorVisionCamera.tsx`), y el éxito navega a la rutina.
 */
const Pila = createNativeStackNavigator();

type Arranque =
  | { tipo: 'cargando' }
  | { tipo: 'sinVinculo' }
  | { tipo: 'conSesion'; sesion: SesionSenior };

/**
 * Componente separado para llamar el gancho con la sesión ya resuelta: las
 * reglas de los ganchos no permiten condicionar la llamada.
 */
function RutinaViva({ sesion }: { sesion: SesionSenior }): ReactElement {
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
      /* P14: el control más crítico del producto ve desde el arranque de la
       * rutina — siempre visible, dentro de la banda reservada (S1). */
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
      <Arrancando />
    ) : arranque.tipo === 'sinVinculo' ? (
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
    ) : (
      <RutinaViva sesion={arranque.sesion} />
    );

  return (
    <SafeAreaProvider>
      <NavigationContainer>
        <Pila.Navigator screenOptions={{ headerShown: false }}>
          <Pila.Screen name="Arranque">{() => Componente}</Pila.Screen>
        </Pila.Navigator>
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
