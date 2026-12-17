import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { ReactElement } from 'react';
import type { EstadoVisible } from '../dominio/estadoActividad';
import { PORTADORES } from '../dominio/estadoActividad';
import { SiluetaEstado } from './SiluetaEstado';
import { colores, espaciado, radio, tipografia, toque } from '../../tema';

export interface PropsTarjeta {
  hora: string;
  titulo: string;
  estado: EstadoVisible;
  /**
   * S3: la hora del `completedAt` que devolvió el servidor, ya formateada.
   * Mientras el PUT no respondió no llega ninguna: la tarjeta no inventa una.
   */
  horaCompletada?: string | undefined;
  /**
   * HU-019 / P12: tocar la tarjeta confirma que ya se hizo (S1). Pasando el
   * toque la tarjeta es el control: 48×48 y anunciada (S4).
   */
  onConfirmar?: (() => void) | undefined;
  /** S2: deshacer, visible sólo mientras la ventana de 10 s está abierta. */
  onDeshacer?: (() => void) | undefined;
  /** testID del anfitrión; por defecto `actividad-${estado}`. */
  idPrueba?: string;
}

/**
 * Una actividad de la rutina. Si se puede confirmar, LA TARJETA ES EL CONTROL:
 * el adulto mayor la toca y pasa a «Completada» al instante (S1). Cumplida y
 * con ventana abierta, el control propio es el chip «Deshacer».
 */
export function TarjetaActividad({
  hora,
  titulo,
  estado,
  horaCompletada,
  onConfirmar,
  onDeshacer,
  idPrueba,
}: PropsTarjeta): ReactElement {
  const portadores = PORTADORES[estado];
  const testID = idPrueba ?? `actividad-${estado}`;
  const confirmable = estado !== 'CUMPLIDA' && onConfirmar !== undefined;

  const contenido = (
    <View style={estilos.contenido}>
      <SiluetaEstado estado={estado} />
      <View style={estilos.texto}>
        <Text style={estilos.hora} allowFontScaling>
          {hora}
        </Text>
        <Text style={estilos.titulo} allowFontScaling>
          {titulo}
        </Text>
        <Text style={[estilos.estado, { color: portadores.colorTexto }]} allowFontScaling>
          {portadores.etiqueta}
        </Text>
        {estado === 'CUMPLIDA' && horaCompletada !== undefined ? (
          <Text style={estilos.horaCompletada} allowFontScaling>
            {`Hecha a las ${horaCompletada}`}
          </Text>
        ) : null}
      </View>
    </View>
  );

  if (confirmable) {
    // S4: la tarjeta entera es el control, con su rol, su etiqueta y una
    // pista que nombra la actividad — nunca «este botón».
    return (
      <Pressable
        onPress={onConfirmar}
        style={estilos.tarjeta}
        accessible
        accessibilityRole="button"
        accessibilityLabel={`${hora}, ${titulo}, ${portadores.etiqueta}`}
        accessibilityHint={`Marca que ya hiciste ${titulo}`}
        testID={testID}
      >
        {contenido}
      </Pressable>
    );
  }

  return (
    <View>
      <View
        style={estilos.tarjeta}
        accessible
        accessibilityRole="summary"
        accessibilityLabel={`${hora}, ${titulo}, ${portadores.etiqueta}`}
        testID={testID}
      >
        {contenido}
      </View>
      {onDeshacer !== undefined ? (
        <Pressable
          onPress={onDeshacer}
          style={estilos.chip}
          accessible
          accessibilityRole="button"
          accessibilityLabel={`Deshacer ${titulo}`}
          accessibilityHint={`Quita la marca de ${titulo}`}
        >
          <Text style={estilos.chipTexto} allowFontScaling>
            Deshacer
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const estilos = StyleSheet.create({
  tarjeta: {
    minHeight: toque.tarjeta,
    backgroundColor: colores.superficie,
    borderWidth: 2,
    borderColor: colores.linea,
    // S1 · patrón de fila: radio 18, relleno 18 × 20, separación entre bloques 16.
    borderRadius: radio.medio,
    paddingVertical: espaciado.lg + 2,
    paddingHorizontal: espaciado.xl,
    marginBottom: espaciado.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: espaciado.md + 2,
  },
  contenido: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: espaciado.md + 2,
  },
  texto: {
    flex: 1,
    gap: espaciado.xs,
  },
  hora: {
    fontSize: tipografia.cuerpoGrande,
    fontWeight: '800',
    color: colores.tinta,
    lineHeight: tipografia.cuerpoGrande * tipografia.interlineado,
  },
  titulo: {
    fontSize: tipografia.cuerpo,
    fontWeight: '700',
    color: colores.tinta,
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
  },
  estado: {
    fontSize: tipografia.etiqueta,
    fontWeight: '700',
    lineHeight: tipografia.etiqueta * tipografia.interlineado,
  },
  horaCompletada: {
    fontSize: tipografia.etiqueta,
    fontWeight: '700',
    color: colores.tintaSecundaria,
    lineHeight: tipografia.etiqueta * tipografia.interlineado,
  },
  chip: {
    // S1: botón pequeño del sistema (52 de alto, radio 14).
    minHeight: toque.botonMini,
    alignSelf: 'flex-start',
    borderRadius: radio.chico,
    borderWidth: 2,
    // S10: el verde del estado, nunca el rojo del SOS.
    borderColor: colores.exito,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: espaciado.lg,
    // La separación con la tarjeta de arriba la da su `marginBottom` (12 ≥ 8);
    // la de abajo, la propia del chip.
    marginBottom: espaciado.md,
  },
  chipTexto: {
    fontSize: tipografia.cuerpo,
    fontWeight: '700',
    color: colores.exito,
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
  },
});
