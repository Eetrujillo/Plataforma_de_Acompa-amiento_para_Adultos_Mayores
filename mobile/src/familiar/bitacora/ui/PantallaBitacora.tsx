
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { ReactElement } from 'react';
import type { PeriodoDeAvance } from '../../../compartido/bitacora/puertoBitacora';
import type { EstadoAvance, EstadoBitacora } from './useBitacora';
import { horaDeLaNota } from '../../../compartido/bitacora/nota';
import { aire } from '../../diseno';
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
 *
 * S8: la tarjeta de avance va ENCIMA de la fila del día y lleva las cuatro
 * cifras del servidor, en los tres alcances. El cliente no recalcula nada:
 * `pending` se muestra tal cual (nunca `total − completed − expired`), el
 * rango es el `from`/`to` del sobre y con `total === 0` se ven las cuatro
 * cifras en cero, no un estado vacío.
 */
export interface PropsPantallaBitacora {
  /** El encabezado: de qué adulto mayor es esta bitácora. */
  nombreSenior: string;
  /** La zona del PERFIL: con ella se muestra la hora que selló el servidor (RG-5). */
  zonaDelPerfil: string;
  estado: EstadoBitacora;
  /** S8: la pieza separada del avance — un error del avance no tapa las notas. */
  estadoAvance: EstadoAvance;
  /** S8: el alcance activo, el que la tarjeta marca como seleccionado. */
  alcance: PeriodoDeAvance;
  /** RG-4: la ÚNICA salida del estado de error del día. */
  alReintentar(): void;
  /** RG-4 del avance: la ÚNICA salida de su estado de error. */
  alReintentarAvance(): void;
  /** Regreso al panel. */
  alRegresar(): void;
  alRetrocederDia(): void;
  alAvanzarDia(): void;
  /** R3-001: el borrador lo gobierna el GANCHO — sólo se limpia con la nota aceptada. */
  borrador: string;
  /** Un envío en vuelo: el botón se deshabilita, nada se pierde por tocar de nuevo. */
  enviando: boolean;
  alCambiarBorrador(texto: string): void;
  alEnviarNota(): void;
  /** S8: pedir otro alcance — el rango nuevo lo calcula el SERVIDOR. */
  alCambiarAlcance(periodo: PeriodoDeAvance): void;
}

export function PantallaBitacora({
  nombreSenior,
  zonaDelPerfil,
  estado,
  estadoAvance,
  alcance,
  alReintentar,
  alReintentarAvance,
  alRegresar,
  alRetrocederDia,
  alAvanzarDia,
  borrador,
  enviando,
  alCambiarBorrador,
  alEnviarNota,
  alCambiarAlcance,
}: PropsPantallaBitacora): ReactElement | null {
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

      {estadoAvance.tipo === 'sesionVencida' ? null : (
        <TarjetaDeAvance
          estadoAvance={estadoAvance}
          alcance={alcance}
          alCambiarAlcance={alCambiarAlcance}
          alReintentarAvance={alReintentarAvance}
        />
      )}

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
            onChangeText={alCambiarBorrador}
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
            accessibilityState={{ disabled: enviando }}
            disabled={enviando}
            onPress={alEnviarNota}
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
    paddingVertical: aire.rellenoTarjetaVertical,
    paddingHorizontal: aire.rellenoTarjetaHorizontal,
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
  tarjetaAvance: {
    backgroundColor: colores.superficie,
    borderColor: colores.linea,
    borderWidth: 1,
    borderRadius: radio.chico,
    padding: espaciado.md,
    gap: espaciado.sm,
  },
  tituloAvance: {
    fontSize: tipografia.cuerpo,
    color: colores.tinta,
    fontWeight: '700',
  },
  filaAlcances: {
    flexDirection: 'row',
    gap: toque.separacion,
  },
  botonAlcanceActivo: {
    minHeight: toque.minimo,
    minWidth: toque.minimo,
    borderRadius: radio.chico,
    backgroundColor: colores.info,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: espaciado.md,
  },
  botonAlcanceInactivo: {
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
  textoAlcanceActivo: {
    fontSize: tipografia.cuerpoSecundario,
    color: colores.superficie,
    fontWeight: '600',
  },
  textoAlcanceInactivo: {
    fontSize: tipografia.cuerpoSecundario,
    color: colores.tinta,
  },
  rangoAvance: {
    fontSize: tipografia.cuerpoSecundario,
    color: colores.tintaSecundaria,
  },
  cifrasAvance: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: espaciado.md,
  },
  cifra: {
    fontSize: tipografia.cuerpo,
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
    color: colores.tinta,
  },
});

