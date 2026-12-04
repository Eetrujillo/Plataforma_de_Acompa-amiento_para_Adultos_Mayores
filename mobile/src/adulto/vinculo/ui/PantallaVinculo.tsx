import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { ReactElement } from 'react';
import type { EstadoVinculo } from './useVinculo';
import { colores, espaciado, radio, tipografia, toque } from '../../tema';

/**
 * Pantalla P10 · vínculo por QR (HU-009). Presentacional: declara sus estados
 * (S7), pide el consentimiento de la Ley 1581 antes del canje (S2), muestra
 * las frases exactas del contrato por código (S4) y no dibuja el rojo del SOS
 * ni un token jamás (SN-9, S10).
 *
 * La vista de cámara real es trabajo del adaptador de escaneo
 * (`adaptadorVisionCamera.tsx`): se entra por la prop `visor`, que la
 * pantalla monta sólo en `escaneando`, dentro del marco. Sin visor inyectado
 * el marco provisional se queda — es lo que ven las pruebas del runner con
 * dobles, sin importar el módulo nativo de la cámara.
 */
export interface PropsPantallaVinculo {
  estado: EstadoVinculo;
  /**
   * La cámara viva, montada sólo en `escaneando` (S6, S7). La pantalla no la
   * elige: el navegador la trae desde el adaptador de escaneo en composición.
   */
  visor?: ReactElement | null;
  /**
   * P16a (RF-16.1): la frase EXACTA del aviso de desvinculación detectada —
   * mensaje del sobre más la única salida del adulto sin vínculo. Nula
   * significa «sin revocación»: la pantalla queda como siempre (S7).
   */
  aviso?: string | null;
  /**
   * P16b (RF-16.2, SN-10): el botón SOS REAL del binario, sostenido por la
   * banda reservada SIN scroll y SIN menú, en todos los estados del vínculo.
   * Sin botón la banda queda como el hueco decorativo-oculto de la reserva.
   */
  botonSos?: ReactElement | null;
  onAceptar: () => void;
  onRechazar: () => void;
  onReintentar: () => void;
  onAbrirAjustes: () => void;
}

