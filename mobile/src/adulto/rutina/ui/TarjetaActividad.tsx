import { StyleSheet, Text, View } from 'react-native';
import type { ReactElement } from 'react';
import type { EstadoVisible } from '../dominio/estadoActividad';
import { PORTADORES } from '../dominio/estadoActividad';
import { SiluetaEstado } from './SiluetaEstado';
import { colores, espaciado, radio, tipografia, toque } from '../../tema';

export interface PropsTarjeta {
  hora: string;
  titulo: string;
  estado: EstadoVisible;
}

/**
 * Una actividad de la rutina. Hoy no es un control: no tiene acción propia
 * porque «Ya lo hice» es P12 (HU-019) y todavía no hay dónde escribirlo (R4-1).
 * Un botón muerto en una emergencia es peor que un botón ausente.
 */
export function TarjetaActividad({ hora, titulo, estado }: PropsTarjeta): ReactElement {
  const portadores = PORTADORES[estado];

  return (
    <View
      style={estilos.tarjeta}
      accessible
      accessibilityRole="summary"
      accessibilityLabel={`${hora}, ${titulo}, ${portadores.etiqueta}`}
      testID={`actividad-${estado}`}
    >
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
      </View>
    </View>
  );
}

const estilos = StyleSheet.create({
  tarjeta: {
    minHeight: toque.tarjeta,
    backgroundColor: colores.superficie,
    borderWidth: 2,
    borderColor: colores.linea,
    borderRadius: radio.grande,
    paddingVertical: espaciado.md,
    paddingHorizontal: espaciado.lg,
    marginBottom: espaciado.md,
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
  },
});
