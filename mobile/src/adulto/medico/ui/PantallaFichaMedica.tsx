import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { ReactElement } from 'react';
import { urlMarcador } from '../datos/marcador';
import type { ContactoEmergencia } from '../dominio/fichaMedica';
import type { EstadoFicha } from './useFichaMedica';
import { colores, espaciado, radio, tipografia, toque } from '../../tema';

export interface PropsPantallaFichaMedica {
  estado: EstadoFicha;
  /** Salida del error de red (RG-4): la UNICA acción de error de red. */
  reintentar: () => void;
  /** T4: la vuelta. El control vive en la cabecera y no se despide. */
  volver: () => void;
  /**
   * P13 (S6, S8): abre el marcador del sistema con el intent ya armado
   * (`tel:<número>` del contrato, tal cual). Inyectado: `ui/` no conoce
   * módulos nativos ni al Linking.
   */
  abrirMarcador: (url: string) => void;
  /**
   * P14 S1: el SOS no queda detrás de la tarjeta — la banda reserva su zona
   * y lo sostiene si el navegador lo manda (SN-10).
   */
  botonSos?: ReactElement;
}

const NINGUNA_REGISTRADA = 'Ninguna registrada';
const NINGUNO_REGISTRADO = 'Ninguno registrado';

/** S2: los arreglos vacíos se dicen, no se omiten el campo entero. */
function listaDe(valores: string[]): string {
  return valores.length === 0 ? NINGUNA_REGISTRADA : valores.join(', ');
}

/**
 * P15 · tarjeta de auxilio médico. Lo que un desconocido lee si el adulto no
 * puede hablar: los cinco campos del contrato, sin filtrar (S1, S2), con la
 * etiqueta «Guardada» cuando la ficha viene de la bóveda (S4). La escritura
 * es nula: lectura pura (S10).
 */