export function PantallaVinculo({
  estado,
  visor,
  aviso = null,
  botonSos = null,
  onAceptar,
  onRechazar,
  onReintentar,
  onAbrirAjustes,
}: PropsPantallaVinculo): ReactElement | null {
  if (estado.tipo === 'exito') {
    // El éxito no dibuja: navega a la rutina (S7).
    return null;
  }

  return (
    <View style={estilos.pantalla}>
      <View style={estilos.contenido}>
        {aviso !== null ? <TarjetaAviso frase={aviso} /> : null}

        {estado.tipo === 'error' ? (
          <TarjetaError frase={estado.frase} salida={estado.salida} onReintentar={onReintentar} onAbrirAjustes={onAbrirAjustes} />
        ) : null}

        {estado.tipo === 'pidiendoPermiso' ? (
          <Text style={estilos.texto} allowFontScaling>
            Leyendo el permiso de la cámara...
          </Text>
        ) : null}

        {estado.tipo === 'escaneando' ? (
          <View style={estilos.cuerpo}>
            {/* Marco único: la cámara inyectada recorta y redondea acá.
                Sin visor queda el marco provisional que ven los tests. */}
            <View style={estilos.visor}>{visor ?? null}</View>
            <Text style={estilos.texto} allowFontScaling>
              Apunta al QR que muestra tu familiar.
            </Text>
          </View>
        ) : null}

        {estado.tipo === 'consintiendo' ? (
          <View style={estilos.cuerpo}>
            <Text style={estilos.titulo} accessibilityRole="header" allowFontScaling>
              Reglas de tus datos
            </Text>
            <Text style={estilos.texto} allowFontScaling>
              Tu familiar te acompaña desde esta app.
            </Text>
            <Text style={estilos.texto} allowFontScaling>
              Esta app guarda tu bitácora y tus datos de salud.
            </Text>
            <Text style={estilos.texto} allowFontScaling>
              Sólo los ve tu familiar autorizado.
            </Text>
            <Text style={estilos.texto} allowFontScaling>
              ¿Autorizas el uso de tus datos?
            </Text>
            <View style={estilos.controles}>
              <Pressable
                style={[estilos.boton, estilos.botonPrincipal]}
                accessibilityRole="button"
                accessibilityLabel="Autorizar"
                onPress={onAceptar}
              >
                <Text style={[estilos.textoBotonPrincipal]} allowFontScaling>
                  Autorizar
                </Text>
              </Pressable>
              <Pressable
                style={[estilos.boton, estilos.botonSecundario]}
                accessibilityRole="button"
                accessibilityLabel="No por ahora"
                onPress={onRechazar}
              >
                <Text style={estilos.textoBotonSecundario} allowFontScaling>
                  No por ahora
                </Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        {estado.tipo === 'canjeando' ? (
          <Text style={estilos.texto} allowFontScaling>
            Registrando tu vínculo...
          </Text>
        ) : null}
      </View>

      {/* P16b (SN-10): la banda reservada del SOS. Sin botón queda el hueco
          decorativo-oculto de la reserva; cuando lo sostiene, es el control
          real del binario: se ve sin scroll, sin menú y sin depender de
          navegación. */}
      {botonSos === null ? (
        <View
          style={estilos.bandaSos}
          testID="banda-sos"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        />
      ) : (
        <View style={estilos.bandaSos} testID="banda-sos">
          {botonSos}
        </View>
      )}
    </View>
  );
}

/**
 * P16a: el aviso de desvinculación detectada. En tarjeta de superficie y
 * tinta de aviso — nunca el rojo del SOS (SN-9) —, con su texto exacto y
 * su `role="alert"` para el recorrido de TalkBack.
 */
function TarjetaAviso({ frase }: { frase: string }): ReactElement {
  return (
    <View style={[estilos.cuerpo, estilos.tarjeta, estilos.tarjetaAviso]}>
      <Text style={[estilos.texto, estilos.textoError]} accessibilityRole="alert" allowFontScaling>
        {frase}
      </Text>
    </View>
  );
}

function TarjetaError({
  frase,
  salida,
  onReintentar,
  onAbrirAjustes,
}: {
  frase: string;
  salida: 'ajustes' | 'reescanear';
  onReintentar: () => void;
  onAbrirAjustes: () => void;
}): ReactElement {
  return (
    <View style={[estilos.cuerpo, estilos.tarjeta]}>
      {/* En tinta de aviso, no en el rojo del SOS (SN-9). */}
      <Text style={[estilos.texto, estilos.textoError]} accessibilityRole="alert" allowFontScaling>
        {frase}
      </Text>
      <Pressable
        style={salida === 'ajustes' ? [estilos.boton, estilos.botonPrincipal] : [estilos.boton, estilos.botonSecundario]}
        accessibilityRole="button"
        accessibilityLabel={salida === 'ajustes' ? 'Abrir ajustes' : 'Escanear de nuevo'}
        onPress={salida === 'ajustes' ? onAbrirAjustes : onReintentar}
      >
        <Text
          style={salida === 'ajustes' ? estilos.textoBotonPrincipal : estilos.textoBotonSecundario}
          allowFontScaling
        >
          {salida === 'ajustes' ? 'Abrir ajustes' : 'Escanear de nuevo'}
        </Text>
      </Pressable>
    </View>
  );
}

const estilos = StyleSheet.create({
  pantalla: {
    flex: 1,
    backgroundColor: colores.fondo,
    padding: espaciado.xl,
  },
  contenido: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bandaSos: {
    marginTop: toque.separacion,
    paddingTop: espaciado.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colores.linea,
    width: '100%',
  },
  tarjetaAviso: {
    marginBottom: espaciado.lg,
  },
  cuerpo: {
    width: '100%',
    alignItems: 'stretch',
  },
  visor: {
    /* Los bordes son del marco; el interior lo dibuja el adaptador de
       escaneo. Sin visor inyectado, el recuadro sigue siendo el punto
       donde mirar. */
    height: toque.tarjeta,
    borderRadius: radio.medio,
    overflow: 'hidden',
    backgroundColor: colores.lienzo,
    marginBottom: espaciado.xl,
  },
  titulo: {
    fontSize: tipografia.titulo,
    color: colores.tinta,
    lineHeight: tipografia.titulo * tipografia.interlineado,
    marginBottom: espaciado.lg,
  },
  texto: {
    fontSize: tipografia.cuerpo,
    color: colores.tinta,
    textAlign: 'center',
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
    marginBottom: espaciado.md,
  },
  textoError: {
    color: colores.aviso,
  },
  tarjeta: {
    backgroundColor: colores.superficie,
    borderRadius: radio.grande,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colores.linea,
    padding: espaciado.xl,
  },
  controles: {
    gap: toque.separacion,
    marginTop: espaciado.lg,
  },
  boton: {
    minHeight: toque.minimo,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: radio.chico,
    paddingVertical: espaciado.md,
  },
  botonPrincipal: {
    backgroundColor: colores.tinta,
  },
  textoBotonPrincipal: {
    fontSize: tipografia.cuerpo,
    color: colores.fondo,
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
  },
  botonSecundario: {
    backgroundColor: colores.superficie,
    borderWidth: 1,
    borderColor: colores.tintaSecundaria,
  },
  textoBotonSecundario: {
    fontSize: tipografia.cuerpo,
    color: colores.tinta,
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
  },
});
