import { Pressable, StyleSheet, Text } from 'react-native';
import type { ReactElement } from 'react';
import { colores, radio, tipografia, toque } from '../../tema';

/**
 * P23 · la entrada a la ubicación del adulto, a UN toque desde la rutina
 * (SN-6: nada de gestos ocultos; SN-11: navegación con botones grandes con
 * texto). La compone el NAVEGADOR junto a la entrada de la bitácora — ni
 * una ni otra roba el lugar de la banda del SOS (SN-10).
 */
export interface PropsEntradaUbicacion {
  onAbrir: () => void;
}

export function EntradaUbicacion({ onAbrir }: PropsEntradaUbicacion): ReactElement {
  return (
    <Pressable
      onPress={onAbrir}
      accessibilityRole="button"
      accessibilityLabel="Mi ubicación"
      accessibilityHint="Muestra el permiso de tu ubicación"
      style={estilos.entrada}
      testID="entrada-ubicacion"
    >
      <Text style={estilos.texto} allowFontScaling>
        Mi ubicación
      </Text>
    </Pressable>
  );
}

const estilos = StyleSheet.create({
  entrada: {
    minHeight: toque.botonAuxiliar,
    borderRadius: radio.medio,
    backgroundColor: colores.superficie,
    borderWidth: 2,
    borderColor: colores.linea,
    alignItems: 'center',
    justifyContent: 'center',
  },
  texto: {
    fontSize: tipografia.cuerpoGrande,
    fontWeight: '700',
    color: colores.tinta,
    lineHeight: tipografia.cuerpoGrande * tipografia.interlineado,
  },
});
