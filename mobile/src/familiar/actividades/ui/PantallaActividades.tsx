import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { ReactElement } from 'react';
import type { EstadoActividades } from './useActividades';
import type { Actividad, DecisionDeAprobacion } from '../datos/puertoActividades';
import { horaDePared } from '../dominio/hora';
import { aire } from '../../diseno';
import { colores, espaciado, radio, tipografia, toque } from '../../tema';

/**
 * Pantalla P18 · rutina del día del familiar (HU-016 + HU-018). El estado
 * lo lleva el gancho (`useActividades`): la rutina llega tal cual del
 * servidor con SU `date` y SU orden, y nada se agrega ni reordena acá
 * (RG-2). El retiro es SUAVE (HU-016): el modal lo confirma y el 204 deja
 * el pasado como historia; la lista se recarga DEL SERVIDOR y el aviso es
 * un texto fijo del estado, no una interpretación del código (RG-4, RG-2).
 * Las acciones de aprobación (P19 · HU-017) llegan OPCIONALES por props:
 * la tarjeta pendiente las ofrece sólo si el acto llega cableado — el
 * espacio familiar decide (S2); el cuidador asignado no (S7).
 */
export interface PropsPantallaActividades {
  /** El encabezado: de qué adulto mayor es esta rutina. */
  nombreSenior: string;
  estado: EstadoActividades;
  /** RG-4: la ÚNICA salida del error. */
  alReintentar(): void;
  /** Regreso al panel. */
  alRegresar(): void;
  /** P17a: abrir el formulario de creación. */
  alCrear(): void;
  /**
   * P17b: abrir el formulario de edición de una actividad. S7: el cuidador
   * ASIGNADO no administra la rutina de otro, así que la pantalla no lo
   * ofrece cuando el acto no llega: editar y retirar son del familiar.
   */
  alEditar?(actividad: Actividad): void;
  /** El toque CONFIRMADO del retiro: el gancho manda el DELETE (S7: sólo el familiar). */
  alRetirarConfirmado?(activityId: string): void;
  /**
   * P19 · HU-017: la decisión de UNA ocurrencia. La llama el gancho, que la
   * manda por el puerto y RELEE la rutina del servidor — nada se parchea
   * acá (S3).
   */
  alDecidir?(activityId: string, decision: DecisionDeAprobacion): void;
  /**
   * S2: los botones de decisión SÓLO se dibujan si la sesión es la del
   * OWNER del perfil. Sin la prop (o en falso) no se dibuja un control que
   * el contrato va a rechazar con `403 NOT_TRUSTED_CAREGIVER`.
   */
  puedeDecidir?: boolean;
  /** La actividad cuya decisión está en vuelo: SUS botones no se tocan dos veces. */
  decidiendo?: string | null;
}

const ETIQUETA_DE_ESTADO: Record<Actividad['status'], string> = {
  PENDING_APPROVAL: 'Por aprobar',
  APPROVED: 'Aprobada',
  REJECTED: 'Rechazada',
};

const COLOR_DE_ESTADO = {
  PENDING_APPROVAL: { fondo: colores.avisoFondo, tinta: colores.aviso },
  APPROVED: { fondo: colores.exitoFondo, tinta: colores.exito },
  REJECTED: { fondo: colores.avisoFondo, tinta: colores.aviso },
} as const;

