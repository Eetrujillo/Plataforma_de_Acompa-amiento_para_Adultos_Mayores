import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { ReactElement } from 'react';
import type { EstadoCanjeQr, VisorQrFamiliar } from './useCanjeQrFamiliar';
import { aire } from '../../diseno';
import { colores, espaciado, radio, tipografia, toque } from '../../tema';

/**
 * Pantalla · canje del QR del familiar (T5/S3 del `odd/tasks/rol-cuidador.md`).
 * Presentacional: declara sus estados, pide el consentimiento de la Ley
 * 1581 ANTES del canje con el botón «Aceptar y vincular», y no dibuja jamás
 * un token — el sobre vive sólo en el ref del gancho. La vista de cámara
 * real es del adaptador de escaneo (`adaptadorVisorCamera.tsx`): entra por
 * la prop `visor` y se monta sólo en `escaneando`, dentro del marco. Sin
 * visor el marco provisional se queda — es lo que ven las pruebas del
 * runner con dobles, sin importar el módulo nativo de la cámara.
 */

/** La frase EXACTA del consentimiento (Ley 1581 §4) que se lee antes del canje. */
export const TEXTO_CONSENTIMIENTO_CANJE =
  'Para vincularte a la red de cuidadores de tu familiar, aceptás compartir con esa cuenta la información que esta app maneja, según la Ley 1581 de protección de datos personales. Podés desvincularte cuando quieras.';

export interface PropsPantallaCanjeQr {
  estado: EstadoCanjeQr;
  /** La cámara viva, montada sólo en `escaneando`. La pantalla no la elige. */
  visor: VisorQrFamiliar;
  /** El toque CONFIRMADO del «Aceptar y vincular». */
  alAceptarConsentimiento(): void;
  /** El toque del «Cancelar» del consentimiento. */
  alCancelarConsentimiento(): void;
  /** RG-4: la ÚNICA salida del estado de error. */
  alReintentar(): void;
  /** La salida del éxito: regresar a la cuenta. */
  alRegresar(): void;
}

export function PantallaCanjeQrFamiliar({
  estado,
  visor,
  alAceptarConsentimiento,
  alCancelarConsentimiento,
  alReintentar,
  alRegresar,
}: PropsPantallaCanjeQr): ReactElement | null {
  if (estado.tipo === 'sesionVencida') {
    // S12: nada de una pantalla que mienta; el navegador va al login.
    return null;
  }

  return (
    <View style={estilos.pantalla}>
      {estado.tipo === 'escaneando' ? (
        <View style={estilos.cuerpo}>
          <Text
            style={estilos.titulo}
            accessibilityRole="header"
            allowFontScaling
            accessibilityLabel="Escanear el QR de tu familiar"
            accessibilityHint="El código personal que muestra tu familiar para vincularte a su red de cuidadores"
          >
            Escanear el QR de tu familiar
          </Text>
          {/* Marco único: la cámara inyectada recorta y redondea acá. Sin
              visor queda el marco provisional que ven los tests. */}
          <View style={estilos.visor}>{visor.montar()}</View>
          <Text style={estilos.texto} allowFontScaling>
            Apuntá al QR personal que muestra tu familiar.
          </Text>
        </View>
      ) : null}

      {estado.tipo === 'consentimiento' ? (
        <View style={estilos.cuerpo}>
          <Text style={estilos.titulo} accessibilityRole="header" allowFontScaling accessibilityLabel="Reglas de tus datos" accessibilityHint="El consentimiento se lee antes de vincularte">
            Reglas de tus datos
          </Text>
          <Text style={estilos.texto} allowFontScaling>
            {TEXTO_CONSENTIMIENTO_CANJE}
          </Text>
          <Boton
            etiqueta="Aceptar y vincular"
            pista="Confirma el consentimiento y hace el canje del código"
            onPress={alAceptarConsentimiento}
            variante="principal"
          />
          <Boton
            etiqueta="Cancelar"
            pista="Vuelve al escaneo sin vincular nada"
            onPress={alCancelarConsentimiento}
            variante="secundario"
          />
        </View>
      ) : null}

      {estado.tipo === 'canjeando' ? (
        <View style={estilos.cuerpo}>
          <Text style={estilos.estado} allowFontScaling>
            Vinculando tu cuenta...
          </Text>
        </View>
      ) : null}

      {estado.tipo === 'exito' ? (
        <View style={estilos.cuerpo}>
          <Text style={estilos.titulo} accessibilityRole="header" allowFontScaling accessibilityLabel="Vinculación hecha" accessibilityHint="Ya estás en la lista de cuidadores de tu familiar">
            Ya estás en su lista
          </Text>
          <Text style={[estilos.estado, estilos.textoExito]} accessibilityRole="alert" allowFontScaling>
            {`Quedaste vinculado a la red de ${estado.familiar.fullName}.`}
          </Text>
          <Text style={estilos.texto} allowFontScaling>
            Estar en la lista no te da acceso a ningún adulto mayor: eso llega cuando tu familiar te
            asigna a un perfil.
          </Text>
          <Boton
            etiqueta="Volver a mi cuenta"
            pista="Regresa a tu cuenta de cuidador"
            onPress={alRegresar}
            variante="principal"
          />
        </View>
      ) : null}

      {estado.tipo === 'error' ? (
        <View style={estilos.cuerpo}>
          <Text style={estilos.titulo} accessibilityRole="header" allowFontScaling accessibilityLabel="Escanear el QR de tu familiar">
            Escanear el QR de tu familiar
          </Text>
          <Text style={[estilos.estado, estilos.textoAviso]} accessibilityRole="alert" allowFontScaling>
            {estado.frase}
          </Text>
          <Boton
            etiqueta="Volver a intentar"
            pista={
              estado.salida === 'consentimiento'
                ? 'El código sigue vivo: vuelve a la confirmación'
                : 'Vuelve a escanear un código'
            }
            onPress={alReintentar}
            variante="principal"
          />
        </View>
      ) : null}
    </View>
  );
}