export function PantallaFichaMedica({
  estado,
  reintentar,
  volver,
  abrirMarcador,
  botonSos,
}: PropsPantallaFichaMedica): ReactElement {
  const guardada = estado.tipo === 'ficha' && estado.guardada;

  return (
    <View style={estilos.pantalla} testID="pantalla-ficha">
      <View style={estilos.cabecera}>
        <Text style={estilos.titulo} accessibilityRole="header" allowFontScaling>
          Tarjeta de auxilio
        </Text>
        <Pressable
          onPress={volver}
          accessibilityRole="button"
          accessibilityLabel="Volver a tu rutina"
          accessibilityHint="Regresa a tu rutina del día"
          style={estilos.volver}
          testID="boton-volver-ficha"
        >
          <Text style={estilos.volverTexto} allowFontScaling>
            Volver a tu rutina
          </Text>
        </Pressable>
      </View>

      {guardada ? <GuardadaBadge /> : null}

      {estado.tipo === 'cargando' ? (
        <Text style={estilos.cargando} accessibilityLiveRegion="polite" allowFontScaling>
          Cargando tu tarjeta…
        </Text>
      ) : null}

      {estado.tipo === 'ficha' ? (
        <ScrollView contentContainerStyle={estilos.contenido}>
          <Seccion rotulo="Tipo de sangre" valor={estado.ficha.bloodType} />
          <Seccion rotulo="Alergias" valor={listaDe(estado.ficha.allergies)} />
          <Seccion rotulo="Condiciones" valor={listaDe(estado.ficha.conditions)} />
          <Seccion rotulo="Medicación" valor={listaDe(estado.ficha.medications)} />
          {estado.ficha.emergencyContact !== null ? (
            <>
              <Seccion rotulo="Contacto de emergencia" valor={estado.ficha.emergencyContact.fullName} />
              {/* F4: el número también se LEE en pantalla — un desconocido
               * frente a un teléfono bloqueado lo puede ver o dictar. */}
              <Seccion rotulo="Su número" valor={estado.ficha.emergencyContact.phone} />
              <BotonLlamar contacto={estado.ficha.emergencyContact} abrir={abrirMarcador} />
            </>
          ) : (
            <Seccion rotulo="Contacto de emergencia" valor={NINGUNO_REGISTRADO} />
          )}
        </ScrollView>
      ) : null}

      {estado.tipo === 'error' ? (
        <View style={estilos.bloque} role="status">
          <Text style={estilos.frase} allowFontScaling>
            {estado.frase}
          </Text>
          {/* S5: la única salida que cabe. Para volver es la cabecera, que ya
           * está; para la red, un solo control de reintento. */}
          {estado.salida === 'reintentar' ? (
            <Pressable
              onPress={reintentar}
              accessibilityRole="button"
              accessibilityLabel="Probar de vuelta"
              accessibilityHint="Vuelve a buscar tu tarjeta"
              style={estilos.boton}
            >
              <Text style={estilos.botonTexto} allowFontScaling>
                Probar de vuelta
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {botonSos === undefined ? (
        <View
          style={estilos.bandaSos}
          testID="banda-sos-ficha"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        />
      ) : (
        <View style={estilos.bandaSos} testID="banda-sos-ficha">
          {botonSos}
        </View>
      )}
    </View>
  );
}

/** S4: lo mostrado es la copia guardada, siempre a la vista. */
function GuardadaBadge(): ReactElement {
  return (
    <View style={estilos.badge}>
      <Text style={estilos.badgeTexto} allowFontScaling>
        Guardada
      </Text>
    </View>
  );
}

function Seccion({ rotulo, valor }: { rotulo: string; valor: string }): ReactElement {
  return (
    <View style={estilos.seccion}>
      <Text style={estilos.rotulo} allowFontScaling>
        {rotulo}
      </Text>
      <Text style={estilos.valor} allowFontScaling>
        {valor}
      </Text>
    </View>
  );
}

/**
 * P13 · el botón Llamar. Con texto (S6), con el destinatario en la etiqueta
 * (S9), del tamaño del toque del sistema (SN-2) y con el número tal como el
 * contrato lo manda (S8): el marcador es del teléfono, no de la app.
 */
function BotonLlamar({
  contacto,
  abrir,
}: {
  contacto: ContactoEmergencia;
  abrir: (url: string) => void;
}): ReactElement {
  return (
    <Pressable
      onPress={() => abrir(urlMarcador(contacto.phone))}
      accessibilityRole="button"
      accessibilityLabel={`Llamar a ${contacto.fullName}`}
      accessibilityHint="Abre el teléfono con su número"
      style={estilos.botonLlamar}
      testID="boton-llamar"
    >
      <Text style={estilos.botonLlamarTexto} allowFontScaling>
        Llamar a {contacto.fullName}
      </Text>
    </Pressable>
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
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: colores.exitoFondo,
    borderRadius: radio.chico,
    // S1: relleno mínimo de caja con texto 14 vertical × 18 horizontal.
    paddingVertical: espaciado.md + 2,
    paddingHorizontal: espaciado.lg + 2,
    marginBottom: espaciado.lg,
  },
  badgeTexto: {
    fontSize: tipografia.cuerpo,
    fontWeight: '700',
    color: colores.tinta,
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
  },
  cargando: {
    fontSize: tipografia.cuerpo,
    color: colores.tinta,
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
  },
  contenido: {
    paddingBottom: espaciado.xxl,
  },
  seccion: {
    marginBottom: espaciado.lg,
  },
  rotulo: {
    fontSize: tipografia.cuerpo,
    color: colores.tintaSecundaria,
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
  },
  valor: {
    fontSize: tipografia.cuerpoGrande,
    color: colores.tinta,
    lineHeight: tipografia.cuerpoGrande * tipografia.interlineado,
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
    marginBottom: espaciado.lg,
  },
  botonTexto: {
    fontSize: tipografia.cuerpoGrande,
    fontWeight: '700',
    color: colores.superficie,
    lineHeight: tipografia.cuerpoGrande * tipografia.interlineado,
  },
  botonLlamar: {
    minHeight: toque.boton,
    borderRadius: radio.medio,
    backgroundColor: colores.info,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: espaciado.lg,
    // S1: separación entre controles (12).
    marginTop: espaciado.md,
  },
  botonLlamarTexto: {
    fontSize: tipografia.cuerpoGrande,
    fontWeight: '700',
    color: colores.superficie,
    lineHeight: tipografia.cuerpoGrande * tipografia.interlineado,
  },
  bandaSos: {
    // Alto del control más grande del binario (SN-2): la zona del SOS queda
    // reservada aunque la tarjeta sea sólo lectura.
    minHeight: toque.boton,
    marginTop: espaciado.sm,
    // S1: aire inferior antes de la barra de pestañas (16).
    marginBottom: espaciado.lg,
  },
});
