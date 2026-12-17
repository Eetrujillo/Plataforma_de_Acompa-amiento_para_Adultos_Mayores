import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { ReactElement } from 'react';
import type { AsignacionCuidador, PuertoRedCuidadores } from '../../red/datos/puertoRedCuidadores';
import { useAsignaciones } from './useAsignaciones';
import { aire } from '../../diseno';
import { colores, espaciado, radio, tipografia, toque } from '../../tema';

/**
 * Pantalla de ASIGNACIÓN de cuidadores de un adulto mayor (T7 · S4/S5/S6
 * del `odd/tasks/rol-cuidador.md`) — sólo el familiar: la asignación es
 * explícita y por perfil, sin ella el cuidador no ve nada (S4). El estado
 * lo lleva `useAsignaciones`; el puerto inyectado (`red`) es el del contrato
 * de `docs/seniors-api.md` § Asignaciones. El interruptor de confianza es
 * por (cuidador × adulto mayor) (S6) y el retiro pasa SIEMPRE por la
 * confirmación que nombra la regla S5 del servidor (RF-8.4 del repo).
 */

const SIN_SALIDA = (): void => undefined;

export interface PropsPantallaAsignaciones {
  /** El encabezado y las pistas: de qué adulto mayor es esta administración. */
  perfil: { id: string; fullName: string };
  /** El puerto de la red de cuidadores, inyectado; los tests no tocan axios. */
  red: PuertoRedCuidadores;
  /** Regreso al perfil del adulto mayor. */
  alVolver(): void;
  /** S12: opcional — sin ella la pantalla igual deja de dibujar un estado que mienta. */
  alSesionVencida?(): void | Promise<void>;
}

