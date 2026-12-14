import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { ReactElement } from 'react';
import { colores, espaciado, radio, tipografia, toque } from '../../tema';
import { MS_PRESION_SOSTENIDA, INSTRUCCION_SOS } from '../dominio/presion';
import type { EstadoSos } from './useSos';

export interface PropsBotonSos {
  estado: EstadoSos;
  /** S2: la prensa corre del onPressIn al onPressOut del control. */
  iniciarPresion: () => void;
  /** S3: soltar antes cancela silenciosamente; el gancho lo sabe solo. */
  soltarPresion: () => void;
}

/**
 * S10: el estado del SOS en texto — sin íconos solos y frases del RG-1
 * (≤ 8 palabras, español neutro con el voseo del proyecto).
 */
function textoDeEstado(estado: EstadoSos): string {
  if (estado.tipo === 'reposo') {
    return INSTRUCCION_SOS;
  }
  if (estado.tipo === 'presionando') {
    const segundos = Math.max(1, Math.ceil(estado.restaMs / 1000));
    return `Pidiendo ayuda en ${segundos} ${segundos === 1 ? 'segundo' : 'segundos'}`;
  }
  if (estado.tipo === 'activa') {
    return 'Tu alerta está activa.';
  }
  // Decisión del dueño del producto: sin vínculo se dice claro — la frase
  // viene con el estado, sin códigos ni ids. El botón no se esconde ni se
  // deshabilita: SN-10.
  if (estado.tipo === 'sinVinculo') {
    return estado.frase;
  }
  return 'Tu alerta está pendiente.';
}

/**
 * Los estados que muestran la frase del sobre al lado (S5, S12); en vuelo el
 * estado basta y la frase no se inventa de antemano.
 */
function frasePendiente(estado: EstadoSos): string | null {
  return estado.tipo === 'pendiente' && estado.frase !== null ? estado.frase : null;
}

/**
 * P14 · el control más crítico del producto. Siempre visible en la banda
 * (S1): jamás dentro del scroll, jamás deshabilitado por falta de red.
 * El progreso de la presión va en TEXTO y en FORMA — nunca sólo en color (S10,
 * skill senior-ui-wcag §3).
 */
export function BotonSos({ estado, iniciarPresion, soltarPresion }: PropsBotonSos): ReactElement {
  const presionando = estado.tipo === 'presionando';
  const transcurrido = presionando ? MS_PRESION_SOSTENIDA - estado.restaMs : 0;
  const porcentaje = Math.max(
    0,
    Math.min(100, Math.round((transcurrido / MS_PRESION_SOSTENIDA) * 100)),
  );
  const frase = frasePendiente(estado);

  return (
    <View
      style={estilos.zona}
      testID="boton-sos"
      accessibilityLiveRegion="polite"
    >
      <Pressable
        onPressIn={iniciarPresion}
        onPressOut={soltarPresion}
        accessibilityRole="button"
        // S10: qué hace, y cómo — las dos cosas, en rol + etiqueta + pista.
        accessibilityLabel="Pedir ayuda"
        accessibilityHint="Mantener presionado para pedir ayuda"
        style={estilos.boton}
        testID="presion-sos"
      >
        <Text style={estilos.textoSos} allowFontScaling>
          SOS
        </Text>
        {presionando ? (
          <View style={estilos.progreso} testID="sos-progreso">
            <View
              style={[estilos.progresoBarra, { width: `${porcentaje}%` }]}
              testID="sos-progreso-barra"
            />
          </View>
        ) : null}
      </Pressable>
      <View style={estilos.estadoZona} testID="sos-estado">
        <Text style={estilos.estadoTexto} allowFontScaling>
          {textoDeEstado(estado)}
        </Text>
        {frase !== null ? (
          <Text style={estilos.estadoFrase} allowFontScaling>
            {frase}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const estilos = StyleSheet.create({
  zona: {
    gap: espaciado.sm,
    paddingHorizontal: espaciado.md,
  },
  boton: {
    // S10/SN-2: 84 px de alto — mucho más que el mínimo 48×48 del binario.
    minHeight: toque.sos,
    borderRadius: radio.medio,
    // SN-9: el rojo `sos` es el único rojo de toda la app, y es de acá.
    backgroundColor: colores.sos,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textoSos: {
    fontSize: tipografia.titulo,
    fontWeight: '800',
    color: colores.sobreSos,
    lineHeight: tipografia.titulo * tipografia.interlineado,
  },
  progreso: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 8,
    backgroundColor: colores.sosProfundo,
    borderBottomLeftRadius: radio.medio,
    borderBottomRightRadius: radio.medio,
    overflow: 'hidden',
  },
  progresoBarra: {
    height: 8,
    backgroundColor: colores.sobreSos,
  },
  estadoZona: {
    gap: 0,
  },
  estadoTexto: {
    fontSize: tipografia.etiqueta,
    fontWeight: '700',
    color: colores.tinta,
    lineHeight: tipografia.etiqueta * tipografia.interlineado,
  },
  estadoFrase: {
    fontSize: tipografia.etiqueta,
    color: colores.tintaSecundaria,
    lineHeight: tipografia.etiqueta * tipografia.interlineado,
  },
});
