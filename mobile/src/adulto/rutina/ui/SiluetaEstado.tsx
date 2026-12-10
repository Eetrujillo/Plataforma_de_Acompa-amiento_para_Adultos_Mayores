import { StyleSheet, View, type ViewStyle } from 'react-native';
import type { ReactElement } from 'react';
import { PORTADORES, type EstadoVisible } from '../dominio/estadoActividad';
import { colores, radio, toque } from '../../tema';

/**
 * SN-4: el estado se distingue por forma, no por color. Tres siluetas distintas
 * —círculo lleno, círculo punteado y triángulo— dibujadas con Views, sin sumar
 * una librería de íconos ni depender de una fuente.
 */

const TAMANO_FORMA = {
  circulo: 26,
  borde: 3,
  baseTriangulo: 13,
  altoTriangulo: 24,
} as const;

/** Un bloque por estado: los portadores y sus colores son constantes del tema. */
const estilos = StyleSheet.create({
  cajaParaHoy: {
    width: toque.minimo,
    height: toque.minimo,
    borderRadius: radio.redondo,
    backgroundColor: colores.infoFondo,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cajaCumplida: {
    width: toque.minimo,
    height: toque.minimo,
    borderRadius: radio.redondo,
    backgroundColor: colores.exitoFondo,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cajaVencida: {
    width: toque.minimo,
    height: toque.minimo,
    borderRadius: radio.redondo,
    backgroundColor: colores.avisoFondo,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circuloPunteado: {
    width: TAMANO_FORMA.circulo,
    height: TAMANO_FORMA.circulo,
    borderRadius: TAMANO_FORMA.circulo / 2,
    borderWidth: TAMANO_FORMA.borde,
    borderColor: colores.info,
    borderStyle: 'dashed',
    backgroundColor: 'transparent',
  },
  circuloSolido: {
    width: TAMANO_FORMA.circulo,
    height: TAMANO_FORMA.circulo,
    borderRadius: TAMANO_FORMA.circulo / 2,
    borderWidth: TAMANO_FORMA.borde,
    borderColor: colores.exito,
    borderStyle: 'solid',
    backgroundColor: colores.exito,
  },
  triangulo: {
    width: 0,
    height: 0,
    borderLeftWidth: TAMANO_FORMA.baseTriangulo,
    borderRightWidth: TAMANO_FORMA.baseTriangulo,
    borderBottomWidth: TAMANO_FORMA.altoTriangulo,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderBottomColor: colores.aviso,
  },
});

const CAJA_POR_ESTADO: Record<EstadoVisible, ViewStyle> = {
  PARA_HOY: estilos.cajaParaHoy,
  CUMPLIDA: estilos.cajaCumplida,
  VENCIDA: estilos.cajaVencida,
};

const FORMA_POR_ESTADO = {
  circuloSolido: estilos.circuloSolido,
  circuloPunteado: estilos.circuloPunteado,
  triangulo: estilos.triangulo,
} as const;

export function SiluetaEstado({ estado }: { estado: EstadoVisible }): ReactElement {
  const portadores = PORTADORES[estado];
  return (
    <View style={CAJA_POR_ESTADO[estado]} aria-hidden>
      <View style={FORMA_POR_ESTADO[portadores.forma]} />
    </View>
  );
}