export function PantallaAsignaciones({
  perfil,
  red,
  alVolver,
  alSesionVencida,
}: PropsPantallaAsignaciones): ReactElement | null {
  const { estado, enVuelo, recargar, asignar, cambiarConfianza, desasignar } = useAsignaciones({
    seniorId: perfil.id,
    red,
    alSesionVencida: alSesionVencida ?? SIN_SALIDA,
  });
  const [porQuitar, setPorQuitar] = useState<AsignacionCuidador | null>(null);

  if (estado.tipo === 'sesionVencida') {
    // S12: nada de una administración que mienta; el navegador va al login.
    return null;
  }

  if (estado.tipo === 'cargando') {
    return (
      <View style={estilos.pantalla}>
        <Encabezado nombre={perfil.fullName} alVolver={alVolver} />
        <Text style={estilos.estado} allowFontScaling>
          Mirando los cuidadores de {perfil.fullName}...
        </Text>
      </View>
    );
  }

  if (estado.tipo === 'error') {
    return (
      <View style={estilos.pantalla}>
        <Encabezado nombre={perfil.fullName} alVolver={alVolver} />
        <View style={estilos.cuerpoDeEstado}>
          <Text style={[estilos.estado, estilos.textoAviso]} accessibilityRole="alert" allowFontScaling>
            {estado.mensaje}
          </Text>
          <Pressable
            style={estilos.botonPrincipal}
            accessibilityRole="button"
            accessibilityLabel="Volver a intentar"
            accessibilityHint="Vuelve a pedir las asignaciones y tu red al servidor"
            onPress={() => recargar()}
          >
            <Text style={estilos.textoBotonPrincipal} allowFontScaling>
              Volver a intentar
            </Text>
          </Pressable>
        </View>
      </View>
    );
  }

  const ocupado = enVuelo !== null;

  return (
    <View style={estilos.pantalla}>
      <Encabezado nombre={perfil.fullName} alVolver={alVolver} />

      <ScrollView contentContainerStyle={estilos.contenido}>
        {estado.aviso === 'yaActivo' ? (
          <Text style={estilos.avisoExito} accessibilityRole="status" allowFontScaling>
            Ese cuidador ya estaba asignado: la lista se volvió a leer del servidor.
          </Text>
        ) : null}

        <Text
          style={estilos.subtitulo}
          accessibilityRole="header"
          allowFontScaling
          accessibilityLabel="Cuidadores asignados"
          accessibilityHint={`Las asignaciones activas del perfil de ${perfil.fullName}`}
        >
          Cuidadores asignados
        </Text>

        {estado.asignados.length === 0 ? (
          <Text style={estilos.textoSecundario} allowFontScaling>
            Nadie todavía: elegí de tu lista.
          </Text>
        ) : (
          estado.asignados.map(asignacion => (
            <TarjetaDeAsignacion
              key={asignacion.caregiverId}
              asignacion={asignacion}
              nombreSenior={perfil.fullName}
              ocupado={ocupado}
              alCambiarConfianza={cambiarConfianza}
              alPedirRetiro={() => setPorQuitar(asignacion)}
            />
          ))
        )}

        <Text
          style={estilos.subtitulo}
          accessibilityRole="header"
          allowFontScaling
          accessibilityLabel="Agregar de mi red"
          accessibilityHint="Los cuidadores vinculados a tu cuenta que todavía no ven este perfil"
        >
          Agregar de mi red
        </Text>

        {estado.candidatos.length === 0 ? (
          <Text style={estilos.textoSecundario} allowFontScaling>
            Primero vinculá un cuidador con tu QR. Sin asignación no ve nada de este perfil.
          </Text>
        ) : (
          estado.candidatos.map(candidato => (
            <View key={candidato.caregiverId} style={estilos.tarjeta}>
              <Text style={estilos.nombre} allowFontScaling>
                {candidato.fullName}
              </Text>
              <Text style={estilos.textoSecundario} allowFontScaling>
                Está en tu lista de vinculados; hasta que lo asignes, no ve este perfil.
              </Text>
              <Pressable
                style={[estilos.botonDeTarjeta, ocupado && estilos.botonApagado]}
                accessibilityRole="button"
                accessibilityLabel={`Asignar a ${candidato.fullName}`}
                accessibilityHint="Da acceso a este adulto mayor: rutina, bitácora, ubicación y SOS"
                disabled={ocupado}
                onPress={() => asignar(candidato.caregiverId)}
              >
                <Text style={estilos.textoBotonPrincipal} allowFontScaling>
                  Asignar
                </Text>
              </Pressable>
            </View>
          ))
        )}
      </ScrollView>

      {porQuitar !== null ? (
        <Modal visible transparent animationType="fade" onRequestClose={() => setPorQuitar(null)}>
          <View style={estilos.fondoModal}>
            <View
              style={estilos.hoja}
              accessibilityRole="dialog"
              accessibilityLabel="Quitar cuidador"
            >
              <Text style={estilos.tituloModal} accessibilityRole="header" allowFontScaling>
                ¿Quitar a {porQuitar.fullName}?
              </Text>
              <Text style={estilos.textoModal} allowFontScaling>
                Deja de ver a {perfil.fullName}: la rutina, la bitácora, la ubicación y el SOS.
              </Text>
              <Text style={estilos.textoModal} allowFontScaling>
                <Text style={estilos.textoModalFuerte}>Las actividades ya aprobadas se mantienen;</Text> las
                pendientes que dejó {porQuitar.fullName} vuelven a tu decisión.
              </Text>
              <View style={estilos.filasModal}>
                <Pressable
                  style={[estilos.botonModal, estilos.botonModalSecundario]}
                  accessibilityRole="button"
                  accessibilityLabel="Dejarlo como está"
                  accessibilityHint="Cierra la confirmación sin desasignar a nadie"
                  onPress={() => setPorQuitar(null)}
                >
                  <Text style={estilos.textoBotonSecundario} allowFontScaling>
                    Dejarlo como está
                  </Text>
                </Pressable>
                <Pressable
                  style={estilos.botonModal}
                  accessibilityRole="button"
                  accessibilityLabel="Sí, quitar"
                  accessibilityHint="Desasigna a este cuidador: el servidor reparte lo pendiente (regla S5)"
                  onPress={() => {
                    desasignar(porQuitar.caregiverId);
                    setPorQuitar(null);
                  }}
                >
                  <Text style={estilos.textoBotonPrincipal} allowFontScaling>
                    Sí, quitar
                  </Text>
                </Pressable>
              </View>
            </View>
          </View>
        </Modal>
      ) : null}
    </View>
  );
}

