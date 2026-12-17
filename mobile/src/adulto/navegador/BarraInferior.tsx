import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { ReactElement } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colores, espaciado, radio, tipografia, toque } from '../tema';

/**
 * S1/S2/S5 · barra de navegación inferior del binario del adulto mayor.
 * Cuatro destinos fijos del sistema (design/system.md § Navegación inferior):
 * Rutina · Auxilio · Bitácora · Ubicación, en ese orden.
 *
 * Los controles de esta app son botones con texto — no hay librería de íconos
 * ni SVG —: cada destino lleva su etiqueta de texto de 20 px, nunca ícono solo
 * (regla 8 de la skill senior). La columna entera es el área táctil (flex 1,
 * alto mínimo 84), el activo va en `tinta` con peso 700 y barra indicadora de
 * 4 px arriba de la etiqueta; el inactivo, en `tintaSecundaria`.
 */
export type DestinoAdulto = 'Rutina' | 'Auxilio' | 'Bitacora' | 'Ubicacion';

export interface PropsBarraInferior {
  /** Destino que corresponde a la pantalla montada. */
  activo: DestinoAdulto;
  /** Se llama sólo al tocar un destino distinto del activo. */
  onNavegar: (destino: DestinoAdulto) => void;
}

const DESTINOS: readonly { clave: DestinoAdulto; etiqueta: string }[] = [
  { clave: 'Rutina', etiqueta: 'Rutina' },
  { clave: 'Auxilio', etiqueta: 'Auxilio' },
  { clave: 'Bitacora', etiqueta: 'Bitácora' },
  { clave: 'Ubicacion', etiqueta: 'Ubicación' },
];

export function BarraInferior({ activo, onNavegar }: PropsBarraInferior): ReactElement {
  const insets = useSafeAreaInsets();

  return (
    <View style={[estilos.barra, { paddingBottom: espaciado.sm + insets.bottom }]} testID={`barra-inferior-${activo}`}>
      {DESTINOS.map(destino => {
        const esActivo = destino.clave === activo;
        return (
          <Pressable
            key={destino.clave}
            onPress={() => {
              if (esActivo) {
                return;
              }
              onNavegar(destino.clave);
            }}
            accessibilityRole="button"
            accessibilityLabel={destino.etiqueta}
            accessibilityState={{ selected: esActivo }}
            style={estilos.destino}
            testID={`destino-${destino.clave}`}
          >
            <View
              style={[estilos.indicador, esActivo ? estilos.indicadorActivo : null]}
              testID={`indicador-${destino.clave}`}
            />
            <Text
              style={[estilos.etiqueta, esActivo ? estilos.etiquetaActiva : estilos.etiquetaInactiva]}
              allowFontScaling
            >
              {destino.etiqueta}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const estilos = StyleSheet.create({
  barra: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: toque.separacion,
    backgroundColor: colores.superficie,
    borderTopWidth: 1,
    borderTopColor: colores.linea,
    paddingHorizontal: espaciado.md,
    paddingTop: espaciado.sm,
  },
  destino: {
    flex: 1,
    minHeight: 84,
    borderRadius: radio.chico,
    alignItems: 'center',
    justifyContent: 'center',
    gap: espaciado.xs,
  },
  indicador: {
    width: 28,
    height: 4,
    borderRadius: radio.redondo,
    backgroundColor: 'transparent',
  },
  indicadorActivo: {
    backgroundColor: colores.tinta,
  },
  etiqueta: {
    fontSize: tipografia.etiqueta,
    lineHeight: tipografia.etiqueta * tipografia.interlineado,
    textAlign: 'center',
  },
  etiquetaActiva: {
    color: colores.tinta,
    fontWeight: '700',
  },
  etiquetaInactiva: {
    color: colores.tintaSecundaria,
    fontWeight: '400',
  },
});
