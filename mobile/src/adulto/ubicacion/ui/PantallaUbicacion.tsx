import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { ReactElement } from 'react';
import type { EstadoConsentimiento } from './useConsentimientoUbicacion';
import type { ConsentimientoUbicacion } from '../dominio/consentimiento';
import type { EstadoEnvio } from '../dominio/envio';
import { instanteLegible } from './instanteLegible';
import { colores, espaciado, radio, tipografia, toque } from '../../tema';

/**
 * P23 · la pantalla de ubicación del ADULTO MAYOR (T1: S1, S2, S3 — y la
 * banda del envío de T2: S5). Pantalla presentacional: el estado lo llevan
 * los dos ganchos (`useConsentimientoUbicacion`, `useEnvioUbicacion`).
 *
 * LEY 1581 (S2): la finalidad se lee ANTES del botón que otorga — «Tu
 * familia ve dónde estás para ayudarte» — y la revocación está a la vista
 * siempre: un permiso que no se puede quitar no es un permiso entendido.
 *
 * EL CONTRATO NO TIENE LECTURA DEL CONSENTIMIENTO (S1): sólo el `POST` y el
 * `DELETE` responden el sobre, así que el par de instantes aparece con el
 * primer acto hecho en esta pantalla y NUNCA se finge uno. Lo que sí sabe
 * decir la pantalla sin mentir es el ESTADO DEL ENVÍO que el servidor
 * reporta (S3): el `403 LOCATION_CONSENT_REQUIRED` llega con su mensaje del
 * sobre y la banda lo muestra tal cual (RG-2).
 *
 * EL SOS NO SE TOCA (SN-10): la banda inferior queda RESERVADA en todos los
 * estados, igual que en la rutina, la ficha y la bitácora — nunca detrás de
 * esta pantalla ni de un permiso del sistema.
 *
 * NUNCA SE MUESTRA (SN-6, RG-1, S8): ni el id del perfil, ni un código de
 * error, ni una coordenada — el par de instantes se muestra en la zona del
 * perfil (RG-5) y las coordenadas viajan, no se pintan.
 */
export interface PropsPantallaUbicacion {
  /** La zona del PERFIL: con ella se muestra el instante que selló el servidor (RG-5). */
  zonaDelPerfil: string;
  consentimiento: {
    estado: EstadoConsentimiento;
    /** S1: el `POST` sin cuerpo. */
    otorgar: () => void;
    /** S3: el `DELETE` que fija `revokedAt` y borra los puntos del servidor. */
    revocar: () => void;
  };
  envio: {
    estado: EstadoEnvio;
    /** S5: pide el permiso del sistema con el diálogo, desde una acción visible. */
    habilitarPermiso: () => void;
    /** Reintenta el ciclo ahora — la cadencia sigue siendo la del envío. */
    enviarAhora: () => void;
  };
  /** T4: la vuelta a la rutina. El control vive en la cabecera. */
  alRegresar: () => void;
  /**
   * P14 S1 (SN-10): el SOS no queda detrás de la ubicación — la banda
   * reserva su zona y la sostiene el navegador con el botón del binario.
   */
  botonSos?: ReactElement;
}

/** La frase del corte decidido en pantalla (revocar): producto, no sobre. */
const FRASE_REVOCADO = 'Tu ubicación ya no se envía.';

function parLegible(par: ConsentimientoUbicacion, zona: string): { dado: string; quitado: string } {
  return {
    dado: par.grantedAt === null ? '' : instanteLegible(par.grantedAt, zona),
    quitado: par.revokedAt === null ? '' : instanteLegible(par.revokedAt, zona),
  };
}

