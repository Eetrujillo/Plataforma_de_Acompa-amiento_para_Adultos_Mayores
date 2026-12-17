import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { ReactElement } from 'react';
// RG-5: la hora que se MUESTRA se resuelve con `Intl` en la zona del
// PERFIL — la misma regla de la bitácora, con el instante que el teléfono
// del adulto mayor capturó (`capturedAt`), no la llegada del servidor.
import { horaDeLaNota } from '../../../compartido/bitacora/nota';
import { MapaDelFamiliar } from '../../mapa/MapaDelFamiliar';
import { aire } from '../../diseno';
import { colores, espaciado, radio, tipografia, toque } from '../../tema';
import type { EstadoUbicacion } from './useUbicacion';

/**
 * Pantalla P23 · ubicación del día en el panel del familiar (HU-027).
 * Presentacional: el estado lo lleva el gancho (`useUbicacion`).
 *
 * Lo que se clava acá es del contrato y de las reglas globales: el mapa
 * muestra el ÚLTIMO punto del día — el último del arreglo, porque el orden
 * ascendente por `capturedAt` lo decidió el SERVIDOR y la pantalla no
 * reordena ni recalcula (S1, RG-2); un día sin puntos es un estado vacío
 * accionable y SIN mapa, no un error (S2); el día y su navegación vienen del
 * sobre (S3); los cuatro estados declarados (RG-4); la hora del punto se
 * resuelve en la zona del PERFIL (RG-5); cada control declara rol, etiqueta
 * y pista (RG-6); el mensaje del error es el del sobre, nunca uno inventado
 * (RG-2) — el `404` uniforme es «no encontrado», nunca «sin permiso».
 */
export interface PropsPantallaUbicacion {
  /** El encabezado: de qué adulto mayor es esta ubicación. */
  nombreSenior: string;
  /** La zona del PERFIL: con ella se muestra la hora que capturó el teléfono (RG-5). */
  zonaDelPerfil: string;
  estado: EstadoUbicacion;
  /** RG-4: la ÚNICA salida del estado de error. */
  alReintentar(): void;
  /** Regreso al panel, sin perder la lista (S6). */
  alRegresar(): void;
  /** S3: los dos controles del día, anclados al día que devolvió el servidor. */
  alRetrocederDia(): void;
  alAvanzarDia(): void;
}

export function PantallaUbicacion({
  nombreSenior,
  zonaDelPerfil,
  estado,
  alReintentar,
  alRegresar,
  alRetrocederDia,
  alAvanzarDia,
}: PropsPantallaUbicacion): ReactElement | null {
  if (estado.tipo === 'sesionVencida') {
    // S12: nada de una ubicación que mienta; el navegador va al login.
    return null;
  }

  return (
    <View style={estilos.pantalla}>
      <View style={estilos.encabezado}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Volver"
          accessibilityHint="Vuelve al panel del familiar"
          onPress={alRegresar}
          style={estilos.botonSecundario}
        >
          <Text style={estilos.textoBotonSecundario} allowFontScaling>
            Volver
          </Text>
        </Pressable>
        <Text
          style={estilos.titulo}
          accessibilityRole="header"
          allowFontScaling
          accessibilityLabel={`Ubicación de ${nombreSenior}`}
          accessibilityHint="Dónde estuvo el adulto mayor este día"
        >
          Ubicación de {nombreSenior}
        </Text>
      </View>

      {estado.tipo === 'cargando' ? (
        <Text style={estilos.estado} allowFontScaling>
          Leyendo la ubicación del día…
        </Text>
      ) : null}

      {estado.tipo === 'error' ? (
        <View style={estilos.bloque}>
          <Text style={estilos.error} allowFontScaling>
            {estado.mensaje}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Volver a intentar"
            accessibilityHint="Vuelve a leer la ubicación al servidor"
            onPress={alReintentar}
            style={estilos.botonPrimario}
          >
            <Text style={estilos.textoBotonPrimario} allowFontScaling>
              Reintentar
            </Text>
          </Pressable>
        </View>
      ) : null}

      {estado.tipo === 'exito' ? (
        <View style={estilos.bloque}>
          <View style={estilos.filaDia}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Día anterior"
              accessibilityHint="Lee la ubicación del día anterior"
              onPress={alRetrocederDia}
              style={estilos.botonSecundario}
            >
              <Text style={estilos.textoBotonSecundario} allowFontScaling>
                Día anterior
              </Text>
            </Pressable>
            <Text style={estilos.dia} allowFontScaling accessibilityLabel="Día de la ubicación">
              {estado.dia}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Día siguiente"
              accessibilityHint="Lee la ubicación del día siguiente"
              onPress={alAvanzarDia}
              style={estilos.botonSecundario}
            >
              <Text style={estilos.textoBotonSecundario} allowFontScaling>
                Día siguiente
              </Text>
            </Pressable>
          </View>

          {estado.puntos.length === 0 ? (
            // S2: `{ points: [] }` es un estado NORMAL — dice qué hacer y no
            // dibuja un mapa vacío que sugiera un lugar que nadie midió.
            <View>
              <Text style={estilos.estado} allowFontScaling>
                Todavía no hay ubicaciones de este día
              </Text>
              <Text style={estilos.estadoSecundario} allowFontScaling>
                Mirá otro día con los botones de arriba
              </Text>
            </View>
          ) : (
            <UbicacionDelDia puntos={estado.puntos} zonaDelPerfil={zonaDelPerfil} />
          )}
        </View>
      ) : null}
    </View>
  );
}

