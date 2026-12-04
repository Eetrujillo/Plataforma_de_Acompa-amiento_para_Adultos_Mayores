import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { ReactElement } from 'react';
import type { EstadoRed } from './useRedCuidadores';
import type { CuidadorVinculado, InvitacionPendiente } from '../datos/puertoRed';
import type { PerfilSenior } from '../datos/puertoPerfiles';
import { colores, espaciado, radio, tipografia, toque } from '../../tema';

/**
 * Pantalla P8 · red de cuidadores (HU-005 + HU-011, desvincular de HU-012).
 * Presentacional: el estado del contrato lo decide el gancho y el navegador
 * reacciona (RG-2). Del token de la invitación esta pantalla no sabe nada
 * (RG-3) y el aviso del 202 es un texto fijo que no dice si la cuenta existe
 * (RF-8.1). El formato del correo lo valida el servidor: la UI no verifica
 * cuentas ni interpreta códigos (RF-8.1, RF-8.3).
 */
export interface PropsRedCuidadores {
  /** Para las pistas de accesibilidad: de qué perfil es esta red. */
  senior: PerfilSenior;
  estado: EstadoRed;
  /** RG-4: la ÚNICA salida del estado de error. */
  alReintentar(): void;
  /** Regreso al panel del familiar. */
  alRegresar(): void;
  /** P8b. */
  alInvitar(email: string): void;
  /** P8c. */
  alRevocarInvitacion(invitationId: string): void;
  /** P8d. */
  alAsignarPrincipal(caregiverId: string): void;
  /** HU-012. */
  alDesvincular(caregiverId: string): void;
}

type Confirmacion =
  | { tipo: 'desvincular'; caregiverId: string; etiqueta: string }
  | { tipo: 'revocar'; invitationId: string; etiqueta: string }
  | { tipo: 'asignar'; caregiverId: string; etiqueta: string };

