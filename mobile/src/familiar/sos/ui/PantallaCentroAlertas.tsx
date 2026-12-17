import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { ReactElement } from 'react';
import type { EstadoCanal } from '../../../compartido/realtime/puertoRealtime';
import { aire } from '../../diseno';
import { colores, espaciado, radio, tipografia, toque } from '../../tema';
import { coordenadasDeLaAlerta, instanteDeLaAlerta } from './descripcionDeAlerta';
import { MapaDelFamiliar } from '../../mapa/MapaDelFamiliar';
import type { EstadoCentro } from './useCentroAlertas';

/** S5: el interruptor del modo guardia vive en el centro de alertas. Lo
 * trae el navegador raíz desde `useGuardia` — la pantalla no decide nada
 * de la guardia, sólo la muestra y la alterna. */
export interface InterruptorDeGuardia {
  activa: boolean;
  /** S6: el permiso de notificaciones se negó; se dice en la pantalla. */
  permisoDenegado?: boolean;
  alternar(): void | Promise<void>;
}

/**
 * Pantalla del centro de alertas en el panel del familiar (P22 · HU-026).
 * Presentacional: el estado lo lleva el gancho (`useCentroAlertas`).
 *
 * Lo que se clava acá es del contrato y de las reglas globales: «sin
 * emergencia» es el estado de ÉXITO, no un error (S1, RG-4); el «Atendida»
 * es un POST sin cuerpo y la pantalla muestra EL SOBRE que llega, nunca un
 * estado inventado (S4); el `404 SENIOR_NOT_FOUND` uniforme es SU mensaje —
 * nunca «sin permiso» (S5, RG-2); la ubicación es TEXTO legible con el mapa
 * ARRIBA de ella (S6 · T3): el texto es el camino garantizado cuando el
 * mapa no puede cargar — sin clave en el build, sin datos o sin red —; la
 * hora es la del servidor resuelta en la zona del PERFIL (RG-5); el canal
 * caído se DICE y la pantalla sigue trabajando por HTTP (S3); cada control
 * declara rol, etiqueta y pista (RG-6).
 */
export interface PropsPantallaCentroAlertas {
  /** El encabezado: de qué adulto mayor es este centro de alertas. */
  nombreSenior: string;
  /** La zona del PERFIL: con ella se muestra la hora que selló el servidor (RG-5). */
  zonaDelPerfil: string;
  estado: EstadoCentro;
  /** S3: la pieza separada del canal — su caída no toca la alerta. */
  estadoCanal: EstadoCanal;
  /** S5: el interruptor del modo guardia; sin él no se dibuja (tests viejos intactos). */
  guardia?: InterruptorDeGuardia;
  /** RG-4 del error: la ÚNICA salida, y a pedido el releer de D3. */
  alRecargar(): void;
  /** S4: el «Atendida» — el gancho manda el POST sin cuerpo. */
  alAtender(): void;
  /** Regreso al panel. */
  alRegresar(): void;
}

