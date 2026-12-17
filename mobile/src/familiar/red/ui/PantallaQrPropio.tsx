import { Image, Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import type { ReactElement } from 'react';
import type { EstadoQrPropio } from './useQrPropio';
import { aire } from '../../diseno';
import { colores, espaciado, radio, tipografia, toque } from '../../tema';

/**
 * Pantalla · QR personal del familiar (T5/S3 del `odd/tasks/rol-cuidador.md`).
 * Presentacional: el estado del contrato lo decide el gancho. La imagen es
 * EXACTAMENTE el data URL del contrato, la vigencia se lee como texto y el
 * aviso S3/S8 está a la vista: estar en la lista NO da acceso a ningún
 * adulto mayor. El token nunca se muestra ni se tipea — la única copia en
 * claro vive dentro de la imagen (S3, qr-adapter §1).
 */

/** La frase EXACTA del aviso S3/S8, arriba de la imagen. */
export const AVISO_QR_PERSONAL =
  'Estar en tu lista de cuidadores no les da acceso a ningún adulto mayor: el acceso llega cuando los asignás a un perfil.';

export interface PropsPantallaQrPropio {
  estado: EstadoQrPropio;
  /** RG-4: la salida del regenerar del éxito y del reintento del error. */
  alRegenerar(): void;
  /** La salida del éxito: regresar de donde vino. */
  alRegresar(): void;
}

export function PantallaQrPropio({
  estado,
  alRegenerar,
  alRegresar,
}: PropsPantallaQrPropio): ReactElement | null {
  if (estado.tipo === 'sesionVencida') {
    // S12: nada de un QR vacío que mienta; el navegador va al login.
    return null;
  }

  return (
    <ScrollView style={estilos.pantalla} contentContainerStyle={estilos.contenido}>
      <Text
        style={estilos.titulo}
        accessibilityRole="header"
        allowFontScaling
        accessibilityLabel="Tu código QR personal"
        accessibilityHint="El código lo genera el servidor y vence en 24 horas"
      >
        Tu código QR personal
      </Text>

      {estado.tipo === 'cargando' ? (
        <Text style={estilos.estado} allowFontScaling>
          Generando tu código QR...
        </Text>
      ) : null}

      {estado.tipo === 'exito' ? (
        <Exito credencial={estado.credencial} alRegenerar={alRegenerar} alRegresar={alRegresar} />
      ) : null}

      {estado.tipo === 'error' ? (
        <Error
          mensaje={estado.mensaje}
          // exactOptionalPropertyTypes: el QR anterior sólo entra cuando existe.
          {...(estado.anterior === undefined ? {} : { anterior: estado.anterior })}
          alReintentar={alRegenerar}
        />
      ) : null}
    </ScrollView>
  );
}

/** El aviso S3/S8 se lee ANTES de que alguien escanee la imagen. */
function Qr({ credencial }: { credencial: { url: string; vigencia: string } }): ReactElement {
  return (
    <>
      <Text style={[estilos.estado, estilos.textoAviso]} accessibilityRole="alert" allowFontScaling>
        {AVISO_QR_PERSONAL}
      </Text>
      <Image
        source={{ uri: credencial.url }}
        style={estilos.qr}
        accessibilityRole="image"
        accessibilityLabel="Mostrale este código a la persona que quiera ser tu cuidador, para que lo escanee desde su cuenta"
        accessibilityHint="La vigencia está escrita como texto, debajo de la imagen"
      />
      <Text style={estilos.vigencia} allowFontScaling>
        {`Vigente hasta el ${credencial.vigencia}`}
      </Text>
    </>
  );
}

function Exito({
  credencial,
  alRegenerar,
  alRegresar,
}: {
  credencial: { url: string; vigencia: string };
  alRegenerar(): void;
  alRegresar(): void;
}): ReactElement {
  return (
    <>
      <Qr credencial={credencial} />
      <Text style={estilos.texto} allowFontScaling>
        Mostrale este código a la persona que quiera ser tu cuidador: desde su cuenta elige
        «Escanear el QR de tu familiar» y acepta el consentimiento.
      </Text>
      <Text style={estilos.texto} allowFontScaling>
        Emitir uno nuevo invalida el código anterior: queda un solo QR vigente por tu cuenta.
      </Text>
      <Boton
        etiqueta="Regenerar el código"
        pista="Pide otro código al servidor: el anterior deja de servir"
        onPress={alRegenerar}
        variante="principal"
      />
      <Boton
        etiqueta="Volver"
        pista="Vuelve a tu red de cuidadores"
        onPress={alRegresar}
        variante="secundario"
      />
    </>
  );
}

/** RG-4: UNA sola salida, siempre: volver a pedir el código al servidor. */
function Error({
  mensaje,
  anterior,
  alReintentar,
}: {
  mensaje: string;
  anterior?: { url: string; vigencia: string };
  alReintentar(): void;
}): ReactElement {
  return (
    <>
      {anterior !== undefined ? <Qr credencial={anterior} /> : null}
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
