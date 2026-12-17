import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { ReactElement } from 'react';
import type { EstadoPermisos } from '../recordatorios/puertoNotificador';
import { TarjetaActividad } from './TarjetaActividad';
import type { Actividad } from '../dominio/Actividad';
import type { EstadoVisible } from '../dominio/estadoActividad';
import { estadoVisible } from '../dominio/estadoActividad';
import type { EstadoRutina } from './useRutina';
import { formatearDia, formatearHora } from '../dominio/tiempo';
import { colores, espaciado, radio, tipografia, toque } from '../../tema';

export interface PropsPantallaRutina {
  estado: EstadoRutina;
  onRecargar: () => void;
  /** Epoch en milisegundos, inyectado: el componente no lee el reloj solo. */
  ahora: number;
  /**
   * HU-019 / S7: las marcas optimistas EN MEMORIA del toque — `true` al
   * confirmar, `false` al deshacer — hasta que el servidor contesta. Nunca
   * salen del almacén.
   */
  sobreescrituras?: ReadonlyMap<string, boolean>;
  /** S2/S8: id → expiración de la ventana de Deshacer, en epoch ms. */
  ventanas?: ReadonlyMap<string, number>;
  /** S1/S4: confirmar es tocar la tarjeta; el id identifica la ocurrencia. */
  onConfirmar?: (actividadId: string) => void;
  /** S2: deshacer dentro de la ventana. */
  onDeshacer?: (actividadId: string) => void;
  /** S1/S6: la frase del último rechazo, del sobre del servidor. */
  aviso?: string | null;
  /** Zona del perfil (RG-5): con ella se formatea el día que mandó el servidor. */
  timezone: string;
  /**
   * S5: estado del permiso de alarmas exactas VERIFICADO contra el sistema,
   * no supuesto. `null` —dato no leído aún— no dibuja banda: la pantalla no
   * declara de un estado que todavía no se verificó.
   */
  alarmas?: EstadoPermisos | null;
  /** Acción visible y explícita: el permiso no se pide por su cuenta (S5). */
  onActivarAlarmas?: () => void;
  /**
   * P14 (HU-024): el botón SOS ya montado por quien compone. Si existe, la
   * banda deja de ser el hueco decorativo-oculto y se vuelve el control
   * anunciado que siempre se ve (S1, S10).
   */
  botonSos?: ReactElement;
  /**
   * P15 S3: la entrada a la tarjeta médica, a un toque desde la rutina. La
   * acción la compone el navegador; sin ficha por navegar, el control no se
   * dibuja: nunca hay botón muerto en el árbol (P13 R2).
   */
  onAbrirFicha?: () => void;
}

function diaDe(estado: EstadoRutina): string | null {
  return estado.tipo === 'lista' || estado.tipo === 'vacio' ? estado.dia : null;
}

/**
 * S3: la hora mostrada para «Completada» es la que selló el servidor
 * (`completedAt`), leída en la zona de la ocurrencia (RG-5). Sin marca del
 * servidor —el PUT en vuelo— la tarjeta no inventa una.
 */
function formatearHoraCompleta(actividad: Actividad, visible: EstadoVisible): string | undefined {
  if (visible !== 'CUMPLIDA' || actividad.completedAt === undefined) {
    return undefined;
  }
  return formatearHora(actividad.completedAt, actividad.timezone);
}

/**
 * S5: la banda REPORTA el estado verificado del permiso, no lo presupone. El
 * permiso se pide sólo con la acción visible que vive en la propia banda.
 */
function motivoDeBanda(alarmas: EstadoPermisos | null): 'notificaciones' | 'alarmasExactas' | null {
  if (alarmas === null) {
    return null;
  }
  if (alarmas.notificaciones === 'noConcedido') {
    return 'notificaciones';
  }
  if (alarmas.alarmasExactas === 'noConcedido') {
    return 'alarmasExactas';
  }
  return null;
}

