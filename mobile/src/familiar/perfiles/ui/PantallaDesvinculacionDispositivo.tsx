import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { ReactElement } from 'react';
import type { BloqueTransferencia, EstadoDesvinculacion } from './useDesvinculacionDispositivo';
import type { CuidadorVinculado } from '../datos/puertoRed';
import type { PerfilSenior } from '../datos/puertoPerfiles';
import { aire } from '../../diseno';
import { colores, espaciado, radio, tipografia, toque } from '../../tema';

/**
 * Pantalla P9 · desvinculación del DISPOSITIVO (HU-012). Presentacional: el
 * estado del contrato lo decide el gancho y el navegador reacciona (RG-2).
 *
 * P9a (RF-9.1): el DELETE no sale de un toque. El pedido de desvincular abre
 * una tarjeta de confirmación grande que NOMIBRA la consecuencia — el
 * teléfono pierde el acceso y las sesiones previas se cierran — y anuncia lo
 * que el contrato ampara (RF-9.2 visual): «Las actividades y la bitácora se
 * conservan». «No, cancelar» cierra sin rastro (pin de seguridad).
 * P9b (RF-9.2): tras el 204 el flujo regresa al panel, que remonta y
 * refresca la lista del servidor — el estado mostrado vuelve a
 * «Pendiente de vincular».
 * P9c (RF-9.3): el `409 CURRENT_OWNER` muestra SU mensaje del sobre y
 * OFRECE la transferencia de la etiqueta con el puerto de P8 antes de
 * reintentar; sin alternativas no hay transferencia que ofrecer. RG-3: no
 * queda ningún token ni id acá.
 */
export interface PropsDesvinculacionDispositivo {
  /** Pistas de accesibilidad mientras el estado no trae datos: de qué perfil es. */
  senior: PerfilSenior;
  estado: EstadoDesvinculacion;
  /** RG-4: la única salida del estado de error: volver a preguntar al servidor. */
  alReintentar(): void;
  /** P9a: SOLO desde la confirmación de la tarjeta (RF-9.1). */
  alDesvincular(): void;
  /** P9c: transferir la etiqueta a la alternativa elegida con el puerto de P8. */
  alTransferirA(caregiverId: string): void;
}

type Confirmacion =
  | { tipo: 'desvincular' }
  | { tipo: 'transferir'; caregiverId: string; etiqueta: string }
  | null;

export function PantallaDesvinculacionDispositivo({
  senior,
  estado,
  alReintentar,
  alDesvincular,
  alTransferirA,
}: PropsDesvinculacionDispositivo): ReactElement | null {
  const [confirmacion, setConfirmacion] = useState<Confirmacion>(null);

  if (estado.tipo === 'sesionVencida') {
    // S12: nada de una vinculación que mienta; el navegador va al login.
    return null;
  }

  if (estado.tipo === 'cargando') {
    return (
      <View style={estilos.pantalla}>
        <Encabezado senior={senior} />
        <Text style={estilos.estado} allowFontScaling>
          Mirando la vinculación del dispositivo...
        </Text>
      </View>
    );
  }

  if (estado.tipo === 'error') {
    return (
      <View style={estilos.pantalla}>
        <Encabezado senior={senior} />
        <View style={estilos.error}>
          <Text style={[estilos.estado, estilos.textoAviso]} accessibilityRole="alert" allowFontScaling>
            {estado.mensaje}
          </Text>
          {estado.transferencia !== undefined ? (
            <BloqueTransferencia
              transferencia={estado.transferencia}
              abrirConfirmacion={setConfirmacion}
            />
          ) : (
            <Pressable
              style={estilos.botonPrincipal}
              accessibilityRole="button"
              accessibilityLabel="Volver a intentar"
              accessibilityHint="Vuelve a pedir la vinculación de este perfil al servidor"
              onPress={alReintentar}
            >
              <Text style={estilos.textoBotonPrincipal} allowFontScaling>
                Volver a intentar
              </Text>
            </Pressable>
          )}
        </View>
        {confirmacion !== null ? (
          <TarjetaConfirmacion
            confirmacion={confirmacion}
            nombreDelSenior={senior.fullName}
            cerrar={() => setConfirmacion(null)}
            onDesvincular={alDesvincular}
            onTransferirA={alTransferirA}
          />
        ) : null}
      </View>
    );
  }

  const { contexto } = estado;
  return (
    <View style={estilos.pantalla}>
      <Encabezado senior={senior} />
      <ScrollView contentContainerStyle={estilos.contenido} keyboardShouldPersistTaps="handled">
        <TarjetaPerfil senior={contexto.senior} />
        <SeccionRed cuidadores={contexto.cuidadores} />
        <Text style={estilos.conservacionTexto} allowFontScaling>
          La actividad y la bitácora se conservan. Sólo se desvincula el teléfono;
          los vínculos de familiares y la ficha médica quedan intactos.
        </Text>
        <Pressable
          style={estilos.botonPrincipal}
          accessibilityRole="button"
          accessibilityLabel={`Desvincular el dispositivo de ${senior.fullName}`}
          accessibilityHint="Abre la confirmación para quitar el teléfono de este perfil"
          onPress={() => setConfirmacion({ tipo: 'desvincular' })}
        >
          <Text style={estilos.textoBotonPrincipal} allowFontScaling>
            Desvincular el dispositivo
          </Text>
        </Pressable>
      </ScrollView>

      {confirmacion !== null ? (
        <TarjetaConfirmacion
          confirmacion={confirmacion}
          nombreDelSenior={senior.fullName}
          cerrar={() => setConfirmacion(null)}
          onDesvincular={alDesvincular}
          onTransferirA={alTransferirA}
        />
      ) : null}
    </View>
  );
}

