import type { ReactElement } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colores, espaciado, radio, tipografia } from '../tema';

/**
 * S1/S2: la barra de navegación inferior del binario FAMILIAR. Replica el
 * `nav.tabs` de los artboards (`design/cuidador-flujo/hu-005-panel-familiar.html`)
 * y de `design/system.md` («Navegación inferior»): cuatro destinos fijos
 * —Inicio · Rutina · Bitácora · Familia—, columnas de igual ancho, alto
 * mínimo 64, etiqueta de 16 y el activo en `tinta` con peso 700 más su barra
 * indicadora; el inactivo en `tintaSecundaria`.
 *
 * El binario no tiene librería de íconos ni SVG: cada destino es un botón con
 * su etiqueta de texto (nunca un ícono solo). La barra NO decide qué vista se
 * ve: lo avisa por `alElegir` y recibe cuál está activa. Quien la monta es el
 * contenedor de las vistas de sesión, una sola vez, no una por pantalla.
 */

/** Los cuatro destinos del sistema, en el orden aprobado. */
export type DestinoFamiliar = 'inicio' | 'rutina' | 'bitacora' | 'familia';

/** Alto mínimo de cada columna: 64 del sistema (el mínimo táctil es 48). */
const ALTO_DE_DESTINO = 64;
/** Barra indicadora del destino activo: 4 px arriba de la etiqueta. */
const ALTO_DE_INDICADOR = 4;

const DESTINOS: ReadonlyArray<{ destino: DestinoFamiliar; etiqueta: string }> = [
  { destino: 'inicio', etiqueta: 'Inicio' },
  { destino: 'rutina', etiqueta: 'Rutina' },
  { destino: 'bitacora', etiqueta: 'Bitácora' },
  { destino: 'familia', etiqueta: 'Familia' },
];

export interface PropsBarraInferior {
  /** Cuál de los cuatro destinos corresponde a la vista que se está mirando. */
  activo: DestinoFamiliar;
  /** El toque de un destino: quien monta la barra decide la vista. */
  alElegir(destino: DestinoFamiliar): void;
}

export function BarraInferior({ activo, alElegir }: PropsBarraInferior): ReactElement {
  return (
    <View style={estilos.barra} testID="barra-inferior">
      {DESTINOS.map(({ destino, etiqueta }) => {
        const seleccionado = destino === activo;
        return (
          <Pressable
            key={destino}
            style={estilos.destino}
            accessibilityRole="button"
            accessibilityLabel={etiqueta}
            accessibilityHint="Cambia de sección en la aplicación"
            accessibilityState={{ selected: seleccionado }}
            testID={`destino-${destino}`}
            onPress={() => alElegir(destino)}
          >
            <View
              testID={`indicador-${destino}`}
              style={[estilos.indicador, seleccionado ? estilos.indicadorActivo : estilos.indicadorApagado]}
            />
            <Text
              style={[
                estilos.etiqueta,
                seleccionado ? estilos.etiquetaActiva : estilos.etiquetaInactiva,
              ]}
              allowFontScaling
            >
              {etiqueta}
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
    gap: espaciado.sm,
    backgroundColor: colores.superficie,
    borderTopWidth: 1,
    borderTopColor: colores.linea,
    paddingHorizontal: espaciado.md,
    paddingTop: espaciado.sm,
    paddingBottom: espaciado.sm,
  },
  destino: {
    flex: 1,
    minHeight: ALTO_DE_DESTINO,
    alignItems: 'center',
    justifyContent: 'center',
    gap: espaciado.xs,
    borderRadius: radio.chico,
    paddingVertical: espaciado.sm,
    paddingHorizontal: espaciado.xs,
  },
  indicador: {
    height: ALTO_DE_INDICADOR,
    width: espaciado.xxl,
    borderRadius: ALTO_DE_INDICADOR / 2,
  },
  indicadorActivo: {
    backgroundColor: colores.tinta,
  },
  indicadorApagado: {
    backgroundColor: 'transparent',
  },
  etiqueta: {
    fontSize: tipografia.cuerpoSecundario,
    lineHeight: tipografia.cuerpoSecundario * 1.2,
  },
  etiquetaActiva: {
    color: colores.tinta,
    fontWeight: '700',
  },
  etiquetaInactiva: {
    color: colores.tintaSecundaria,
    fontWeight: '600',
  },
});