export function PantallaCentroAlertas({
  nombreSenior,
  zonaDelPerfil,
  estado,
  estadoCanal,
  guardia,
  alRecargar,
  alAtender,
  alRegresar,
}: PropsPantallaCentroAlertas): ReactElement | null {
  if (estado.tipo === 'sesionVencida') {
    // S12: nada de un centro que mienta; el navegador va al login.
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
          accessibilityLabel={`Alertas de ${nombreSenior}`}
          accessibilityHint="El estado de la emergencia de este adulto mayor"
        >
          Alertas de {nombreSenior}
        </Text>
      </View>

      {estadoCanal === 'conectado' ? null : (
        <Text style={estilos.estadoSecundario} allowFontScaling accessibilityRole="text">
          {estadoCanal === 'sinCanal'
            ? 'Sin conexión en tiempo real. La pantalla sigue consultando al servidor.'
            : 'Conexión en tiempo real: reconectando…'}
        </Text>
      )}

      {guardia === undefined ? null : (
        <View style={estilos.filaGuardia}>
          <View style={estilos.textoGuardia}>
            <Text style={estilos.tituloGuardia} allowFontScaling>
              Modo guardia
            </Text>
            <Text style={estilos.detalleGuardia} allowFontScaling>
              {guardia.activa
                ? 'Escuchando las emergencias aunque la app esté en segundo plano.'
                : 'Apagado: escucha sólo con la app abierta.'}
            </Text>
            {guardia.permisoDenegado === true ? (
              <Text style={estilos.detalleGuardia} allowFontScaling>
                Falta el permiso de notificaciones: activalo en los ajustes del teléfono para
                encender la guardia.
              </Text>
            ) : null}
          </View>
          {/* RG-6: rol, etiqueta, pista y el estado ACTUAL — el mismo
          interruptor, con el estado leído por la voz del sistema. */}
          <Pressable
            accessibilityRole="switch"
            accessibilityLabel="Modo guardia"
            accessibilityHint="Mantiene la escucha de emergencias aunque la app esté en segundo plano"
            accessibilityState={{ checked: guardia.activa }}
            onPress={() => {
              void guardia.alternar();
            }}
            style={estilos.botonGuardia}
          >
            <Text
              style={guardia.activa ? estilos.textoGuardiaActiva : estilos.textoGuardiaApagada}
              allowFontScaling
            >
              {guardia.activa ? 'Activado' : 'Apagado'}
            </Text>
          </Pressable>
        </View>
      )}

      {estado.tipo === 'cargando' ? (
        <Text style={estilos.estado} allowFontScaling>
          Consultando las alertas…
        </Text>
      ) : null}

      {estado.tipo === 'error' ? (
        <View style={estilos.bloque}>
          <Text style={estilos.error} allowFontScaling>
            {estado.mensaje}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Reintentar"
            accessibilityHint="Vuelve a leer la alerta al servidor"
            onPress={alRecargar}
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
          {estado.aviso === 'alertaAtendida' ? (
            <Text style={estilos.aviso} allowFontScaling accessibilityRole="alert">
              Emergencia atendida
            </Text>
          ) : null}

          {/* S1: sólo la alerta ABIERTA se muestra como emergencia. La
          atendida del sobre ya no está abierta: el estado es «sin
          emergencia», que la lectura del servidor confirma. */}
          {estado.alerta !== null && estado.alerta.status === 'ACTIVE' ? (
            <View style={estilos.tarjeta}>
              <Text style={estilos.tituloTarjeta} allowFontScaling accessibilityRole="header">
                Emergencia activa
              </Text>
              <Text style={estilos.hora} allowFontScaling>
                {`Activada el ${instanteDeLaAlerta(estado.alerta.activatedAt, zonaDelPerfil)}`}
              </Text>
              {estado.alerta.location === undefined ? null : (
                <>
                  {/* S6 · T3: el mapa es la vista RICA y va ARRIBA; el
                  texto de abajo es el camino garantizado — la pantalla
                  nunca queda sin la ubicación aunque el mapa no cargue.
                  P23 · T1: el mapa es la PIEZA compartida del binario
                  familiar; esta pantalla le dice el rótulo en su voz. */}
                  <MapaDelFamiliar
                    lat={estado.alerta.location.lat}
                    lng={estado.alerta.location.lng}
                    etiquetaDelMapa="Mapa de la ubicación de la emergencia"
                    tituloDelMarcador="Emergencia"
                    descripcionDelMarcador="Última ubicación del adulto mayor"
                    sufijoDeTestId="de-la-alerta"
                  />
                  <Text style={estilos.coordenadas} allowFontScaling>
                    {`Ubicación: ${coordenadasDeLaAlerta(estado.alerta.location)}`}
                  </Text>
                </>
              )}
              {/* S4: el botón manda el POST SIN cuerpo — el gancho se
              ocupa; el sobre que vuelva decide lo que se muestra. */}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Atendida"
                accessibilityHint="Le dice al servidor que la emergencia ya está atendida"
                onPress={alAtender}
                style={estilos.botonAtendida}
              >
                <Text style={estilos.textoBotonPrimario} allowFontScaling>
                  Atendida
                </Text>
              </Pressable>
            </View>
          ) : (
            <Text style={estilos.sinEmergencia} allowFontScaling accessibilityRole="text">
              Sin emergencia
            </Text>
          )}

          {/* D3: el canal acelera, no reemplaza la lectura — el familiar
          puede pedirle al servidor la abierta cuando quiera. */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Actualizar"
            accessibilityHint="Vuelve a pedirle al servidor la alerta abierta"
            onPress={alRecargar}
            style={estilos.botonSecundario}
          >
            <Text style={estilos.textoBotonSecundario} allowFontScaling>
              Actualizar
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
    gap: espaciado.md,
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
  // S5: el interruptor del modo guardia — una fila con su texto y su control.
  filaGuardia: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: espaciado.md,
    borderColor: colores.linea,
    borderWidth: 1,
    borderRadius: radio.chico,
    backgroundColor: colores.superficie,
    paddingVertical: aire.rellenoAvisoVertical,
    paddingHorizontal: aire.rellenoAvisoHorizontal,
  },
  textoGuardia: {
    flex: 1,
    gap: espaciado.xs,
  },
  tituloGuardia: {
    fontSize: tipografia.cuerpo,
    color: colores.tinta,
    fontWeight: '600',
  },
  detalleGuardia: {
    fontSize: tipografia.cuerpoSecundario,
    lineHeight: tipografia.cuerpoSecundario * tipografia.interlineado,
    color: colores.tintaSecundaria,
  },
  botonGuardia: {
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
  textoGuardiaActiva: {
    fontSize: tipografia.cuerpoSecundario,
    color: colores.exito,
    fontWeight: '600',
  },
  textoGuardiaApagada: {
    fontSize: tipografia.cuerpoSecundario,
    color: colores.tinta,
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
  sinEmergencia: {
    fontSize: tipografia.cuerpo,
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
    color: colores.exito,
    fontWeight: '600',
  },
  tarjeta: {
    backgroundColor: colores.superficie,
    borderColor: colores.aviso,
    borderWidth: 1,
    borderRadius: radio.chico,
    paddingVertical: aire.rellenoTarjetaVertical,
    paddingHorizontal: aire.rellenoTarjetaHorizontal,
    gap: espaciado.sm,
  },
  tituloTarjeta: {
    fontSize: tipografia.cuerpo,
    color: colores.tinta,
    fontWeight: '700',
  },
  hora: {
    fontSize: tipografia.cuerpoSecundario,
    color: colores.tintaSecundaria,
  },
  coordenadas: {
    fontSize: tipografia.cuerpoSecundario,
    color: colores.tintaSecundaria,
  },
  // El botón grande del «Atendida»: 72 de alto, no el mínimo táctil.
  botonAtendida: {
    minHeight: toque.tarjeta,
    minWidth: toque.minimo,
    borderRadius: radio.chico,
    backgroundColor: colores.info,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: espaciado.lg,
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
