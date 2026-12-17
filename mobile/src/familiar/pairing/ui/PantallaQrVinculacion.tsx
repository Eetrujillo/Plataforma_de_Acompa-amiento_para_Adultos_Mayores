import { Image, Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import type { ReactElement } from 'react';
import type { EstadoQr, QrEnPantalla } from './useQrVinculacion';
import { aire } from '../../diseno';
import { colores, espaciado, radio, tipografia, toque } from '../../tema';

/**
 * Pantalla P7 · QR de vinculación del cuidador (HU-008 + HU-010, tramo C).
 * Presentacional: el estado del contrato lo decide el gancho. S1: la imagen
 * es EXACTAMENTE el data URL del contrato — no se re-codifica nada. S9: el
 * QR se anuncia con una acción para la persona, y la vigencia se lee como
 * texto. S7: la imagen vive sólo en el estado de la pantalla; al salir deja
 * de existir — nada la guarda en disco ni en caché. S4 · revinculación: para
 * un perfil `LINKED` el aviso de que el teléfono actual se reemplaza se lee
 * ANTES de la imagen.
 */
export interface PropsPantallaQr {
  estado: EstadoQr;
  nombre: string;
  /**
   * S4 · revinculación: el perfil ya tiene un teléfono vinculado; la emisión
   * sale igual, con el aviso del reemplazo encima del QR.
   */
  vinculado?: boolean;
  /** RG-4: la ÚNICA salida del estado de error (y del regenerar del éxito). */
  alReintentar(): void;
  /** La salida del éxito: volver al panel del familiar (T3). */
  alRegresar(): void;
}

export function PantallaQrVinculacion({
  estado,
  nombre,
  vinculado,
  alReintentar,
  alRegresar,
}: PropsPantallaQr): ReactElement | null {
  if (estado.tipo === 'sesionVencida') {
    // S10: nada de un QR vacío que mienta; el navegador va al login.
    return null;
  }

  return (
    <ScrollView style={estilos.pantalla} contentContainerStyle={estilos.contenido}>
      <Text
        style={estilos.titulo}
        accessibilityRole="header"
        allowFontScaling
        accessibilityLabel={`Código QR de ${nombre}`}
        accessibilityHint="El código lo genera el servidor y vence en 24 horas"
      >
        {`Código QR de ${nombre}`}
      </Text>

      {estado.tipo === 'cargando' ? (
        <Text style={estilos.estado} allowFontScaling>
          Generando el código QR...
        </Text>
      ) : null}

      {estado.tipo === 'exito' ? (
        <Exito
          nombre={nombre}
          qr={estado.qr}
          vinculado={vinculado === true}
          alRegenerar={alReintentar}
          alRegresar={alRegresar}
        />
      ) : null}

      {estado.tipo === 'error' ? (
        // exactOptionalPropertyTypes: la imagen previa se pasa SÓLO cuando hay.
        estado.anterior === undefined ? (
          <Error nombre={nombre} mensaje={estado.mensaje} alReintentar={alReintentar} />
        ) : (
          <Error
            nombre={nombre}
            mensaje={estado.mensaje}
            anterior={estado.anterior}
            alReintentar={alReintentar}
          />
        )
      ) : null}
    </ScrollView>
  );
}

/** S9: imagen con anuncio de acción y la vigencia del servidor como texto. */
function Qr({ nombre, qr }: { nombre: string; qr: QrEnPantalla }): ReactElement {
  return (
    <>
      <Image
        source={{ uri: qr.url }}
        style={estilos.qr}
        accessibilityRole="image"
        accessibilityLabel={`Mostrale este código a ${nombre} para que lo escanee con la app del adulto mayor`}
        accessibilityHint="La vigencia está escrita como texto, debajo de la imagen"
      />
      <Text style={estilos.vigencia} allowFontScaling>
        {`Vence el ${qr.vigencia} (hora del perfil)`}
      </Text>
    </>
  );
}

function Exito({
  nombre,
  qr,
  vinculado,
  alRegenerar,
  alRegresar,
}: {
  nombre: string;
  qr: QrEnPantalla;
  /** S4 · revinculación: el aviso del reemplazo se lee ANTES de la imagen. */
  vinculado: boolean;
  alRegenerar(): void;
  alRegresar(): void;
}): ReactElement {
  return (
    <>
      {vinculado ? (
        <Text style={[estilos.estado, estilos.textoAviso]} accessibilityRole="alert" allowFontScaling>
          {`El teléfono actual de ${nombre} deja de funcionar en cuanto el teléfono nuevo termine de vincularse. Hasta que eso pase, el teléfono actual sigue funcionando: si te arrepentís, no pasa nada.`}
        </Text>
      ) : null}
      <Qr nombre={nombre} qr={qr} />
      <Text style={estilos.texto} allowFontScaling>
        {`Mostrale este código a ${nombre}: abre la app del adulto mayor, elige «Escanear código» y acepta el consentimiento.`}
      </Text>
      <Text style={estilos.texto} allowFontScaling>
        El código sirve una sola vez y dura 24 horas. Regenerar uno nuevo invalida el anterior.
      </Text>
      <Boton
        etiqueta="Regenerar el código"
        pista="Pide otro código al servidor: el anterior deja de servir"
        onPress={alRegenerar}
        variante="principal"
      />
      <Boton
        etiqueta="Volver"
        pista="Vuelve al panel del familiar"
        onPress={alRegresar}
        variante="secundario"
      />
    </>
  );
}

/** RG-4: UNA sola salida, siempre: volver a pedir el código al servidor. */
function Error({
  nombre,
  mensaje,
  anterior,
  alReintentar,
}: {
  nombre: string;
  mensaje: string;
  anterior?: QrEnPantalla;
  alReintentar(): void;
}): ReactElement {
  return (
    <>
      {anterior ? <Qr nombre={nombre} qr={anterior} /> : null}
      <Text style={[estilos.estado, estilos.textoAviso]} accessibilityRole="alert" allowFontScaling>
        {mensaje}
      </Text>
      <Boton
        etiqueta="Volver a intentar"
        pista="Pide el código de nuevo al servidor"
        onPress={alReintentar}
        variante="principal"
      />
    </>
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
  contenido: {
    paddingHorizontal: aire.margenLateral,
    paddingTop: aire.aireVertical,
    paddingBottom: espaciado.xxl,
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
  textoAviso: {
    color: colores.aviso,
  },
  texto: {
    fontSize: tipografia.cuerpoSecundario,
    color: colores.tintaSecundaria,
    textAlign: 'center',
    lineHeight: tipografia.cuerpoSecundario * tipografia.interlineado,
  },
  qr: {
    width: 220,
    height: 220,
    alignSelf: 'center',
    backgroundColor: colores.superficie,
    borderRadius: radio.chico,
  },
  vigencia: {
    fontSize: tipografia.cuerpo,
    color: colores.tinta,
    textAlign: 'center',
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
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
