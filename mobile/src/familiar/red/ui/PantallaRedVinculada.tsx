import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useState } from 'react';
import type { ReactElement } from 'react';
import type { EstadoRedVinculada } from './useRedVinculada';
import type { CuidadorVinculado } from '../datos/puertoRedCuidadores';
import { aire } from '../../diseno';
import { colores, espaciado, radio, tipografia, toque } from '../../tema';

/**
 * Pantalla · las dos listas de la cuenta (T5/S3 del `odd/tasks/rol-cuidador.md`).
 * Presentacional: el estado del contrato lo decide el gancho. «Cuidadores en
 * mi lista» con la desvinculación CONFIRMADA en un modal que avisa S9 (caen
 * las asignaciones y las propuestas pendientes pasan a revisión del
 * familiar); «Familiares que te vincularon» es sólo lectura — un cuidador no
 * se desvincula de su familiar desde acá (S3, la lista se edita del lado del
 * familiar). Todo lo que se muestra vino del servidor: acá no se quita nada
 * a mano (S9).
 */

/** La frase EXACTA del aviso S9 dentro del modal de confirmación. */
export const AVISO_DESVINCULACION_S9 =
  'Al desvincularlo se va de tu lista y pierde el acceso a todos los adultos mayores que le hayas asignado. Sus propuestas pendientes pasan a tu revisión.';

export interface PropsPantallaRedVinculada {
  estado: EstadoRedVinculada;
  /** RG-4: la única salida del estado de error. */
  alReintentar(): void;
  /** La salida de la pantalla: regresar a la cuenta. */
  alRegresar(): void;
  /** El toque CONFIRMADO del modal: llega el id del cuidador a desvincular. */
  alDesvincular(caregiverId: string): void;
}

export function PantallaRedVinculada({
  estado,
  alReintentar,
  alRegresar,
  alDesvincular,
}: PropsPantallaRedVinculada): ReactElement | null {
  /** El cuidador esperando la confirmación del modal: `null` es modal cerrado. */
  const [pendiente, setPendiente] = useState<CuidadorVinculado | null>(null);

  if (estado.tipo === 'sesionVencida') {
    // S12: nada de una pantalla que mienta; el navegador va al login.
    return null;
  }

  return (
    <View style={estilos.pantalla}>
      <ScrollView contentContainerStyle={estilos.contenido}>
        <Text
          style={estilos.titulo}
          accessibilityRole="header"
          allowFontScaling
          accessibilityLabel="Tu red de cuidadores"
          accessibilityHint="Las dos listas de tu cuenta: quienes te vincularon y a quién vinculaste"
        >
          Tu red
        </Text>

        {estado.tipo === 'cargando' ? <Text style={estilos.estado} allowFontScaling>Mirando tu red...</Text> : null}

        {estado.tipo === 'error' ? (
          <Error mensaje={estado.mensaje} alReintentar={alReintentar} />
        ) : null}

        {estado.tipo === 'exito' ? (
          <>
            <ListaCuidadores
              cuidadores={estado.cuidadores}
              alPedirDesvinculacion={setPendiente}
            />
            <ListaFamiliars familiars={estado.familiars} />
            <Boton
              etiqueta="Volver"
              pista="Regresa a tu cuenta"
              onPress={alRegresar}
              variante="secundario"
            />
          </>
        ) : null}
      </ScrollView>

      <Modal visible={pendiente !== null} transparent animationType="fade" onRequestClose={() => setPendiente(null)}>
        {pendiente !== null ? (
          <View style={estilos.modalFondo}>
            <View style={estilos.modalCuerpo}>
              <Text
                style={estilos.tituloModal}
                accessibilityRole="header"
                allowFontScaling
                accessibilityLabel={`Desvincular a ${pendiente.fullName}`}
              >
                {`¿Desvincular a ${pendiente.fullName}?`}
              </Text>
              <Text style={estilos.textoAviso} accessibilityRole="alert" allowFontScaling>
                {AVISO_DESVINCULACION_S9}
              </Text>
              <Boton
                etiqueta="Confirmar desvinculación"
                pista="Lo saca de tu lista y caen sus asignaciones"
                onPress={() => {
                  setPendiente(null);
                  alDesvincular(pendiente.caregiverId);
                }}
                variante="principal"
              />
              <Boton
                etiqueta="Cancelar"
                pista="Cierra el aviso sin desvincular a nadie"
                onPress={() => setPendiente(null)}
                variante="secundario"
              />
            </View>
          </View>
        ) : null}
      </Modal>
    </View>
  );
}

