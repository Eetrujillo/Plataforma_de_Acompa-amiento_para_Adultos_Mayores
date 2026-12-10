import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { ReactElement } from 'react';
import type { EstadoBitacora } from './useBitacora';
import { horaDeLaNota } from '../../../compartido/bitacora/nota';
import { colores, espaciado, radio, tipografia, toque } from '../../tema';

/**
 * Pantalla P20 · bitácora del día en el panel del familiar (HU-021 + HU-022).
 * Presentacional: el estado lo lleva el gancho (`useBitacora`).
 *
 * Lo que se clava acá es del contrato y de las reglas globales: el día y las
 * notas llegan en el orden del SERVIDOR y no se reordenan (S4); la hora de la
 * nota es la de `createdAt` del servidor resuelta en la zona del PERFIL, que
 * el sobre de la nota no trae (RG-5); un día sin notas es un estado vacío
 * accionable, no un error, y toda pantalla declara sus cuatro estados
 * (RG-4); cada control declara rol, etiqueta y pista (RG-6); el mensaje del
 * error es el del sobre, nunca uno inventado (RG-2).
 */
export interface PropsPantallaBitacora {
  /** El encabezado: de qué adulto mayor es esta bitácora. */
  nombreSenior: string;
  /** La zona del PERFIL: con ella se muestra la hora que selló el servidor (RG-5). */
  zonaDelPerfil: string;
  estado: EstadoBitacora;
  /** RG-4: la ÚNICA salida del estado de error. */
  alReintentar(): void;
  /** Regreso al panel. */
  alRegresar(): void;
  alRetrocederDia(): void;
  alAvanzarDia(): void;
  /** El texto que el familiar escribió y confirmó con el botón. */
  alEnviarNota(contenido: string): void;
}

export function PantallaBitacora({
  nombreSenior,
  zonaDelPerfil,
  estado,
  alReintentar,
  alRegresar,
  alRetrocederDia,
  alAvanzarDia,
  alEnviarNota,
}: PropsPantallaBitacora): ReactElement | null {
  const [borrador, setBorrador] = useState('');

  if (estado.tipo === 'sesionVencida') {
    // S12: nada de una bitácora que mienta; el navegador va al login.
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
          accessibilityLabel={`Bitácora de ${nombreSenior}`}
          accessibilityHint="Las notas que la familia escribió de este día"
        >
          Bitácora de {nombreSenior}
        </Text>
      </View>

      {estado.tipo === 'cargando' ? (
        <Text style={estilos.estado} allowFontScaling>
          Leyendo la bitácora del día…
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
            accessibilityHint="Vuelve a leer la bitácora del servidor"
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
              accessibilityHint="Lee la bitácora del día anterior"
              onPress={alRetrocederDia}
              style={estilos.botonSecundario}
            >
              <Text style={estilos.textoBotonSecundario} allowFontScaling>
                Día anterior
              </Text>
            </Pressable>
            <Text style={estilos.dia} allowFontScaling accessibilityLabel="Día de la bitácora">
              {estado.dia}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Día siguiente"
              accessibilityHint="Lee la bitácora del día siguiente"
              onPress={alAvanzarDia}
              style={estilos.botonSecundario}
            >
              <Text style={estilos.textoBotonSecundario} allowFontScaling>
                Día siguiente
              </Text>
            </Pressable>
          </View>

          {estado.aviso === 'notaAgregada' ? (
            <Text style={estilos.aviso} allowFontScaling>
              Nota agregada al día
            </Text>
          ) : null}

          {estado.notas.length === 0 ? (
            <View>
              <Text style={estilos.estado} allowFontScaling>
                Todavía no hay notas de este día
              </Text>
              <Text style={estilos.estadoSecundario} allowFontScaling>
                Escribí abajo lo que pasó
              </Text>
            </View>
          ) : (
            <ScrollView style={estilos.lista}>
              {estado.notas.map(nota => (
                <View key={nota.id} style={estilos.tarjeta}>
                  <Text style={estilos.hora} allowFontScaling>
                    {horaDeLaNota(nota.createdAt, zonaDelPerfil)}
                  </Text>
                  <Text style={estilos.contenido} allowFontScaling>
                    {nota.content}
                  </Text>
                </View>
              ))}
            </ScrollView>
          )}

          <TextInput
            accessibilityLabel="Nota del día"
            accessibilityHint="Escribí lo que pasó en el día del adulto mayor"
            value={borrador}
            onChangeText={setBorrador}
            multiline
            allowFontScaling
            placeholder="Escribí lo que pasó"
            placeholderTextColor={colores.tintaSecundaria}
            style={estilos.entrada}
          />
          {estado.errorDeCampo === undefined ? null : (
            <Text style={estilos.errorDeCampo} allowFontScaling>
              {estado.errorDeCampo}
            </Text>
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Agregar nota"
            accessibilityHint="Agrega la nota al día que estás viendo"
            onPress={() => {
              alEnviarNota(borrador);
              setBorrador('');
            }}
            style={estilos.botonPrimario}
          >
            <Text style={estilos.textoBotonPrimario} allowFontScaling>
              Agregar nota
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
    paddingHorizontal: espaciado.lg,
    paddingVertical: espaciado.lg,
    gap: espaciado.md,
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
    gap: espaciado.md,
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
  aviso: {
    fontSize: tipografia.cuerpoSecundario,
    color: colores.exito,
  },
  error: {
    fontSize: tipografia.cuerpo,
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
    color: colores.aviso,
  },
  errorDeCampo: {
    fontSize: tipografia.cuerpoSecundario,
    color: colores.aviso,
  },
  lista: {
    maxHeight: 360,
  },
  tarjeta: {
    backgroundColor: colores.superficie,
    borderColor: colores.linea,
    borderWidth: 1,
    borderRadius: radio.chico,
    padding: espaciado.md,
    marginBottom: espaciado.sm,
    gap: espaciado.xs,
  },
  hora: {
    fontSize: tipografia.cuerpoSecundario,
    color: colores.tintaSecundaria,
  },
  contenido: {
    fontSize: tipografia.cuerpo,
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
    color: colores.tinta,
  },
  entrada: {
    minHeight: toque.minimo * 2,
    borderColor: colores.linea,
    borderWidth: 1,
    borderRadius: radio.chico,
    backgroundColor: colores.superficie,
    color: colores.tinta,
    fontSize: tipografia.cuerpo,
    paddingHorizontal: espaciado.md,
    paddingVertical: espaciado.sm,
    textAlignVertical: 'top',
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