function Encabezado({ nombre, alVolver }: { nombre: string; alVolver(): void }): ReactElement {
  return (
    <View style={estilos.encabezado}>
      <Pressable
        style={estilos.regreso}
        accessibilityRole="button"
        accessibilityLabel="Volver"
        accessibilityHint="Regresa al perfil del adulto mayor"
        onPress={alVolver}
      >
        <Text style={estilos.letraRegreso} allowFontScaling>
          ‹
        </Text>
      </Pressable>
      <View style={estilos.titulos}>
        <Text style={estilos.titulo} accessibilityRole="header" allowFontScaling>
          Cuidadores asignados
        </Text>
        <Text style={estilos.subtituloEncabezado} allowFontScaling>
          Perfil de {nombre}
        </Text>
      </View>
    </View>
  );
}

/**
 * La tarjeta de UNA asignación con SU interruptor (S6): la confianza es por
 * (cuidador × adulto mayor), no una etiqueta global del cuidador. El copy
 * nombra el efecto en ESE perfil y el no-retroceso: apagar no desaprueba lo
 * ya publicado — eso lo decide el servidor, nunca la pantalla.
 */
function TarjetaDeAsignacion({
  asignacion,
  nombreSenior,
  ocupado,
  alCambiarConfianza,
  alPedirRetiro,
}: {
  asignacion: AsignacionCuidador;
  nombreSenior: string;
  ocupado: boolean;
  alCambiarConfianza(caregiverId: string, trusted: boolean): void;
  alPedirRetiro(): void;
}): ReactElement {
  return (
    <View style={estilos.tarjeta}>
      <Text style={estilos.nombre} allowFontScaling>
        {asignacion.fullName}
      </Text>
      <View style={estilos.filaConfianza}>
        <Interruptor
          etiqueta={`Cuidador de confianza de ${asignacion.fullName}`}
          encendido={asignacion.trusted}
          deshabilitado={ocupado}
          alCambiar={() => alCambiarConfianza(asignacion.caregiverId, !asignacion.trusted)}
        />
        <Text style={estilos.etiquetaConfianza} allowFontScaling>
          Cuidador de confianza
        </Text>
      </View>
      <Text style={estilos.textoSecundario} allowFontScaling>
        Con la confianza encendida, las actividades que {asignacion.fullName} cree para{' '}
        {nombreSenior} se publican directo, sin pasar por tu aprobación. Apagarla no desaprueba lo
        que ya se publicó.
      </Text>
      <Pressable
        style={[estilos.botonDeTarjeta, estilos.botonDeTarjetaSecundario]}
        accessibilityRole="button"
        accessibilityLabel={`Quitar a ${asignacion.fullName}`}
        accessibilityHint="Abre la confirmación con la regla de transición al retirarlo"
        disabled={ocupado}
        onPress={alPedirRetiro}
      >
        <Text style={estilos.textoBotonSecundario} allowFontScaling>
          Quitar
        </Text>
      </Pressable>
    </View>
  );
}

/**
 * El interruptor (S6): un Pressable con rol «switch» y estado accesible
 * `checked`, grande al toque (48) y legible por forma, no sólo por color.
 */
function Interruptor({
  etiqueta,
  encendido,
  deshabilitado,
  alCambiar,
}: {
  etiqueta: string;
  encendido: boolean;
  deshabilitado: boolean;
  alCambiar(): void;
}): ReactElement {
  return (
    <Pressable
      style={[estilos.interruptor, encendido ? estilos.interruptorEncendido : estilos.interruptorApagado]}
      accessibilityRole="switch"
      accessibilityState={{ checked: encendido, disabled: deshabilitado }}
      accessibilityLabel={etiqueta}
      accessibilityHint="Encendido, las actividades de este cuidador en este perfil se publican directo"
      disabled={deshabilitado}
      onPress={alCambiar}
    >
      <View style={encendido ? estilos.pulsoEncendido : estilos.pulsoApagado} />
    </Pressable>
  );
}