function Encabezado({ senior }: { senior: PerfilSenior }): ReactElement {
  return (
    <Text
      style={estilos.titulo}
      accessibilityRole="header"
      allowFontScaling
      accessibilityLabel="Desvincular el dispositivo"
      accessibilityHint={`El teléfono ligado al perfil de ${senior.fullName}`}
    >
      Desvincular el dispositivo
    </Text>
  );
}

/** La proyección pública exacta: el estado de vínculo del servidor, igual que el panel. */
function TarjetaPerfil({ senior }: { senior: PerfilSenior }): ReactElement {
  const pendiente = senior.linkStatus !== 'LINKED';
  return (
    <View style={estilos.tarjeta}>
      <Text style={estilos.nombre} allowFontScaling>
        {senior.fullName}
      </Text>
      <Text
        style={[estilos.vinculo, pendiente ? estilos.vinculoPendiente : estilos.vinculoVinculado]}
        allowFontScaling
      >
        {pendiente ? 'Pendiente de vincular' : 'Vinculado'}
      </Text>
      <Text style={estilos.zona} allowFontScaling>
        {`Zona horaria: ${senior.timezone}`}
      </Text>
    </View>
  );
}

/**
 * La red queda: la desvinculación del DISPOSITIVO no revoca vínculos de
 * familiares ni borra nada histórico (RF-9.2 visual, tomado del contrato).
 * La etiqueta de principal se distingue por TEXTO + FORMA (SN-4), nunca sólo
 * color.
 */
function SeccionRed({ cuidadores }: { cuidadores: CuidadorVinculado[] }): ReactElement {
  return (
    <View style={estilos.seccion}>
      <Text
        style={estilos.subtitulo}
        accessibilityRole="header"
        allowFontScaling
        accessibilityLabel="Red de cuidadores"
        accessibilityHint="Los familiares que siguen acompañando este perfil"
      >
        Red de cuidadores
      </Text>
      {cuidadores.length === 0 ? (
        <Text style={estilos.textoSecundario} allowFontScaling>
          Todavía no hay familiares vinculados.
        </Text>
      ) : (
        cuidadores.map(cuidador => (
          <View key={cuidador.id} style={estilos.tarjeta}>
            <View style={estilos.fila}>
              <Text style={estilos.nombre} allowFontScaling>
                {cuidador.fullName}
              </Text>
              <Text
                style={cuidador.role === 'OWNER' ? estilos.etiquetaPrincipal : estilos.etiquetaFamiliar}
                allowFontScaling
              >
                {cuidador.role === 'OWNER' ? 'Cuidador principal' : 'Familiar'}
              </Text>
            </View>
          </View>
        ))
      )}
    </View>
  );
}

/**
 * RF-9.1: NINGUNA acción irreversible sale de un toque. La tarjeta es grande
 * (mínimo 48), nombra la consecuencia y anuncia la conservación que el
 * contrato ampara; da el doble toque: confirmar y cancelar.
 */
