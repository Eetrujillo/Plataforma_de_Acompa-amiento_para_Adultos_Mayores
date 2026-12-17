import { Pressable, StyleSheet, Text } from 'react-native';
import type { ReactElement } from 'react';
import { colores, radio, tipografia, toque } from '../../tema';

/**
 * P20 · T3: la entrada a la bitácora del adulto, a UN toque desde la rutina.
 * Botón grande con texto visible (SN-6: nada de gestos ocultos; SN-11:
 * navegación con botones grandes). Lo compone el NAVEGADOR dentro de la
 * pantalla de la rutina — el slice dueño es este, y el lugar de la entrada
 * no roba ni tapa la banda del SOS (SN-10), que sigue al pie de la rutina.
 */
export interface PropsEntradaBitacora {
  onAbrir: () => void;
}

export function EntradaBitacora({ onAbrir }: PropsEntradaBitacora): ReactElement {
  return (
    <Pressable
      onPress={onAbrir}
      accessibilityRole="button"
      accessibilityLabel="Mi bitácora"
      accessibilityHint="Muestra las notas que tu familia escribió de tu día"
      style={estilos.entrada}
      testID="entrada-bitacora"
    >
      <Text style={estilos.texto} allowFontScaling>
        Mi bitácora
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