const COPIA_DE_BANDA = {
  notificaciones: 'Activa las notificaciones para avisos.',
  alarmasExactas: 'Activa las alarmas exactas para avisos.',
} as const;

/**
 * P11 · rutina del día. Primera pantalla del binario (SN-12).
 * Declara sus cuatro estados de RG-4 y no dibuja un control que no funcione.
 */
export function PantallaRutina({
  estado,
  onRecargar,
  ahora,
  sobreescrituras = new Map(),
  ventanas = new Map(),
  onConfirmar,
  onDeshacer,
  aviso,
  timezone,
  alarmas = null,
  onActivarAlarmas,
  botonSos,
  onAbrirFicha,
}: PropsPantallaRutina): ReactElement {
  const dia = diaDe(estado);
  const motivo = motivoDeBanda(alarmas);

  return (
    <View style={estilos.pantalla}>
      <View style={estilos.cabecera}>
        {/* El refresco manual sólo existe cuando hay rutina que pedir:
         * en carga, vacío y error no se dibuja control sin propósito. */}
        {estado.tipo === 'lista' ? (
          <Pressable
            style={estilos.cerrar}
            accessibilityRole="button"
            accessibilityLabel="Actualizar rutina"
            accessibilityHint="Vuelve a pedir tus actividades al servidor"
            onPress={onRecargar}
          >
            <Text style={estilos.letraCerrar} allowFontScaling>
              ↻
            </Text>
          </Pressable>
        ) : null}
        <Text style={estilos.titulo} accessibilityRole="header" allowFontScaling>
          Mi rutina
        </Text>
        {dia === null ? null : (
          <Text style={estilos.fecha} allowFontScaling>
            {formatearDia(dia, timezone)}
          </Text>
        )}
      </View>

      {onAbrirFicha !== undefined ? <EntradaFicha onAbrir={onAbrirFicha} /> : null}

      <ScrollView contentContainerStyle={estilos.contenido}>
        {motivo !== null && onActivarAlarmas !== undefined ? (
          <BandaPermisos onActivar={onActivarAlarmas} motivo={motivo} />
        ) : null}

        {aviso !== null && aviso !== undefined ? (
          <View style={estilos.banner} role="status">
            <Text style={estilos.bannerTexto} allowFontScaling>
              {aviso}
            </Text>
          </View>
        ) : null}

        {estado.tipo === 'cargando' ? <EstadoCargando /> : null}

        {estado.tipo === 'error' ? <EstadoError onRecargar={onRecargar} /> : null}

        {estado.tipo === 'vacio' ? (
          <>
            {estado.desactualizada ? <BannerSinConexion /> : null}
            <EstadoVacio />
          </>
        ) : null}

        {estado.tipo === 'lista' ? (
          <>
            {estado.desactualizada ? <BannerSinConexion /> : null}
            {estado.actividades.map(actividad => {
              // S7: el toque en memoria manda mientras el servidor no contesta;
              // sin toque, la verdad es el `completedAt` del servidor.
              const sobreescrita = sobreescrituras.get(actividad.id);
              const cumplida =
                sobreescrita ?? actividad.completedAt !== undefined;
              const visible = estadoVisible({
                actividad,
                ahora,
                marcadaCumplida: cumplida,
              });
              if (visible === null) {
                return null;
              }
              const hasta = ventanas.get(actividad.id);
              const ventanaAbierta = hasta !== undefined && hasta > ahora;
              return (
                <TarjetaActividad
                  key={actividad.id}
                  idPrueba={`actividad-${actividad.id}`}
                  hora={formatearHora(actividad.scheduledAt, actividad.timezone)}
                  titulo={actividad.title}
                  estado={visible}
                  horaCompletada={formatearHoraCompleta(actividad, visible)}
                  onConfirmar={
                    onConfirmar === undefined
                      ? undefined
                      : () => onConfirmar(actividad.id)
                  }
                  onDeshacer={
                    visible === 'CUMPLIDA' && ventanaAbierta && onDeshacer !== undefined
                      ? () => onDeshacer(actividad.id)
                      : undefined
                  }
                />
              );
            })}
          </>
        ) : null}
      </ScrollView>

      {/* S11 (HU-018) + S1/S10 (HU-024): la banda reservada. Sin botón queda
       * el hueco decorativo-oculto de la reserva; cuando lo sostiene, es el
       * control real del binario: es lo único que se ve sin scroll, sin menú y
       * sin depender de navegación, y por eso el foco y el anuncio entran. */}
      {botonSos === undefined ? (
        <View
          style={estilos.bandaSos}
          testID="banda-sos"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        />
      ) : (
        <View style={estilos.bandaSos} testID="banda-sos">
          {botonSos}
        </View>
      )}
    </View>
  );
}