/**
 * Los tres alcances del enumerado CERRADO del contrato (S8): la lista es
 * fija, y cada uno lleva su etiqueta visible y su pista para TalkBack.
 */
const ALCANCES: Array<{
  periodo: PeriodoDeAvance;
  nombre: string;
  pista: string;
}> = [
  { periodo: 'day', nombre: 'Día', pista: 'Pide al servidor el avance del día' },
  { periodo: 'week', nombre: 'Semana', pista: 'Pide al servidor el avance de la semana' },
  { periodo: 'month', nombre: 'Mes', pista: 'Pide al servidor el avance del mes' },
];

interface PropsTarjetaDeAvance {
  estadoAvance: EstadoAvance;
  alcance: PeriodoDeAvance;
  alCambiarAlcance(periodo: PeriodoDeAvance): void;
  alReintentarAvance(): void;
}

/**
 * La tarjeta de avance (S8): el rango y las cuatro cifras son DEL SOBRE —
 * `pending` se pinta tal cual, sin restar, porque el invariante
 * `completed + expired + pending === total` es del servidor y el cliente
 * que lo re-deriva miente si un día el sobre viene distinto. Con `total ===
 * 0` se ven las cuatro cifras en cero: no es un estado vacío (RG-4).
 */
function TarjetaDeAvance({
  estadoAvance,
  alcance,
  alCambiarAlcance,
  alReintentarAvance,
}: PropsTarjetaDeAvance): ReactElement {
  return (
    <View style={estilos.tarjetaAvance}>
      <Text style={estilos.tituloAvance} allowFontScaling accessibilityRole="header">
        Avance
      </Text>
      <View style={estilos.filaAlcances}>
        {ALCANCES.map(alcanceDelBoton => (
          <Pressable
            key={alcanceDelBoton.periodo}
            accessibilityRole="button"
            accessibilityLabel={alcanceDelBoton.nombre}
            accessibilityHint={alcanceDelBoton.pista}
            accessibilityState={{ selected: alcance === alcanceDelBoton.periodo }}
            onPress={() => alCambiarAlcance(alcanceDelBoton.periodo)}
            style={
              alcance === alcanceDelBoton.periodo
                ? estilos.botonAlcanceActivo
                : estilos.botonAlcanceInactivo
            }
          >
            <Text
              allowFontScaling
              style={
                alcance === alcanceDelBoton.periodo
                  ? estilos.textoAlcanceActivo
                  : estilos.textoAlcanceInactivo
              }
            >
              {alcanceDelBoton.nombre}
            </Text>
          </Pressable>
        ))}
      </View>

      {estadoAvance.tipo === 'cargando' ? (
        <Text style={estilos.estado} allowFontScaling>
          Leyendo el avance…
        </Text>
      ) : null}

      {estadoAvance.tipo === 'error' ? (
        <View style={estilos.bloque}>
          <Text style={estilos.error} allowFontScaling>
            {estadoAvance.mensaje}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Reintentar avance"
            accessibilityHint="Vuelve a pedir el avance al servidor"
            onPress={alReintentarAvance}
            style={estilos.botonPrimario}
          >
            <Text style={estilos.textoBotonPrimario} allowFontScaling>
              Reintentar avance
            </Text>
          </Pressable>
        </View>
      ) : null}

      {estadoAvance.tipo === 'exito' ? (
        <View style={estilos.bloque}>
          <Text style={estilos.rangoAvance} allowFontScaling accessibilityLabel="Rango del avance">
            {`${estadoAvance.sobre.from} a ${estadoAvance.sobre.to}`}
          </Text>
          <View style={estilos.cifrasAvance}>
            <Text style={estilos.cifra} allowFontScaling>
              Total: {estadoAvance.sobre.summary.total}
            </Text>
            <Text style={estilos.cifra} allowFontScaling>
              Completadas: {estadoAvance.sobre.summary.completed}
            </Text>
            <Text style={estilos.cifra} allowFontScaling>
              Vencidas: {estadoAvance.sobre.summary.expired}
            </Text>
            {/* La cifra NO se re-deriva: se muestra la que mandó el servidor. */}
            <Text style={estilos.cifra} allowFontScaling>
              Pendientes: {estadoAvance.sobre.summary.pending}
            </Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}