type VarianteBoton = 'principal' | 'secundario';

function Boton({
  etiqueta,
  pista,
  onPress,
  variante,
}: {
  etiqueta: string;
  pista: string;
  onPress(): void;
  variante: VarianteBoton;
}): ReactElement {
  return (
    <Pressable
      style={[estilos.boton, variante === 'principal' ? estilos.botonPrincipal : estilos.botonSecundario]}
      accessibilityRole="button"
      accessibilityLabel={etiqueta}
      accessibilityHint={pista}
      onPress={onPress}
    >
      <Text
        style={variante === 'principal' ? estilos.textoBoton : estilos.textoTinta}
        allowFontScaling
      >
        {etiqueta}
      </Text>
    </Pressable>
  );
}

const estilos = StyleSheet.create({
  pantalla: {
    flex: 1,
    backgroundColor: colores.fondo,
  },
  cuerpo: {
    flex: 1,
    paddingHorizontal: aire.margenLateral,
    paddingVertical: aire.aireVertical,
    gap: aire.separacionBloques,
  },
  titulo: {
    fontSize: tipografia.titulo,
    color: colores.tinta,
    lineHeight: tipografia.titulo * tipografia.interlineado,
    textAlign: 'center',
  },
  estado: {
    fontSize: tipografia.cuerpo,
    color: colores.tinta,
    textAlign: 'center',
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
  },
  textoExito: {
    color: colores.exito,
  },
  textoAviso: {
    color: colores.aviso,
  },
  texto: {
    fontSize: tipografia.cuerpoSecundario,
    color: colores.tintaSecundaria,
    textAlign: 'center',
    lineHeight: tipografia.cuerpoSecundario * tipografia.interlineado,
  },
  visor: {
    flex: 1,
    minHeight: 240,
    overflow: 'hidden',
    borderRadius: radio.grande,
    backgroundColor: colores.superficie,
  },
  boton: {
    minHeight: toque.minimo,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: radio.chico,
    paddingVertical: espaciado.md,
    paddingHorizontal: espaciado.xl,
  },
  botonPrincipal: {
    backgroundColor: colores.tinta,
    alignSelf: 'stretch',
  },
  botonSecundario: {
    borderWidth: 1,
    borderColor: colores.linea,
    backgroundColor: colores.superficie,
    alignSelf: 'stretch',
  },
  textoBoton: {
    fontSize: tipografia.cuerpo,
    color: colores.fondo,
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
  },
  textoTinta: {
    fontSize: tipografia.cuerpo,
    color: colores.tinta,
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
  },
});