const estilos = StyleSheet.create({
  pantalla: {
    flex: 1,
    backgroundColor: colores.fondo,
    paddingHorizontal: aire.margenLateral,
    paddingVertical: aire.aireVertical,
    gap: aire.separacionBloques,
  },
  encabezado: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: espaciado.sm,
  },
  regreso: {
    minHeight: toque.minimo,
    minWidth: toque.minimo,
    borderRadius: radio.chico,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colores.linea,
    backgroundColor: colores.superficie,
    alignItems: 'center',
    justifyContent: 'center',
  },
  letraRegreso: {
    fontSize: tipografia.titulo,
    color: colores.tinta,
  },
  titulos: {
    flex: 1,
  },
  titulo: {
    fontSize: tipografia.titulo,
    fontWeight: '700',
    color: colores.tinta,
  },
  subtituloEncabezado: {
    fontSize: tipografia.cuerpoSecundario,
    color: colores.tintaSecundaria,
  },
  contenido: {
    gap: espaciado.md,
    paddingBottom: espaciado.xxl,
  },
  subtitulo: {
    fontSize: tipografia.cuerpo,
    fontWeight: '700',
    color: colores.tinta,
    marginTop: espaciado.sm,
  },
  estado: {
    fontSize: tipografia.cuerpo,
    color: colores.tintaSecundaria,
  },
  textoAviso: {
    color: colores.aviso,
    fontWeight: '700',
    textAlign: 'center',
  },
  cuerpoDeEstado: {
    padding: espaciado.xl,
    gap: espaciado.md,
    alignItems: 'center',
  },
  avisoExito: {
    fontSize: tipografia.cuerpoSecundario,
    fontWeight: '700',
    color: colores.exito,
    backgroundColor: colores.exitoFondo,
    borderRadius: radio.chico,
    paddingVertical: aire.rellenoAvisoVertical,
    paddingHorizontal: aire.rellenoAvisoHorizontal,
  },
  textoSecundario: {
    fontSize: tipografia.cuerpoSecundario,
    color: colores.tintaSecundaria,
  },
  tarjeta: {
    backgroundColor: colores.superficie,
    borderRadius: radio.chico,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colores.linea,
    paddingVertical: aire.rellenoTarjetaVertical,
    paddingHorizontal: aire.rellenoTarjetaHorizontal,
    gap: espaciado.sm,
  },
  nombre: {
    fontSize: tipografia.cuerpo,
    fontWeight: '700',
    color: colores.tinta,
  },
  filaConfianza: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: espaciado.sm,
  },
  etiquetaConfianza: {
    fontSize: tipografia.cuerpo,
    color: colores.tinta,
    flexShrink: 1,
  },
  interruptor: {
    width: 56,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    padding: 2,
  },
  interruptorEncendido: {
    backgroundColor: colores.exito,
    alignItems: 'flex-end',
  },
  interruptorApagado: {
    backgroundColor: colores.linea,
    alignItems: 'flex-start',
  },
  pulsoEncendido: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
  },
  pulsoApagado: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colores.superficie,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colores.tintaSecundaria,
  },
  botonDeTarjeta: {
    minHeight: toque.minimo,
    borderRadius: radio.chico,
    alignItems: 'center',
    justifyContent: 'center',
  },
  botonDeTarjetaSecundario: {
    backgroundColor: colores.superficie,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colores.tinta,
  },
  botonApagado: {
    opacity: 0.5,
  },
  textoBotonPrincipal: {
    fontSize: tipografia.cuerpo,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  textoBotonSecundario: {
    fontSize: tipografia.cuerpo,
    fontWeight: '700',
    color: colores.tinta,
  },
  botonPrincipal: {
    minHeight: toque.minimo,
    borderRadius: radio.grande,
    backgroundColor: colores.tinta,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fondoModal: {
    flex: 1,
    backgroundColor: 'rgba(36, 49, 59, 0.5)',
    justifyContent: 'flex-end',
  },
  hoja: {
    backgroundColor: colores.superficie,
    borderTopLeftRadius: radio.grande,
    borderTopRightRadius: radio.grande,
    padding: espaciado.xl,
    gap: espaciado.md,
  },
  tituloModal: {
    fontSize: tipografia.titulo,
    fontWeight: '700',
    color: colores.tinta,
  },
  textoModal: {
    fontSize: tipografia.cuerpoSecundario,
    color: colores.tintaSecundaria,
  },
  textoModalFuerte: {
    color: colores.tinta,
    fontWeight: '700',
  },
  filasModal: {
    flexDirection: 'row',
    gap: espaciado.sm,
    marginTop: espaciado.sm,
  },
  botonModal: {
    flex: 1,
    minHeight: toque.minimo,
    borderRadius: radio.grande,
    backgroundColor: colores.tinta,
    alignItems: 'center',
    justifyContent: 'center',
  },
  botonModalSecundario: {
    backgroundColor: colores.superficie,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colores.tinta,
  },
});