/**
 * S1: el ÚLTIMO punto del día es el último del ARREGLO — el servidor mandó
 * los puntos ascendentes por `capturedAt` y el cliente no reordena ni
 * busca un máximo: reordenar o recalcular sería contar una historia
 * distinta de la que el servidor guardó (RG-2).
 */
function UbicacionDelDia({
  puntos,
  zonaDelPerfil,
}: {
  puntos: Array<{ lat: number; lng: number; capturedAt: string }>;
  zonaDelPerfil: string;
}): ReactElement | null {
  const ultimo = puntos[puntos.length - 1];
  if (ultimo === undefined) {
    // Alcanzado sólo con un arreglo vacío, que la pantalla ya no le manda.
    return null;
  }
  return (
    <View style={estilos.bloque}>
      <Text style={estilos.hora} allowFontScaling>
        {`Última ubicación a las ${horaDeLaNota(ultimo.capturedAt, zonaDelPerfil)}`}
      </Text>
      <Text style={estilos.estadoSecundario} allowFontScaling>
        {`Puntos del día: ${puntos.length}`}
      </Text>
      {/* El mapa es la PIEZA compartida del binario familiar (P23 · T1):
      esta pantalla le dice el rótulo y sus testIDs en su voz. */}
      <MapaDelFamiliar
        lat={ultimo.lat}
        lng={ultimo.lng}
        etiquetaDelMapa="Mapa de la ubicación del adulto mayor"
        tituloDelMarcador="Última ubicación"
        descripcionDelMarcador="El punto más reciente de este día"
        sufijoDeTestId="de-la-ubicacion"
      />
    </View>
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
    gap: espaciado.sm,
  },
  titulo: {
    fontSize: tipografia.titulo,
    lineHeight: tipografia.titulo * tipografia.interlineado,
    color: colores.tinta,
    fontWeight: '700',
  },
  bloque: {
    gap: aire.separacionBloques,
  },
  filaDia: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: toque.separacion,
  },
  dia: {
    fontSize: tipografia.cuerpo,
    color: colores.tinta,
    fontWeight: '600',
  },
  estado: {
    fontSize: tipografia.cuerpo,
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
    color: colores.tinta,
  },
  estadoSecundario: {
    fontSize: tipografia.cuerpoSecundario,
    lineHeight: tipografia.cuerpoSecundario * tipografia.interlineado,
    color: colores.tintaSecundaria,
  },
  hora: {
    fontSize: tipografia.cuerpo,
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
    color: colores.tinta,
  },
  error: {
    fontSize: tipografia.cuerpo,
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
    color: colores.aviso,
  },
  botonPrimario: {
    minHeight: toque.minimo,
    minWidth: toque.minimo,
    borderRadius: radio.chico,
    backgroundColor: colores.info,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: espaciado.lg,
  },
  textoBotonPrimario: {
    fontSize: tipografia.cuerpo,
    color: colores.superficie,
    fontWeight: '600',
  },
  botonSecundario: {
    minHeight: toque.minimo,
    minWidth: toque.minimo,
    borderRadius: radio.chico,
    borderColor: colores.linea,
    borderWidth: 1,
    backgroundColor: colores.superficie,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: espaciado.md,
  },
  textoBotonSecundario: {
    fontSize: tipografia.cuerpoSecundario,
    color: colores.tinta,
  },
});