/**
 * P15 S3 / T4: la entrada a la ficha, a UN toque desde la rutina, en el flujo
 * del contenido — nunca en lugar de la banda del SOS (S1 de P14 rige).
 */
function EntradaFicha({ onAbrir }: { onAbrir: () => void }): ReactElement {
  return (
    <Pressable
      onPress={onAbrir}
      accessibilityRole="button"
      accessibilityLabel="Mi tarjeta médica"
      accessibilityHint="Muestra tu ficha para una emergencia"
      style={estilos.entradaFicha}
      testID="entrada-ficha"
    >
      <Text style={estilos.entradaFichaTexto} allowFontScaling>
        Mi tarjeta médica
      </Text>
    </Pressable>
  );
}

function EstadoCargando(): ReactElement {
  return (
    <Text style={estilos.cargando} accessibilityLiveRegion="polite" allowFontScaling>
      Cargando tus actividades…
    </Text>
  );
}

function EstadoVacio(): ReactElement {
  return (
    <View style={estilos.bloque}>
      <Text style={estilos.vacioTitulo} allowFontScaling>
        Hoy no tienes actividades
      </Text>
      <Text style={estilos.secundario} allowFontScaling>
        Descansa hoy: no hay tareas pendientes.
      </Text>
    </View>
  );
}

/** RG-4: un error, una sola salida. Nada de reintentar solo ni de dos caminos. */
function EstadoError({ onRecargar }: { onRecargar: () => void }): ReactElement {
  return (
    <View style={estilos.bloque}>
      <Text style={estilos.errorTitulo} allowFontScaling>
        No pudimos abrir tu rutina.
      </Text>
      <Pressable
        onPress={onRecargar}
        accessibilityRole="button"
        accessibilityLabel="Probar de vuelta"
        accessibilityHint="Vuelve a buscar tus actividades de hoy"
        style={estilos.boton}
      >
        <Text style={estilos.botonTexto} allowFontScaling>
          Probar de vuelta
        </Text>
      </Pressable>
    </View>
  );
}

/** SN-13: se avisa que lo que se ve es la copia guardada, no la de la red. */
function BannerSinConexion(): ReactElement {
  return (
    <View style={estilos.banner} role="status">
      <Text style={estilos.bannerTexto} allowFontScaling>
        Sin conexión. Mostrando tu rutina.
      </Text>
    </View>
  );
}

/**
 * S5 / RF-11.4: banda del permiso de alarmas exactas y notificaciones. Dice el
 * qué (≤ 8 palabras, RG-1) y ofrece UNA salida visible; el permiso no se pide
 * nunca en el arranque, sólo en el toque del botón.
 */
