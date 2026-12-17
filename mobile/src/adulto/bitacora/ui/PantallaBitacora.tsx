import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { ReactElement } from 'react';
import type { EstadoBitacora } from './useBitacora';
import { horaDeLaNota } from '../../../compartido/bitacora/nota';
import { colores, espaciado, radio, tipografia, toque } from '../../tema';

/**
 * P20 · bitácora del día del ADULTO MAYOR (S9, S10). Pantalla presentacional
 * del binario senior: el estado lo lleva el gancho (`useBitacora`).
 *
 * POR QUÉ EL ADULTO SÓLO LEE: el contrato `docs/logbook-api.md` § «Quién
 * puede leer» abre las dos rutas de lectura a su sesión (`SENIOR_SELF`),
 * pero el `POST` de una sesión `SENIOR` es `403 FORBIDDEN` — la escritura es
 * de la familia. La UI no ofrece lo que el contrato prohíbe: no hay
 * compositor, no hay edición, no hay borrado, no hay campo de texto (SN-5,
 * cero credenciales; S10, nada se persiste fuera de la bóveda).
 *
 * POR QUÉ EL SOS NO SE TOCA (SN-10): la banda inferior queda RESERVADA en
 * todos los estados y el navegador la sostiene con el botón del SOS del
 * binario — siempre visible, sin scroll, sin menú, nunca detrás de modal.
 * Ningún contenido de la bitácora la tapa: la lista vive entre la cabecera
 * y la banda.
 *
 * Reglas que se clavan acá: el día y las notas llegan en el orden del
 * SERVIDOR y no se reordenan (S4); la hora de la nota es la de `createdAt`
 * del servidor resuelta en la zona del PERFIL (RG-5); un día sin notas es
 * texto accionable, no un error (S5); los cuatro estados de RG-4; el
 * mensaje del error es el del sobre, nunca uno inventado (RG-2); texto ≥
 * 20pt, títulos ≥ 28pt, controles ≥ 48×48 (SN-1, SN-2).
 */
export interface PropsPantallaBitacora {
  /** La zona del PERFIL: con ella se muestra la hora que selló el servidor (RG-5). */
  zonaDelPerfil: string;
  estado: EstadoBitacora;
  /** RG-4: la ÚNICA salida del estado de error. */
  alReintentar(): void;
  /** T4: la vuelta. El control vive en la cabecera y no se despide. */
  alRegresar(): void;
  /**
   * P14 S1 (SN-10): el SOS no queda detrás de la bitácora — la banda reserva
   * su zona y lo sostiene si el navegador lo manda, como en la ficha.
   */
  botonSos?: ReactElement;
}

export function PantallaBitacora({
  zonaDelPerfil,
  estado,
  alReintentar,
  alRegresar,
  botonSos,
}: PropsPantallaBitacora): ReactElement | null {
  if (estado.tipo === 'sesionVencida') {
    // P16a: nada de una bitácora que mienta; el navegador arma la salida.
    return null;
  }

  return (
    <View style={estilos.pantalla} testID="pantalla-bitacora">
      <View style={estilos.cabecera}>
        <Text style={estilos.titulo} accessibilityRole="header" allowFontScaling>
          Mi bitácora
        </Text>
        <Pressable
          onPress={alRegresar}
          accessibilityRole="button"
          accessibilityLabel="Volver a tu rutina"
          accessibilityHint="Regresa a tu rutina del día"
          style={estilos.volver}
          testID="boton-volver-bitacora"
        >
          <Text style={estilos.volverTexto} allowFontScaling>
            Volver a tu rutina
          </Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={estilos.contenido}>
        {estado.tipo === 'cargando' ? (
          <Text style={estilos.estado} accessibilityLiveRegion="polite" allowFontScaling>
            Cargando tu bitácora…
          </Text>
        ) : null}

        {estado.tipo === 'error' ? (
          <View style={estilos.bloque} role="status">
            <Text style={estilos.frase} allowFontScaling>
              {estado.mensaje}
            </Text>
            {/* RG-4: un error, UNA sola salida. Nada de dos caminos. */}
            <Pressable
              onPress={alReintentar}
              accessibilityRole="button"
              accessibilityLabel="Probar de vuelta"
              accessibilityHint="Vuelve a leer las notas de tu día"
              style={estilos.boton}
            >
              <Text style={estilos.botonTexto} allowFontScaling>
                Probar de vuelta
              </Text>
            </Pressable>
          </View>
        ) : null}

        {estado.tipo === 'exito' && estado.notas.length === 0 ? (
          <View style={estilos.bloque}>
            <Text style={estilos.estado} allowFontScaling>
              Todavía no hay notas de este día
            </Text>
            <Text style={estilos.estado} allowFontScaling>
              Tu familia puede escribirte cómo te fue.
            </Text>
          </View>
        ) : null}

        {estado.tipo === 'exito' && estado.notas.length > 0 ? (
          <Text style={estilos.dia} allowFontScaling accessibilityLabel="Día de la bitácora">
            {estado.dia}
          </Text>
        ) : null}

        {estado.tipo === 'exito' &&
          estado.notas.map(nota => (
            <View
              key={nota.id}
              style={estilos.tarjeta}
              accessible
              accessibilityRole="summary"
              accessibilityLabel={`${horaDeLaNota(nota.createdAt, zonaDelPerfil)}, ${nota.content}`}
              testID={`nota-${nota.id}`}
            >
              <Text style={estilos.hora} allowFontScaling>
                {horaDeLaNota(nota.createdAt, zonaDelPerfil)}
              </Text>
              <Text style={estilos.contenidoDeNota} allowFontScaling>
                {nota.content}
              </Text>
            </View>
          ))}
      </ScrollView>

      {/* SN-10: la banda reservada del SOS, igual que en la rutina y la
       * ficha. Sin botón queda el hueco declarado y oculto para TalkBack;
       * cuando el navegador lo sostiene, es el control real del binario. */}
      {botonSos === undefined ? (
        <View
          style={estilos.bandaSos}
          testID="banda-sos-bitacora"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        />
      ) : (
        <View style={estilos.bandaSos} testID="banda-sos-bitacora">
          {botonSos}
        </View>
      )}
    </View>
  );
}

