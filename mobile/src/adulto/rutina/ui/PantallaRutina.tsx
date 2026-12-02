import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { ReactElement } from 'react';
import type { EstadoRutina } from './useRutina';
import { TarjetaActividad } from './TarjetaActividad';
import { estadoVisible } from '../dominio/estadoActividad';
import { formatearDia, formatearHora } from '../dominio/tiempo';
import { colores, espaciado, radio, tipografia, toque } from '../../tema';

export interface PropsPantallaRutina {
  estado: EstadoRutina;
  onRecargar: () => void;
  /** Epoch en milisegundos, inyectado: el componente no lee el reloj solo. */
  ahora: number;
  cumplidas: ReadonlySet<string>;
  /** Zona del perfil (RG-5): con ella se formatea el día que mandó el servidor. */
  timezone: string;
}

function diaDe(estado: EstadoRutina): string | null {
  return estado.tipo === 'lista' || estado.tipo === 'vacio' ? estado.dia : null;
}

/**
 * P11 · rutina del día. Primera pantalla del binario (SN-12).
 * Declara sus cuatro estados de RG-4 y no dibuja un control que no funcione.
 */
export function PantallaRutina({
  estado,
  onRecargar,
  ahora,
  cumplidas,
  timezone,
}: PropsPantallaRutina): ReactElement {
  const dia = diaDe(estado);

  return (
    <View style={estilos.pantalla}>
      <View style={estilos.cabecera}>
        <Text style={estilos.titulo} accessibilityRole="header" allowFontScaling>
          Mi rutina
        </Text>
        {dia === null ? null : (
          <Text style={estilos.fecha} allowFontScaling>
            {formatearDia(dia, timezone)}
          </Text>
        )}
      </View>

      <ScrollView contentContainerStyle={estilos.contenido}>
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
              const visible = estadoVisible({
                actividad,
                ahora,
                marcadaCumplida: cumplidas.has(actividad.id),
              });
              return visible === null ? null : (
                <TarjetaActividad
                  key={actividad.id}
                  hora={formatearHora(actividad.scheduledAt, actividad.timezone)}
                  titulo={actividad.title}
                  estado={visible}
                />
              );
            })}
          </>
        ) : null}
      </ScrollView>
    </View>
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

const estilos = StyleSheet.create({
  pantalla: {
    flex: 1,
    backgroundColor: colores.fondo,
    paddingHorizontal: espaciado.xl,
  },
  cabecera: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    marginTop: espaciado.sm,
    marginBottom: espaciado.md,
  },
  titulo: {
    fontSize: tipografia.titulo,
    fontWeight: '700',
    color: colores.tinta,
  },
  fecha: {
    fontSize: tipografia.cuerpo,
    color: colores.tintaSecundaria,
  },
  contenido: {
    paddingBottom: espaciado.xxl,
  },
  cargando: {
    fontSize: tipografia.cuerpo,
    color: colores.tinta,
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
  },
  bloque: {
    gap: espaciado.md,
  },
  vacioTitulo: {
    fontSize: 26,
    fontWeight: '800',
    color: colores.tinta,
    lineHeight: 26 * tipografia.interlineado,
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
  },
  banner: {
    backgroundColor: colores.avisoFondo,
    borderWidth: 2,
    borderColor: colores.aviso,
    borderRadius: radio.chico,
    paddingVertical: espaciado.sm + 2,
    paddingHorizontal: espaciado.md + 2,
    marginBottom: espaciado.md,
  },
  bannerTexto: {
    fontSize: tipografia.etiqueta,
    color: colores.tinta,
    lineHeight: tipografia.etiqueta * tipografia.interlineado,
  },
});