function BandaPermisos({
  onActivar,
  motivo,
}: {
  onActivar: () => void;
  motivo: 'notificaciones' | 'alarmasExactas';
}): ReactElement {
  return (
    <View style={estilos.banner} role="status">
      <Text style={estilos.bannerTexto} allowFontScaling>
        {COPIA_DE_BANDA[motivo]}
      </Text>
      <Pressable
        onPress={onActivar}
        accessibilityRole="button"
        accessibilityLabel="Activar avisos"
        accessibilityHint="Abre el permiso de avisos puntuales"
        style={estilos.botonSecundario}
      >
        <Text style={estilos.botonSecundarioTexto} allowFontScaling>
          Activar avisos
        </Text>
      </Pressable>
    </View>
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
    alignItems: 'baseline',
    // S1: aire superior bajo la barra de estado (16) y separación entre bloques (16).
    marginTop: espaciado.lg,
    marginBottom: espaciado.lg,
  },
  titulo: {
    fontSize: tipografia.titulo,
    fontWeight: '700',
    color: colores.tinta,
    lineHeight: tipografia.titulo * tipografia.interlineado,
  },
  fecha: {
    fontSize: tipografia.cuerpo,
    color: colores.tintaSecundaria,
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
  },
  contenido: {
    paddingBottom: espaciado.xxl,
  },
  entradaFicha: {
    minHeight: toque.botonAuxiliar,
    borderRadius: radio.medio,
    backgroundColor: colores.superficie,
    borderWidth: 2,
    borderColor: colores.linea,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: espaciado.lg,
  },
  entradaFichaTexto: {
    fontSize: tipografia.cuerpoGrande,
    fontWeight: '700',
    color: colores.tinta,
    lineHeight: tipografia.cuerpoGrande * tipografia.interlineado,
  },
  cargando: {
    fontSize: tipografia.cuerpo,
    color: colores.tinta,
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
  },
  bloque: {
    gap: espaciado.lg,
  },
  vacioTitulo: {
    fontSize: tipografia.titulo,
    fontWeight: '700',
    color: colores.tinta,
    lineHeight: tipografia.titulo * tipografia.interlineado,
  },
  errorTitulo: {
    fontSize: tipografia.cuerpo,
    fontWeight: '700',
    color: colores.tinta,
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
  },
  secundario: {
    fontSize: tipografia.cuerpo,
    color: colores.tintaSecundaria,
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
  },
  boton: {
    minHeight: toque.boton,
    borderRadius: radio.medio,
    backgroundColor: colores.exito,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: espaciado.lg,
  },
  botonTexto: {
    fontSize: tipografia.cuerpoGrande,
    fontWeight: '700',
    color: colores.superficie,
    lineHeight: tipografia.cuerpoGrande * tipografia.interlineado,
  },
  /** S1: el aviso no lleva el primario de la pantalla — el primario es la única salida. */
  botonSecundario: {
    minHeight: toque.boton,
    borderRadius: radio.medio,
    backgroundColor: colores.superficie,
    borderWidth: 2,
    borderColor: colores.tinta,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: espaciado.lg,
  },
  botonSecundarioTexto: {
    fontSize: tipografia.cuerpoGrande,
    fontWeight: '700',
    color: colores.tinta,
    lineHeight: tipografia.cuerpoGrande * tipografia.interlineado,
  },
  bandaSos: {
    // Alto del control más grande del binario (SN-2): si mañana el botón del SOS
    // mide eso, entra sin tocar la lista.
    minHeight: toque.boton,
    marginTop: espaciado.sm,
    // S1: aire inferior antes de la barra de pestañas (16).
    marginBottom: espaciado.lg,
  },
  banner: {
    backgroundColor: colores.avisoFondo,
    borderWidth: 2,
    borderColor: colores.aviso,
    borderRadius: radio.chico,
    // S1: relleno de aviso 14 vertical × 18 horizontal.
    paddingVertical: espaciado.md + 2,
    paddingHorizontal: espaciado.lg + 2,
    marginBottom: espaciado.md,
  },
  bannerTexto: {
    fontSize: tipografia.etiqueta,
    color: colores.tinta,
    lineHeight: tipografia.etiqueta * tipografia.interlineado,
  },
  cerrar: {
    minHeight: toque.minimo,
    minWidth: toque.minimo,
    borderRadius: radio.chico,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colores.linea,
    backgroundColor: colores.superficie,
    alignItems: 'center',
    justifyContent: 'center',
  },
  letraCerrar: {
    fontSize: tipografia.titulo,
    color: colores.tinta,
    lineHeight: tipografia.titulo * tipografia.interlineado,
  },
});