export function PantallaUbicacion({
  zonaDelPerfil,
  consentimiento,
  envio,
  alRegresar,
  botonSos,
}: PropsPantallaUbicacion): ReactElement | null {
  if (consentimiento.estado.tipo === 'sesionVencida') {
    // P16a: nada de una pantalla que mienta; el navegador arma la salida.
    return null;
  }

  const par =
    consentimiento.estado.tipo === 'exito'
      ? parLegible(consentimiento.estado.consentimiento, zonaDelPerfil)
      : null;
  const cambiando = consentimiento.estado.tipo === 'cambiando';

  return (
    <View style={estilos.pantalla} testID="pantalla-ubicacion">
      <View style={estilos.cabecera}>
        <Text style={estilos.titulo} accessibilityRole="header" allowFontScaling>
          Tu ubicación
        </Text>
        <Pressable
          onPress={alRegresar}
          accessibilityRole="button"
          accessibilityLabel="Volver a tu rutina"
          accessibilityHint="Regresa a tu rutina del día"
          style={estilos.volver}
          testID="boton-volver-ubicacion"
        >
          <Text style={estilos.volverTexto} allowFontScaling>
            Volver a tu rutina
          </Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={estilos.contenido}>
        {/* S5: el estado del envío que el SERVIDOR reporta, con texto y no
         * spinner (RG-4). La acción cambia según lo que el estado pide. */}
        <View style={estilos.bloque} testID="banda-envio">
          {envio.estado.tipo === 'consultando' ? (
            <Text style={estilos.texto} accessibilityLiveRegion="polite" allowFontScaling>
              Revisando tu ubicación…
            </Text>
          ) : null}
          {envio.estado.tipo === 'activo' ? (
            <Text style={estilos.texto} allowFontScaling>
              Tu ubicación se está enviando.
            </Text>
          ) : null}
          {envio.estado.tipo === 'sinPermiso' ? (
            <>
              <Text style={estilos.texto} allowFontScaling>
                Tu ubicación no se está enviando.
              </Text>
              <Text style={estilos.textoSecundario} allowFontScaling>
                Da el permiso de ubicación en tu teléfono.
              </Text>
              <Pressable
                onPress={envio.habilitarPermiso}
                accessibilityRole="button"
                accessibilityLabel="Habilitar ubicación"
                accessibilityHint="Pide el permiso de ubicación a tu teléfono"
                style={[estilos.botonSecundario, estilos.botonAccion]}
                testID="boton-habilitar-permiso"
              >
                <Text style={estilos.botonSecundarioTexto} allowFontScaling>
                  Habilitar ubicación
                </Text>
              </Pressable>
            </>
          ) : null}
          {envio.estado.tipo === 'sinMedicion' ? (
            <>
              <Text style={estilos.texto} allowFontScaling>
                Tu ubicación todavía no llegó.
              </Text>
              <Text style={estilos.textoSecundario} allowFontScaling>
                Tu teléfono no ha podido medir dónde estás.
              </Text>
              <Pressable
                onPress={envio.enviarAhora}
                accessibilityRole="button"
                accessibilityLabel="Probar ahora"
                accessibilityHint="Intenta enviar tu ubicación otra vez"
                style={[estilos.botonSecundario, estilos.botonAccion]}
              >
                <Text style={estilos.botonSecundarioTexto} allowFontScaling>
                  Probar ahora
                </Text>
              </Pressable>
            </>
          ) : null}
          {envio.estado.tipo === 'sinConsentimiento' ? (
            <Text style={estilos.texto} allowFontScaling>
              {envio.estado.frase ?? FRASE_REVOCADO}
            </Text>
          ) : null}
          {envio.estado.tipo === 'falla' ? (
            <>
              <Text style={estilos.texto} allowFontScaling>
                {envio.estado.frase}
              </Text>
              <Pressable
                onPress={envio.enviarAhora}
                accessibilityRole="button"
                accessibilityLabel="Probar de vuelta"
                accessibilityHint="Intenta enviar tu ubicación otra vez"
                style={[estilos.botonSecundario, estilos.botonAccion]}
              >
                <Text style={estilos.botonSecundarioTexto} allowFontScaling>
                  Probar de vuelta
                </Text>
              </Pressable>
            </>
          ) : null}
        </View>

        {/* S2: la finalidad ANTES del botón que otorga — sin texto que
         * explique el para qué no se otorga (ley-1581). */}
        <View style={estilos.tarjeta}>
          <Text style={estilos.textoFinalidad} allowFontScaling testID="texto-finalidad">
            Tu familia ve dónde estás para ayudarte.
          </Text>
          <Text style={estilos.textoSecundario} allowFontScaling>
            Puedes quitar el permiso cuando quieras.
          </Text>

          {consentimiento.estado.tipo === 'inicial' ? (
            <Text style={estilos.textoSecundario} allowFontScaling>
              Aquí puedes dar o quitar el permiso.
            </Text>
          ) : null}
          {cambiando ? (
            <Text style={estilos.textoSecundario} allowFontScaling>
              Cambiando tu permiso…
            </Text>
          ) : null}
          {consentimiento.estado.tipo === 'error' ? (
            <View style={estilos.bloqueError} role="status">
              <Text style={estilos.texto} allowFontScaling>
                {consentimiento.estado.mensaje}
              </Text>
            </View>
          ) : null}
          {par !== null ? (
            <View style={estilos.bloque}>
              {par.dado !== '' ? (
                <Text style={estilos.textoPar} allowFontScaling>
                  Permiso dado: {par.dado}
                </Text>
              ) : (
                <Text style={estilos.textoSecundario} allowFontScaling>
                  Todavía no diste permiso.
                </Text>
              )}
              {par.quitado !== '' ? (
                <Text style={estilos.textoPar} allowFontScaling>
                  Permiso quitado: {par.quitado}
                </Text>
              ) : null}
            </View>
          ) : null}

          <Pressable
            onPress={consentimiento.otorgar}
            accessibilityRole="button"
            accessibilityLabel="Dar permiso"
            accessibilityHint="Permite que tu familia vea dónde estás"
            style={estilos.botonPrimario}
            accessibilityState={{ disabled: cambiando }}
            disabled={cambiando}
            testID="boton-otorgar"
          >
            <Text style={estilos.botonPrimarioTexto} allowFontScaling>
              Dar permiso
            </Text>
          </Pressable>
          <Pressable
            onPress={consentimiento.revocar}
            accessibilityRole="button"
            accessibilityLabel="Quitar permiso"
            accessibilityHint="Deja de enviar tu ubicación y borra lo guardado"
            style={estilos.botonSecundario}
            accessibilityState={{ disabled: cambiando }}
            disabled={cambiando}
          >
            <Text style={estilos.botonSecundarioTexto} allowFontScaling>
              Quitar permiso
            </Text>
          </Pressable>
        </View>
      </ScrollView>

      {/* SN-10: la banda reservada del SOS, igual que en el resto del
       * binario. Sin botón queda el hueco declarado y oculto para TalkBack;
       * cuando el navegador lo sostiene, es el control real. */}
      {botonSos === undefined ? (
        <View
          style={estilos.bandaSos}
          testID="banda-sos-ubicacion"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        />
      ) : (
        <View style={estilos.bandaSos} testID="banda-sos-ubicacion">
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
  bloque: {
    gap: espaciado.lg,
  },
  bandaEnvioBloque: {
    gap: espaciado.sm,
  },
  texto: {
    fontSize: tipografia.cuerpo,
    color: colores.tinta,
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
  },
  textoSecundario: {
    fontSize: tipografia.cuerpo,
    color: colores.tintaSecundaria,
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
  },
  textoFinalidad: {
    fontSize: tipografia.cuerpoGrande,
    fontWeight: '700',
    color: colores.tinta,
    lineHeight: tipografia.cuerpoGrande * tipografia.interlineado,
  },
  textoPar: {
    fontSize: tipografia.cuerpo,
    color: colores.tinta,
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
  },
  tarjeta: {
    backgroundColor: colores.superficie,
    borderColor: colores.linea,
    borderWidth: 2,
    // S1 · patrón de fila: radio 18, relleno 18 × 20.
    borderRadius: radio.medio,
    paddingVertical: espaciado.lg + 2,
    paddingHorizontal: espaciado.xl,
    gap: espaciado.md,
  },
  bloqueError: {
    gap: espaciado.sm,
  },
  botonPrimario: {
    minHeight: toque.boton,
    borderRadius: radio.medio,
    backgroundColor: colores.exito,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: espaciado.lg,
  },
  botonPrimarioTexto: {
    fontSize: tipografia.cuerpoGrande,
    fontWeight: '700',
    color: colores.superficie,
    lineHeight: tipografia.cuerpoGrande * tipografia.interlineado,
  },
  botonSecundario: {
    minHeight: toque.boton,
    borderRadius: radio.medio,
    backgroundColor: colores.superficie,
    borderWidth: 2,
    borderColor: colores.linea,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: espaciado.lg,
    // SN-2: la separación mínima entre el primario y el secundario.
    marginTop: toque.separacion,
  },
  botonAccion: {
    // S1: botón pequeño del sistema (52 de alto y 130 de ancho, radio 14).
    minHeight: toque.botonMini,
    minWidth: toque.anchoBotonMini,
    borderRadius: radio.chico,
    marginTop: toque.separacion,
    alignSelf: 'flex-start',
  },
  botonSecundarioTexto: {
    fontSize: tipografia.cuerpoGrande,
    fontWeight: '700',
    color: colores.tinta,
    lineHeight: tipografia.cuerpoGrande * tipografia.interlineado,
  },
  bandaSos: {
    // Alto del control más grande del binario (SN-2): la zona del SOS queda
    // reservada aunque la pantalla sea de sólo lectura.
    minHeight: toque.boton,
    marginTop: espaciado.sm,
    // S1: aire inferior antes de la barra de pestañas (16).
    marginBottom: espaciado.lg,
  },
});
