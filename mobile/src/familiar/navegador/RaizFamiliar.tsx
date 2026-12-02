import type { ReactElement } from 'react';
import { StyleSheet, Text, View } from 'react-native';

/**
 * Navegador raíz del binario FAMILIAR. Es un esqueleto: las pantallas del panel
 * son otro trabajo y NO comparten componentes ni tema con el binario del adulto
 * mayor (F2). Por eso estiliza acá y no importa `src/adulto/`.
 */
export function RaizFamiliar(): ReactElement {
  return (
    <View style={estilos.centro}>
      <Text style={estilos.texto} allowFontScaling>
        Panel del familiar
      </Text>
    </View>
  );
}

const estilos = StyleSheet.create({
  centro: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  texto: { fontSize: 20 },
});