export function PantallaRedCuidadores({
  senior,
  estado,
  alReintentar,
  alRegresar,
  alInvitar,
  alRevocarInvitacion,
  alAsignarPrincipal,
  alDesvincular,
}: PropsRedCuidadores): ReactElement | null {
  const [borradorCorreo, setBorradorCorreo] = useState('');
  const [confirmacion, setConfirmacion] = useState<Confirmacion | null>(null);

  if (estado.tipo === 'sesionVencida') {
    // S12: nada de una red que mienta; el navegador va al login.
    return null;
  }

  if (estado.tipo === 'cargando') {
    return (
      <View style={estilos.pantalla}>
        <Text style={estilos.titulo} accessibilityRole="header" allowFontScaling accessibilityLabel="Red de cuidadores" accessibilityHint={`Los familiares vinculados al perfil de ${senior.fullName}`}>
          Red de cuidadores
        </Text>
        <Text style={estilos.estado} allowFontScaling>
          Mirando la red de cuidadores...
        </Text>
      </View>
    );
  }

  if (estado.tipo === 'error') {
    return (
      <View style={estilos.pantalla}>
        <Text style={estilos.titulo} accessibilityRole="header" allowFontScaling accessibilityLabel="Red de cuidadores" accessibilityHint={`Los familiares vinculados al perfil de ${senior.fullName}`}>
          Red de cuidadores
        </Text>
        <View style={estilos.error}>
          <Text style={[estilos.estado, estilos.textoAviso]} accessibilityRole="alert" allowFontScaling>
            {estado.mensaje}
          </Text>
          <Pressable
            style={estilos.botonPrincipal}
            accessibilityRole="button"
            accessibilityLabel="Volver a intentar"
            accessibilityHint="Vuelve a pedir la red de este perfil al servidor"
            onPress={alReintentar}
          >
            <Text style={estilos.textoBotonPrincipal} allowFontScaling>
              Volver a intentar
            </Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <View style={estilos.pantalla}>
      <Encabezado senior={senior} alRegresar={alRegresar} />

      {estado.aviso === 'invitacionEnviada' ? (
        <Text style={estilos.avisoExito} accessibilityRole="alert" allowFontScaling>
          La invitación se envió. La persona la acepta desde su propio correo; si todavía no tiene
          cuenta, se registra con esa dirección.
        </Text>
      ) : null}

      <ScrollView contentContainerStyle={estilos.contenido} keyboardShouldPersistTaps="handled">
        <SeccionVinculados
          cuidadores={estado.cuidadores}
          abrirConfirmacion={setConfirmacion}
        />

        <SeccionInvitacion
          borrador={borradorCorreo}
          alCambiarBorrador={setBorradorCorreo}
          alInvitar={alInvitar}
        />

        <SeccionInvitaciones
          invitaciones={estado.invitaciones}
          abrirConfirmacion={setConfirmacion}
        />
      </ScrollView>

      {confirmacion !== null ? (
        <TarjetaConfirmacion
          confirmacion={confirmacion}
          cerrar={() => setConfirmacion(null)}
          onDesvincular={alDesvincular}
          onRevocar={alRevocarInvitacion}
          onAsignar={alAsignarPrincipal}
        />
      ) : null}
    </View>
  );
}

function Encabezado({ senior, alRegresar }: { senior: PerfilSenior; alRegresar(): void }): ReactElement {
  return (
    <View style={estilos.encabezado}>
      <Text
        style={estilos.titulo}
        accessibilityRole="header"
        allowFontScaling
        accessibilityLabel="Red de cuidadores"
        accessibilityHint={`Los familiares vinculados al perfil de ${senior.fullName}`}
      >
        Red de cuidadores
      </Text>
      <Pressable
        style={estilos.botonChico}
        accessibilityRole="button"
        accessibilityLabel="Volver al panel"
        accessibilityHint="Regresa a la lista de adultos mayores"
        onPress={alRegresar}
      >
        <Text style={estilos.textoChico} allowFontScaling>
          Volver al panel
        </Text>
      </Pressable>
    </View>
  );
}

/**
 * P8a · HU-005: los N vinculados, con la etiqueta de PRINCIPAL por texto y
 * forma (SN-4) — nunca sólo color. Al OWNER no se le ofrece desvincular ni
 * asignar: el servidor respondería `409 CURRENT_OWNER` garantizado y no se
 * dibuja un control que no puede funcionar (S4 del tramo C).
 */
function SeccionVinculados({
  cuidadores,
  abrirConfirmacion,
}: {
  cuidadores: CuidadorVinculado[];
  abrirConfirmacion(entrada: Confirmacion): void;
}): ReactElement {
  return (
    <View style={estilos.seccion}>
      <Text
        style={estilos.subtitulo}
        accessibilityRole="header"
        allowFontScaling
        accessibilityLabel="Familiares vinculados"
        accessibilityHint="Los familiares que acompañan este perfil"
      >
        Familiares vinculados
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
            <Text style={estilos.textoSecundario} allowFontScaling>
              {`Vinculado desde: ${cuidador.linkedAt}`}
            </Text>
            {cuidador.role !== 'OWNER' ? (
              <View style={estilos.filaDeBotones}>
                <Pressable
                  style={estilos.botonChico}
                  accessibilityRole="button"
                  accessibilityLabel={`Asignar principal a ${cuidador.fullName}`}
                  accessibilityHint="Abre la confirmación para transferir la etiqueta de cuidador principal"
                  onPress={() =>
                    abrirConfirmacion({ tipo: 'asignar', caregiverId: cuidador.id, etiqueta: cuidador.fullName })
                  }
                >
                  <Text style={estilos.textoChico} allowFontScaling>
                    Asignar principal
                  </Text>
                </Pressable>
                <Pressable
                  style={estilos.botonChico}
                  accessibilityRole="button"
                  accessibilityLabel={`Desvincular a ${cuidador.fullName}`}
                  accessibilityHint="Abre la confirmación para quitar el acceso de este familiar"
                  onPress={() =>
                    abrirConfirmacion({ tipo: 'desvincular', caregiverId: cuidador.id, etiqueta: cuidador.fullName })
                  }
                >
                  <Text style={estilos.textoChico} allowFontScaling>
                    Desvincular
                  </Text>
                </Pressable>
              </View>
            ) : null}
          </View>
        ))
      )}
    </View>
  );
}