function TarjetaConfirmacion({
  confirmacion,
  nombreDelSenior,
  cerrar,
  onDesvincular,
  onTransferirA,
}: {
  confirmacion: NonNullable<Confirmacion>;
  nombreDelSenior: string;
  cerrar(): void;
  onDesvincular(): void;
  onTransferirA(caregiverId: string): void;
}): ReactElement {
  const pregunta =
    confirmacion.tipo === 'desvincular'
      ? `¿Quitar el dispositivo de ${nombreDelSenior}? El teléfono pierde el acceso al perfil y las sesiones previas se cierran.`
      : `¿Hacer cuidador principal a ${confirmacion.etiqueta}? La etiqueta se transfiere antes de desvincular; los permisos no cambian.`;
  const etiquetaDeConfirmar =
    confirmacion.tipo === 'desvincular'
      ? 'Sí, desvincular el dispositivo'
      : 'Sí, transferir la etiqueta de principal';
  return (
    <View style={estilos.confirmacion}>
      <Text
        style={estilos.tituloConfirmacion}
        accessibilityRole="header"
        allowFontScaling
        accessibilityLabel="Confirmar la acción"
        accessibilityHint="Lee la consecuencia antes de confirmar"
      >
        Confirma la acción
      </Text>
      <Text style={estilos.textoConfirmacion} allowFontScaling>
        {pregunta}
      </Text>
      <Text style={estilos.textoConfirmacionSecundaria} allowFontScaling>
        Las actividades y la bitácora se conservan. Lo que decide el servidor no se deshace desde
        acá.
      </Text>
      <Pressable
        style={estilos.botonConfirmar}
        accessibilityRole="button"
        accessibilityLabel={etiquetaDeConfirmar}
        accessibilityHint="Confirma la acción descrita arriba: el servidor decide el efecto final"
        onPress={() => {
          if (confirmacion.tipo === 'desvincular') {
            onDesvincular();
          } else {
            onTransferirA(confirmacion.caregiverId);
          }
          cerrar();
        }}
      >
        <Text style={estilos.textoBotonPrincipal} allowFontScaling>
          {etiquetaDeConfirmar}
        </Text>
      </Pressable>
      <Pressable
        style={estilos.botonCancelar}
        accessibilityRole="button"
        accessibilityLabel="No, cancelar"
        accessibilityHint="Cierra la confirmación sin hacer nada"
        onPress={cerrar}
      >
        <Text style={estilos.textoChico} allowFontScaling>
          No, cancelar
        </Text>
      </Pressable>
    </View>
  );
}

/**
 * P9c · RF-9.3: la ruta honesta del `409 CURRENT_OWNER`. El mensaje del sobre
 * ya está arriba, tal cual; acá se ofrece transferir la etiqueta a cada
 * alternativa con el puerto de P8 — CONFIRMADO en la tarjeta grande — y, una
 * vez transferida, volver a intentar la desvinculación. Sin alternativas no
 * hay botón de transferencia que ofrecer (RG-2: nada que el servidor
 * rechazaría garantizado).
 */
function BloqueTransferencia({
  transferencia,
  abrirConfirmacion,
}: {
  transferencia: BloqueTransferencia;
  abrirConfirmacion(entrada: NonNullable<Confirmacion>): void;
}): ReactElement {
  return (
    <View style={estilos.confirmacion}>
      <Text style={estilos.textoConfirmacion} allowFontScaling>
        {transferencia.mensaje}
      </Text>
      {transferencia.alternativas.length === 0 ? (
        <Text style={estilos.textoConfirmacionSecundaria} allowFontScaling>
          Primero invita a otro familiar desde la red de cuidadores del perfil.
        </Text>
      ) : (
        <>
          <Text style={estilos.textoConfirmacionSecundaria} allowFontScaling>
            Transfiere la etiqueta de principal y vuelve a intentar la desvinculación:
          </Text>
          {transferencia.alternativas.map(alternativa => (
            <Pressable
              key={alternativa.id}
              style={estilos.botonChico}
              accessibilityRole="button"
              accessibilityLabel={`Transferir la etiqueta de principal a ${alternativa.fullName}`}
              accessibilityHint="Abre la confirmación para transferir la etiqueta con el puerto de P8"
              onPress={() =>
                abrirConfirmacion({
                  tipo: 'transferir',
                  caregiverId: alternativa.id,
                  etiqueta: alternativa.fullName,
                })
              }
            >
              <Text style={estilos.textoChico} allowFontScaling>
                {`Transferir la etiqueta de principal a ${alternativa.fullName}`}
              </Text>
            </Pressable>
          ))}
        </>
      )}
      <Pressable
        style={estilos.botonChico}
        accessibilityRole="button"
        accessibilityLabel="Volver a intentar la desvinculación"
        accessibilityHint="Abre la confirmación para volver a intentar quitar el dispositivo"
        onPress={() => abrirConfirmacion({ tipo: 'desvincular' })}
      >
        <Text style={estilos.textoChico} allowFontScaling>
          Volver a intentar la desvinculación
        </Text>
      </Pressable>
    </View>
  );
}