/** La lista de cuidadores de la cuenta, cada uno con SU botón de desvincular. */
function ListaCuidadores({
  cuidadores,
  alPedirDesvinculacion,
}: {
  cuidadores: CuidadorVinculado[];
  alPedirDesvinculacion(cuidador: CuidadorVinculado): void;
}): ReactElement {
  return (
    <View style={estilos.seccion}>
      <Text
        style={estilos.encabezadoSeccion}
        accessibilityRole="header"
        allowFontScaling
        accessibilityLabel="Cuidadores en mi lista"
        accessibilityHint="Las cuentas que vincularon con tu QR personal"
      >
        Cuidadores en mi lista
      </Text>
      {cuidadores.length === 0 ? (
        <Text style={estilos.texto} allowFontScaling>
          Todavía no hay cuidadores en tu lista.
        </Text>
      ) : (
        cuidadores.map(cuidador => (
          <View key={cuidador.caregiverId} style={estilos.fila}>
            <Text style={estilos.nombre} allowFontScaling>
              {cuidador.fullName}
            </Text>
            <Boton
              etiqueta={`Desvincular a ${cuidador.fullName}`}
              pista="Abre el aviso: lo confirmás antes de sacarlo"
              onPress={() => alPedirDesvinculacion(cuidador)}
              variante="secundario"
            />
          </View>
        ))
      )}
    </View>
  );
}

/** La lista de familiares del cuidador: SÓLO lectura (S3). */
function ListaFamiliars({
  familiars,
}: {
  familiars: { familiarId: string; fullName: string }[];
}): ReactElement {
  return (
    <View style={estilos.seccion}>
      <Text
        style={estilos.encabezadoSeccion}
        accessibilityRole="header"
        allowFontScaling
        accessibilityLabel="Familiares que te vincularon"
        accessibilityHint="Las cuentas cuyo QR personal escaneaste y aceptaste"
      >
        Familiares que te vincularon
      </Text>
      {familiars.length === 0 ? (
        <Text style={estilos.texto} allowFontScaling>
          Todavía no hay familiares que te hayan vinculado.
        </Text>
      ) : (
        familiars.map(familiar => (
          <View key={familiar.familiarId} style={estilos.fila}>
            <Text style={estilos.nombre} allowFontScaling>
              {familiar.fullName}
            </Text>
          </View>
        ))
      )}
    </View>
  );
}

/** RG-4: UNA sola salida, siempre: volver a cargar la red al servidor. */
function Error({ mensaje, alReintentar }: { mensaje: string; alReintentar(): void }): ReactElement {
  return (
    <>
      <Text style={[estilos.estado, estilos.textoAviso]} accessibilityRole="alert" allowFontScaling>
        {mensaje}
      </Text>
      <Boton
        etiqueta="Volver a intentar"
        pista="Pide tu red de nuevo al servidor"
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
    lineHeight: tipografia.cuerpoSecundario * tipografia.interlineado,
  },
  seccion: {
    gap: espaciado.md,
  },
  encabezadoSeccion: {
    fontSize: tipografia.cuerpo,
    color: colores.tinta,
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
  },
  fila: {
    gap: espaciado.sm,
  },
  nombre: {
    fontSize: tipografia.cuerpo,
    color: colores.tinta,
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
  },
  modalFondo: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    padding: espaciado.xl,
  },
  modalCuerpo: {
    backgroundColor: colores.superficie,
    borderRadius: radio.grande,
    padding: espaciado.xl,
    gap: espaciado.lg,
  },
  tituloModal: {
    fontSize: tipografia.cuerpo,
    color: colores.tinta,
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
