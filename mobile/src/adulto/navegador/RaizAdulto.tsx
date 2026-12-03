import type { ReactElement } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { PantallaRutina } from '../rutina/ui/PantallaRutina';
import { colores, espaciado, tipografia } from '../tema';
import { USE_RUTINA, sesionActual } from './composicion';

/**
 * Navegador raíz del binario ADULTO MAYOR. Uno solo por binario (F2): este
 * archivo no importa nada de `src/familiar` y una regla de eslint lo impide.
 *
 * SN-12: la rutina es la pantalla inicial y ninguna otra se abre sola.
 */
const Pila = createNativeStackNavigator();

function Raiz(): ReactElement {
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
  } = USE_RUTINA();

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
    />
  );
}

/**
 * Sin vínculo no hay rutina: P10 (canje del QR, HU-009) es la puerta y todavía
 * no está construida. Se dice en vez de mostrar una agenda vacía, que el adulto
 * mayor leería como «no tengo nada que hacer hoy».
 */
export function RaizAdulto(): ReactElement {
  const Componente = sesionActual() === null ? SinVinculo : Raiz;

  return (
    <SafeAreaProvider>
      <NavigationContainer>
        <Pila.Navigator screenOptions={{ headerShown: false }}>
          <Pila.Screen name="Rutina" component={Componente} />
        </Pila.Navigator>
      </NavigationContainer>
    </SafeAreaProvider>
  );
}

export function SinVinculo(): ReactElement {
  return (
    <View style={estilos.centro}>
      <Text style={estilos.texto} allowFontScaling>
        Pídele el código a tu familiar.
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