/** P8b: la invitación. El formato del correo lo decide el servidor (RF-8.1). */
function SeccionInvitacion({
  borrador,
  alCambiarBorrador,
  alInvitar,
}: {
  borrador: string;
  alCambiarBorrador(valor: string): void;
  alInvitar(email: string): void;
}): ReactElement {
  const listo = borrador.trim().length > 0;
  return (
    <View style={estilos.seccion}>
      <Text
        style={estilos.subtitulo}
        accessibilityRole="header"
        allowFontScaling
        accessibilityLabel="Invitar a otro familiar"
        accessibilityHint="Envía un enlace de invitación por correo"
      >
        Invitar a otro familiar
      </Text>
      <TextInput
        style={estilos.campo}
        value={borrador}
        onChangeText={alCambiarBorrador}
        accessibilityLabel="Correo del familiar a invitar"
        accessibilityHint="La dirección donde llegará el enlace de invitación"
        placeholder="ana@example.com"
        inputMode="email"
        autoCapitalize="none"
        autoComplete="email"
      />
      {listo ? (
        <Pressable
          style={estilos.botonChico}
          accessibilityRole="button"
          accessibilityLabel="Invitar"
          accessibilityHint="Envía el enlace de invitación a la dirección escrita"
          onPress={() => alInvitar(borrador)}
        >
          <Text style={estilos.textoChico} allowFontScaling>
            Invitar
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/**
 * P8c: las pendientes, con su vencimiento tomado de `expiresAt` del
 * servidor. La revocación tampoco sale de un toque: abre la misma tarjeta
 * de confirmación grande.
 */
function SeccionInvitaciones({
  invitaciones,
  abrirConfirmacion,
}: {
  invitaciones: InvitacionPendiente[];
  abrirConfirmacion(entrada: Confirmacion): void;
}): ReactElement {
  return (
    <View style={estilos.seccion}>
      <Text
        style={estilos.subtitulo}
        accessibilityRole="header"
        allowFontScaling
        accessibilityLabel="Invitaciones pendientes"
        accessibilityHint="Las invitaciones que todavía se pueden revocar"
      >
        Invitaciones pendientes
      </Text>
      {invitaciones.length === 0 ? (
        <Text style={estilos.textoSecundario} allowFontScaling>
          No hay invitaciones pendientes.
        </Text>
      ) : (
        invitaciones.map(invitacion => (
          <View key={invitacion.id} style={estilos.tarjeta}>
            <Text style={estilos.nombre} allowFontScaling>
              {invitacion.email}
            </Text>
            <Text style={estilos.textoSecundario} allowFontScaling>
              {`Vence: ${invitacion.expiresAt}`}
            </Text>
            <Pressable
              style={estilos.botonChico}
              accessibilityRole="button"
              accessibilityLabel={`Revocar la invitación de ${invitacion.email}`}
              accessibilityHint="Abre la confirmación para revocar esta invitación pendiente"
              onPress={() =>
                abrirConfirmacion({ tipo: 'revocar', invitationId: invitacion.id, etiqueta: invitacion.email })
              }
            >
              <Text style={estilos.textoChico} allowFontScaling>
                Revocar
              </Text>
            </Pressable>
          </View>
        ))
      )}
    </View>
  );
}

/**
 * RF-8.4: NINGUNA acción irreversible sale de un toque. La tarjeta es
 * grande (mínimo 48), nombra la consecuencia y da el doble toque:
 * confirmar y cancelar.
 */
function TarjetaConfirmacion({
  confirmacion,
  cerrar,
  onDesvincular,
  onRevocar,
  onAsignar,
}: {
  confirmacion: Confirmacion;
  cerrar(): void;
  onDesvincular(caregiverId: string): void;
  onRevocar(invitationId: string): void;
  onAsignar(caregiverId: string): void;
}): ReactElement {
  const pregunta =
    confirmacion.tipo === 'desvincular'
      ? `¿Quitar el acceso de ${confirmacion.etiqueta} a este perfil? El familiar deja de ver el adulto mayor hasta que una nueva invitación lo sume.`
      : confirmacion.tipo === 'revocar'
        ? `¿Revocar la invitación de ${confirmacion.etiqueta}? El enlace deja de estar pendiente y la persona no podrá aceptarlo.`
        : `¿Hacer cuidador principal a ${confirmacion.etiqueta}? Es una etiqueta, no un privilegio: los permisos no cambian.`;
  const etiquetaDeConfirmar =
    confirmacion.tipo === 'desvincular'
      ? 'Sí, quitar el acceso'
      : confirmacion.tipo === 'revocar'
        ? 'Sí, revocar la invitación'
        : 'Sí, asignar la etiqueta de principal';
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
        Lo que decide el servidor no se deshace desde acá: el historial y la ficha médica del adulto
        mayor no se borran.
      </Text>
      <Pressable
        style={estilos.botonConfirmar}
        accessibilityRole="button"
        accessibilityLabel={etiquetaDeConfirmar}
        accessibilityHint="Confirma la acción descrita arriba: el servidor decide el efecto final"
        onPress={() => {
          cerrar();
          if (confirmacion.tipo === 'desvincular') {
            onDesvincular(confirmacion.caregiverId);
          } else if (confirmacion.tipo === 'revocar') {
            onRevocar(confirmacion.invitationId);
          } else {
            onAsignar(confirmacion.caregiverId);
          }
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

const estilos = StyleSheet.create({
  pantalla: {
    flex: 1,
    backgroundColor: colores.fondo,
    padding: espaciado.xxl,
  },
  encabezado: {
    marginBottom: espaciado.lg,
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
  avisoExito: {
    fontSize: tipografia.cuerpo,
    color: colores.exito,
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
    marginBottom: espaciado.lg,
  },
  contenido: {
    gap: toque.separacion,
    paddingBottom: espaciado.xl,
  },
  seccion: {
    marginBottom: espaciado.lg,
  },
  tarjeta: {
    backgroundColor: colores.superficie,
    borderRadius: radio.chico,
    borderWidth: 1,
    borderColor: colores.linea,
    padding: espaciado.lg,
    marginBottom: toque.separacion,
  },
  fila: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: espaciado.sm,
    flexWrap: 'wrap',
  },
  filaDeBotones: {
    flexDirection: 'row',
    gap: toque.separacion,
    flexWrap: 'wrap',
  },
  nombre: {
    fontSize: tipografia.cuerpo,
    color: colores.tinta,
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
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
  campo: {
    backgroundColor: colores.superficie,
    borderWidth: 1,
    borderColor: colores.linea,
    borderRadius: radio.chico,
    fontSize: tipografia.cuerpo,
    color: colores.tinta,
    minHeight: toque.minimo,
    paddingHorizontal: espaciado.md,
    paddingVertical: espaciado.sm,
    marginBottom: toque.separacion,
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
    padding: espaciado.lg,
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