const estilos = StyleSheet.create({
  pantalla: {
    flex: 1,
    backgroundColor: colores.fondo,
    paddingHorizontal: aire.margenLateral,
    paddingVertical: aire.aireVertical,
  },
  titulo: {
    fontSize: tipografia.titulo,
    color: colores.tinta,
    lineHeight: tipografia.titulo * tipografia.interlineado,
    textAlign: 'center',
  },
  subtitulo: {
    fontSize: tipografia.cuerpo,
    color: colores.tinta,
    fontWeight: 'bold',
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
    marginBottom: espaciado.md,
  },
  estado: {
    fontSize: tipografia.cuerpo,
    color: colores.tinta,
    textAlign: 'center',
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
    marginTop: espaciado.xl,
  },
  error: {
    marginTop: espaciado.xxl,
    alignItems: 'center',
  },
  textoAviso: {
    color: colores.aviso,
  },
  contenido: {
    gap: toque.separacion,
    paddingBottom: espaciado.xl,
  },
  seccion: {
    marginTop: espaciado.lg,
  },
  tarjeta: {
    backgroundColor: colores.superficie,
    borderRadius: radio.chico,
    borderWidth: 1,
    borderColor: colores.linea,
    paddingVertical: aire.rellenoTarjetaVertical,
    paddingHorizontal: aire.rellenoTarjetaHorizontal,
    marginBottom: toque.separacion,
  },
  fila: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: espaciado.sm,
    flexWrap: 'wrap',
  },
  nombre: {
    fontSize: tipografia.cuerpo,
    color: colores.tinta,
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
  },
  vinculo: {
    fontSize: tipografia.cuerpoSecundario,
    lineHeight: tipografia.cuerpoSecundario * tipografia.interlineado,
    marginTop: espaciado.xs,
  },
  vinculoPendiente: {
    color: colores.aviso,
  },
  vinculoVinculado: {
    color: colores.exito,
  },
  zona: {
    fontSize: tipografia.cuerpoSecundario,
    color: colores.tintaSecundaria,
    lineHeight: tipografia.cuerpoSecundario * tipografia.interlineado,
    marginTop: espaciado.xs,
  },
  conservacionTexto: {
    fontSize: tipografia.cuerpo,
    color: colores.tinta,
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
    marginTop: espaciado.md,
  },
  etiquetaPrincipal: {
    fontSize: tipografia.cuerpoSecundario,
    color: colores.tinta,
    fontWeight: 'bold',
    borderWidth: 2,
    borderColor: colores.linea,
    borderRadius: radio.chico,
    paddingHorizontal: espaciado.sm,
    paddingVertical: espaciado.xs,
    backgroundColor: colores.infoFondo,
    overflow: 'hidden',
  },
  etiquetaFamiliar: {
    fontSize: tipografia.cuerpoSecundario,
    color: colores.tintaSecundaria,
  },
  textoSecundario: {
    fontSize: tipografia.cuerpoSecundario,
    color: colores.tintaSecundaria,
    lineHeight: tipografia.cuerpoSecundario * tipografia.interlineado,
    marginTop: espaciado.xs,
  },
  botonChico: {
    minHeight: toque.minimo,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: radio.chico,
    borderWidth: 1,
    borderColor: colores.linea,
    backgroundColor: colores.superficie,
    paddingHorizontal: espaciado.lg,
    paddingVertical: espaciado.md,
    alignSelf: 'flex-start',
  },
  botonPrincipal: {
    minHeight: toque.minimo,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: radio.chico,
    backgroundColor: colores.tinta,
    paddingHorizontal: espaciado.xl,
    paddingVertical: espaciado.md,
    marginTop: espaciado.lg,
  },
  textoBotonPrincipal: {
    fontSize: tipografia.cuerpo,
    color: colores.fondo,
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
  },
  textoChico: {
    fontSize: tipografia.cuerpoSecundario,
    color: colores.tinta,
    lineHeight: tipografia.cuerpoSecundario * tipografia.interlineado,
  },
  confirmacion: {
    backgroundColor: colores.superficie,
    borderRadius: radio.grande,
    borderWidth: 2,
    borderColor: colores.tinta,
    paddingVertical: aire.rellenoTarjetaVertical,
    paddingHorizontal: aire.rellenoTarjetaHorizontal,
    marginTop: espaciado.sm,
  },
  tituloConfirmacion: {
    fontSize: tipografia.cuerpo,
    color: colores.tinta,
    fontWeight: 'bold',
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
    marginBottom: espaciado.sm,
  },
  textoConfirmacion: {
    fontSize: tipografia.cuerpo,
    color: colores.tinta,
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
    marginBottom: espaciado.sm,
  },
  textoConfirmacionSecundaria: {
    fontSize: tipografia.cuerpoSecundario,
    color: colores.tintaSecundaria,
    lineHeight: tipografia.cuerpoSecundario * tipografia.interlineado,
    marginBottom: espaciado.md,
  },
  botonConfirmar: {
    minHeight: toque.minimo,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: radio.chico,
    backgroundColor: colores.tinta,
    paddingHorizontal: espaciado.xl,
    paddingVertical: espaciado.md,
    marginBottom: toque.separacion,
  },
  botonCancelar: {
    minHeight: toque.minimo,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: radio.chico,
    borderWidth: 1,
    borderColor: colores.linea,
    backgroundColor: colores.superficie,
    paddingHorizontal: espaciado.xl,
    paddingVertical: espaciado.md,
  },
});