export function PantallaActividades({
  nombreSenior,
  estado,
  alReintentar,
  alRegresar,
  alCrear,
  alEditar,
  alRetirarConfirmado,
  alDecidir,
  puedeDecidir = false,
  decidiendo,
}: PropsPantallaActividades): ReactElement | null {
  const [porRetirar, setPorRetirar] = useState<Actividad | null>(null);
  const [porRechazar, setPorRechazar] = useState<Actividad | null>(null);

  if (estado.tipo === 'sesionVencida') {
    // S12: nada de una rutina que mienta; el navegador va al login.
    return null;
  }

  if (estado.tipo === 'cargando') {
    return (
      <View style={estilos.pantalla}>
        <Encabezado nombreSenior={nombreSenior} alRegresar={alRegresar} />
        <Text style={estilos.estado} allowFontScaling>
          Mirando la rutina de {(nombreSenior.split(' ')[0] ?? nombreSenior)}...
        </Text>
      </View>
    );
  }

  if (estado.tipo === 'error') {
    return (
      <View style={estilos.pantalla}>
        <Encabezado nombreSenior={nombreSenior} alRegresar={alRegresar} />
        <View style={estilos.cuerpoDeEstado}>
          <Text style={[estilos.estado, estilos.textoAviso]} accessibilityRole="alert" allowFontScaling>
            {estado.mensaje}
          </Text>
          <Pressable
            style={estilos.botonPrincipal}
            accessibilityRole="button"
            accessibilityLabel="Volver a intentar"
            accessibilityHint="Vuelve a pedir la rutina al servidor"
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

  const fechaDelDia = estado.fecha;
  const conAviso = estado.aviso === 'actividadRetirada';

  return (
    <View style={estilos.pantalla}>
      <Encabezado nombreSenior={nombreSenior} alRegresar={alRegresar} />

      <ScrollView contentContainerStyle={estilos.contenido}>
        {conAviso ? (
          <Text style={estilos.avisoRetiro} accessibilityRole="status" allowFontScaling>
            Actividad retirada. Sale de la rutina desde hoy; el pasado queda como historia.
          </Text>
        ) : null}

        <Text style={estilos.contadorDia} allowFontScaling accessibilityLabel={`Fecha del día: ${fechaDelDia}`}>
          La rutina del día {fechaDelDia}
        </Text>

        {estado.actividades.length === 0 ? (
          <View style={estilos.cuerpoDeEstado}>
            <Text style={estilos.estado} allowFontScaling>
              No hay actividades para este día.
            </Text>
            <Pressable
              style={estilos.botonPrincipal}
              accessibilityRole="button"
              accessibilityLabel="Nueva actividad"
              accessibilityHint="Abre el formulario para crear la primera actividad del día"
              onPress={alCrear}
            >
              <Text style={estilos.textoBotonPrincipal} allowFontScaling>
                Nueva actividad
              </Text>
            </Pressable>
          </View>
        ) : (
          estado.actividades.map(actividad => (
            <TarjetaDeActividad
              key={actividad.id}
              actividad={actividad}
              {...(alEditar === undefined ? {} : { alEditar: () => alEditar(actividad) })}
              {...(alRetirarConfirmado === undefined
                ? {}
                : { alPedirRetiro: () => setPorRetirar(actividad) })}
              {...(alDecidir === undefined ? {} : { alDecidir })}
              {...(puedeDecidir ? { puedeDecidir: true } : {})}
              {...(alDecidir === undefined ? {} : { alPedirRechazo: () => setPorRechazar(actividad) })}
              {...(decidiendo === undefined ? {} : { decidiendo })}
            />
          ))
        )}
      </ScrollView>

      {estado.actividades.length > 0 ? (
        <Pressable
          style={estilos.botonFlotante}
          accessibilityRole="button"
          accessibilityLabel="Nueva actividad"
          accessibilityHint="Abre el formulario de creación en hora de pared sin zona"
          onPress={alCrear}
        >
          <Text style={estilos.textoBotonPrincipal} allowFontScaling>
            Nueva actividad
          </Text>
        </Pressable>
      ) : null}

      <Modal
        visible={porRetirar !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setPorRetirar(null)}
      >
        <View style={estilos.fondoModal}>
          <View
            style={estilos.hoja}
            accessibilityRole="dialog"
            accessibilityLabel={porRetirar === null ? undefined : 'Retirar actividad'}
          >
            <Text style={estilos.tituloModal} accessibilityRole="header" allowFontScaling>
              Retirar «{porRetirar?.title ?? ''}»
            </Text>
            <Text style={estilos.textoModal} allowFontScaling>
              Sale de la rutina desde hoy. <Text style={estilos.textoModalFuerte}>El pasado queda como historia:</Text> las
              fechas ya vividas se conservan con su estado y su hora.
            </Text>
            <Text style={estilos.textoModal} allowFontScaling>
              Si era repetida, se guarda con el mismo título. Volver a crearla con el mismo nombre es una actividad nueva.
            </Text>
            <View style={estilos.filasModal}>
              <Pressable
                style={[estilos.botonModal, estilos.botonModalSecundario]}
                accessibilityRole="button"
                accessibilityLabel="Dejar la actividad como está"
                onPress={() => setPorRetirar(null)}
              >
                <Text style={estilos.textoBotonSecundario} allowFontScaling>
                  Dejarla como está
                </Text>
              </Pressable>
              <Pressable
                style={estilos.botonModal}
                accessibilityRole="button"
                accessibilityLabel="Retirar"
                accessibilityHint="El 204 marca el retiro suave; el pasado queda conservado"
                onPress={() => {
                  if (porRetirar !== null) {
                    alRetirarConfirmado?.(porRetirar.id);
                  }
                  setPorRetirar(null);
                }}
              >
                <Text style={estilos.textoBotonPrincipal} allowFontScaling>
                  Retirar
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        visible={porRechazar !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setPorRechazar(null)}
      >
        <View style={estilos.fondoModal}>
          <View
            style={estilos.hoja}
            accessibilityRole="dialog"
            accessibilityLabel={porRechazar === null ? undefined : 'Rechazar actividad'}
          >
            <Text style={estilos.tituloModal} accessibilityRole="header" allowFontScaling>
              Rechazar «{porRechazar?.title ?? ''}»
            </Text>
            <Text style={estilos.textoModal} allowFontScaling>
              La actividad rechazada{' '}
              <Text style={estilos.textoModalFuerte}>no aparece nunca</Text> en la rutina del adulto
              mayor.
            </Text>
            <View style={estilos.filasModal}>
              <Pressable
                style={[estilos.botonModal, estilos.botonModalSecundario]}
                accessibilityRole="button"
                accessibilityLabel="Dejar la actividad como está"
                onPress={() => setPorRechazar(null)}
              >
                <Text style={estilos.textoBotonSecundario} allowFontScaling>
                  Dejarla como está
                </Text>
              </Pressable>
              <Pressable
                style={estilos.botonModal}
                accessibilityRole="button"
                accessibilityLabel="Rechazar"
                accessibilityHint="La decisión queda escrita en el servidor con SU autor y no se deshace"
                onPress={() => {
                  if (porRechazar !== null && alDecidir !== undefined) {
                    alDecidir(porRechazar.id, 'REJECTED');
                  }
                  setPorRechazar(null);
                }}
              >
                <Text style={estilos.textoBotonPrincipal} allowFontScaling>
                  Rechazar
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function Encabezado({ nombreSenior, alRegresar }: { nombreSenior: string; alRegresar(): void }): ReactElement {
  return (
    <View style={estilos.encabezado}>
      <Pressable
        style={estilos.regreso}
        accessibilityRole="button"
        accessibilityLabel="Volver"
        accessibilityHint="Regresa al panel del familiar"
        onPress={alRegresar}
      >
        <Text style={estilos.letraRegreso} allowFontScaling>
          ‹
        </Text>
      </Pressable>
      <Text style={estilos.titulo} accessibilityRole="header" allowFontScaling>
        Rutina de {nombreSenior}
      </Text>
    </View>
  );
}

function TarjetaDeActividad({
  actividad,
  puedeDecidir,
  alDecidir,
  alEditar,
  alPedirRetiro,
  alPedirRechazo,
  decidiendo,
}: {
  actividad: Actividad;
  /** S7: sin este acto la tarjeta no ofrece editar (el cuidador asignado no administra). */
  alEditar?(): void;
  /** S7: sin este acto la tarjeta no ofrece retirar. */
  alPedirRetiro?(): void;
  /**
   * P19 · HU-017: la decisión de UNA ocurrencia. S2: junto con
   * `puedeDecidir` — sin la etiqueta del servidor no se dibuja un control
   * que el contrato va a rechazar con `403 NOT_TRUSTED_CAREGIVER`.
   */
  puedeDecidir?: boolean;
  alDecidir?: ((activityId: string, decision: DecisionDeAprobacion) => void) | undefined;
  /** El toque de rechazar pide SU confirmación: la rechazada no aparece nunca. */
  alPedirRechazo?(): void;
  /** HU-017: la actividad cuya decisión vuela; SUS botones no se tocan dos veces. */
  decidiendo?: string | null;
}): ReactElement {
  const pared = horaDePared(actividad.scheduledAt, actividad.timezone);
  const hora = pared.slice(11, 16);
  const paleta = COLOR_DE_ESTADO[actividad.status];
  const cumplida = actividad.completedAt !== undefined;
  const etiquetaDeEstado = cumplida
    ? `Cumplida a las ${horaDePared(actividad.completedAt as string, actividad.timezone).slice(11, 16)}`
    : ETIQUETA_DE_ESTADO[actividad.status];
  const enVuelo = decidiendo === actividad.id;
  const muestraDecisiones =
    actividad.status === 'PENDING_APPROVAL' &&
    puedeDecidir === true &&
    alDecidir !== undefined;

  return (
    <View style={estilos.tarjeta}>
      <View style={estilos.cabezaDeTarjeta}>
        <Text style={estilos.tituloDeTarjeta} allowFontScaling>
          {actividad.title}
        </Text>
        <Text style={estilos.horaDeTarjeta} allowFontScaling>
          {hora}
        </Text>
      </View>
      <Text style={[estilos.chipDeEstado, { backgroundColor: paleta.fondo, color: paleta.tinta }]} allowFontScaling>
        {etiquetaDeEstado}
      </Text>
      {alEditar === undefined && alPedirRetiro === undefined ? null : (
        <View style={estilos.filaDeBotones}>
          {alEditar === undefined ? null : (
            <Pressable
              style={[estilos.botonDeTarjeta, estilos.botonDeTarjetaPrimario]}
              accessibilityRole="button"
              accessibilityLabel={`Editar ${actividad.title}`}
              accessibilityHint="Abre el formulario con los valores de pared que guardó el servidor"
              onPress={alEditar}
            >
              <Text style={estilos.textoBotonPrincipal} allowFontScaling>
                Editar
              </Text>
            </Pressable>
          )}
          {alPedirRetiro === undefined ? null : (
            <Pressable
              style={[estilos.botonDeTarjeta, estilos.botonDeTarjetaSecundario]}
              accessibilityRole="button"
              accessibilityLabel={`Retirar ${actividad.title}`}
              accessibilityHint="Sale de la rutina desde hoy; el pasado queda como historia"
              onPress={alPedirRetiro}
            >
              <Text style={estilos.textoBotonSecundario} allowFontScaling>
                Retirar
              </Text>
            </Pressable>
          )}
        </View>
      )}
      {/*
       * S2: el control SÓLO se dibuja para el OWNER de la red del perfil —
       * un vinculado sin la etiqueta recibiría `403
       * NOT_TRUSTED_CAREGIVER`, y no se ofrece lo que el contrato va a
       * rechazar. Y sólo sobre lo PENDING_APPROVAL: la ocurrencia ya
       * decidida no se re-escribe (`409 ACTIVITY_ALREADY_DECIDED`), el
       * camino de vuelta es reasignar al cuidador de confianza, no otro
       * PUT. La decisión es de UNA ocurrencia (S3): las demás filas no
       * participan.
       */}
      {muestraDecisiones ? (
        <View style={estilos.filaDeBotones}>
          <Pressable
            style={[estilos.botonDeTarjeta, estilos.botonDeTarjetaPrimario]}
            accessibilityRole="button"
            accessibilityLabel={`Aprobar ${actividad.title}`}
            accessibilityHint="La decisión queda escrita en el servidor con SU autor y no se deshace"
            disabled={enVuelo}
            onPress={() => {
              if (!enVuelo) {
                alDecidir?.(actividad.id, 'APPROVED');
              }
            }}
          >
            <Text style={estilos.textoBotonPrincipal} allowFontScaling>
              Aprobar
            </Text>
          </Pressable>
          <Pressable
            style={[estilos.botonDeTarjeta, estilos.botonDeTarjetaSecundario]}
            accessibilityRole="button"
            accessibilityLabel={`Rechazar ${actividad.title}`}
            accessibilityHint="Pide confirmación: la rechazada no aparece nunca en la rutina del adulto mayor"
            disabled={enVuelo}
            onPress={() => {
              if (!enVuelo && alPedirRechazo !== undefined) {
                alPedirRechazo();
              }
            }}
          >
            <Text style={estilos.textoBotonSecundario} allowFontScaling>
              Rechazar
            </Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const estilos = StyleSheet.create({
  pantalla: {
    flex: 1,
    backgroundColor: colores.fondo,
    paddingHorizontal: aire.margenLateral,
    paddingVertical: aire.aireVertical,
    gap: espaciado.sm,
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
  titulo: {
    fontSize: tipografia.titulo,
    fontWeight: '700',
    color: colores.tinta,
    flex: 1,
  },
  contenido: {
    gap: aire.separacionBloques,
    paddingBottom: espaciado.xxl,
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
  contadorDia: {
    fontSize: tipografia.cuerpoSecundario,
    color: colores.tintaSecundaria,
  },
  avisoRetiro: {
    fontSize: tipografia.cuerpoSecundario,
    fontWeight: '700',
    color: colores.exito,
    backgroundColor: colores.exitoFondo,
    borderRadius: radio.chico,
    paddingVertical: aire.rellenoAvisoVertical,
    paddingHorizontal: aire.rellenoAvisoHorizontal,
  },
  tarjeta: {
    backgroundColor: colores.superficie,
    borderRadius: radio.chico,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colores.linea,
    paddingVertical: aire.rellenoTarjetaVertical,
    paddingHorizontal: aire.rellenoTarjetaHorizontal,
    gap: espaciado.md,
  },
  cabezaDeTarjeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: espaciado.sm,
  },
  tituloDeTarjeta: {
    flex: 1,
    fontSize: tipografia.cuerpo,
    fontWeight: '700',
    color: colores.tinta,
  },
  horaDeTarjeta: {
    fontSize: tipografia.cuerpoSecundario,
    color: colores.tintaSecundaria,
  },
  chipDeEstado: {
    alignSelf: 'flex-start',
    fontSize: 13,
    fontWeight: '700',
    borderRadius: radio.chico,
    paddingHorizontal: espaciado.sm,
  },
  filaDeBotones: {
    flexDirection: 'row',
    gap: espaciado.md,
  },
  botonDeTarjeta: {
    flex: 1,
    minHeight: toque.minimo,
    borderRadius: radio.chico,
    alignItems: 'center',
    justifyContent: 'center',
  },
  botonDeTarjetaPrimario: {
    backgroundColor: colores.tinta,
  },
  botonDeTarjetaSecundario: {
    backgroundColor: colores.superficie,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colores.tinta,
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
  botonFlotante: {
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