const estilos = StyleSheet.create({
  pantalla: {
    flex: 1,
    backgroundColor: colores.fondo,
    // S1: margen lateral de pantalla 24 (espaciado.xl + 4).
    paddingHorizontal: espaciado.xl + 4,
  },
  cabecera: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: espaciado.sm,
    // S1: aire superior (16) y separación entre bloques (16).
    marginTop: espaciado.lg,
    marginBottom: espaciado.lg,
  },
  titulo: {
    fontSize: tipografia.titulo,
    fontWeight: '700',
    color: colores.tinta,
    lineHeight: tipografia.titulo * tipografia.interlineado,
  },
  volver: {
    minHeight: toque.botonAuxiliar,
    borderRadius: radio.medio,
    backgroundColor: colores.superficie,
    borderWidth: 2,
    borderColor: colores.linea,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: espaciado.lg,
  },
  volverTexto: {
    fontSize: tipografia.cuerpoGrande,
    fontWeight: '700',
    color: colores.tinta,
    lineHeight: tipografia.cuerpoGrande * tipografia.interlineado,
  },
  contenido: {
    paddingBottom: espaciado.xxl,
  },
  dia: {
    fontSize: tipografia.cuerpo,
    color: colores.tintaSecundaria,
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
    marginBottom: espaciado.sm,
  },
  estado: {
    fontSize: tipografia.cuerpo,
    color: colores.tinta,
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
  },
  bloque: {
    gap: espaciado.lg,
  },
  frase: {
    fontSize: tipografia.cuerpo,
    fontWeight: '700',
    color: colores.tinta,
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
  },
  boton: {
    minHeight: toque.boton,
    borderRadius: radio.medio,
    backgroundColor: colores.exito,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: espaciado.lg,
  },
  botonTexto: {
    fontSize: tipografia.cuerpoGrande,
    fontWeight: '700',
    color: colores.superficie,
    lineHeight: tipografia.cuerpoGrande * tipografia.interlineado,
  },
  tarjeta: {
    // S1 · patrón de fila: radio 18, borde 2, relleno 18 × 20, alto mínimo 96.
    backgroundColor: colores.superficie,
    borderColor: colores.linea,
    borderWidth: 2,
    borderRadius: radio.medio,
    paddingVertical: espaciado.lg + 2,
    paddingHorizontal: espaciado.xl,
    marginBottom: espaciado.lg,
    minHeight: toque.tarjeta,
    gap: espaciado.xs,
  },
  hora: {
    fontSize: tipografia.cuerpo,
    color: colores.tintaSecundaria,
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
  },
  contenidoDeNota: {
    fontSize: tipografia.cuerpo,
    color: colores.tinta,
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
  },
  bandaSos: {
    // Alto del control más grande del binario (SN-2): la zona del SOS queda
    // reservada aunque la bitácora sea sólo lectura.
    minHeight: toque.boton,
    marginTop: espaciado.sm,
    // S1: aire inferior antes de la barra de pestañas (16).
    marginBottom: espaciado.lg,
  },
});
