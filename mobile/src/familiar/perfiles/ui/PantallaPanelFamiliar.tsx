import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { ReactElement } from 'react';
import type { EstadoEspacioCuidador, EstadoPanel } from './usePanelPerfiles';
import type { AsignacionEnEspacioCuidador } from '../../red/dominio/redCuidadores';
import type { EstadoCanal } from '../../../compartido/realtime/puertoRealtime';
import type { PerfilSenior } from '../datos/puertoPerfiles';
import { AvisoDesconexion } from '../../dispositivo/ui/AvisoDesconexion';
import type { AvisoDePerfil } from '../../dispositivo/ui/useAvisoDesconexion';
import { aire } from '../../diseno';
import { colores, espaciado, radio, tipografia, toque } from '../../tema';

/**
 * Pantalla P5 · panel raíz del familiar (T2). Presentacional: el estado del
 * contrato lo decide el gancho, y el navegador reacciona (RG-2). S4: la
 * tarjeta muestra EXACTAMENTE la proyección pública —ningún conteo de
 * actividades, ni progreso del día, ni SOS que el contrato no da (S4).
 * S3: la lista vacía es un éxito accionable que dice qué hacer — crear el
 * perfil del adulto mayor, el eslabón del QR de vinculación (tramo C).
 *
 * T6/S1 del `odd/tasks/rol-cuidador.md`: el panel se divide en DOS espacios
 * con encabezado propio. El Espacio Familiar («Mis familiares a cargo») es
 * el de HOY; el Espacio Cuidador («Personas a quienes cuido») llega por SU
 * endpoint y NUNCA administra (S7): su única acción es «Ver rutina». La
 * regla de visibilidad (S1): el espacio cuidador se dibuja sólo con
 * asignaciones, y el familiar con perfiles o con el cuidador vacío — una
 * cuenta recién creada siempre conserva el camino de «Crear perfil».
 *
 * P24/T1: la banda del aviso de desconexión vive SOBRE la lista y se pasa
 * como prop OPCIONAL — sin ella el panel sigue presentacional y no promete
 * lo que no cablea.
 */
export interface PropsPanelFamiliar {
  estado: EstadoPanel;
  /**
   * T6/S1: el estado del espacio cuidador. Sin prop el panel es el de HOY:
   * el navegador lo cablea cuando integra el puerto de la red de cuidadores.
   */
  estadoCuidador?: EstadoEspacioCuidador;
  /** S12: limpia la bóveda del cuidador y vuelve al login (botón de cerrar sesión). */
  alCerrarSesion(): void;
  /** RG-4: la ÚNICA salida del estado de error del espacio familiar. */
  alReintentar(): void;
  /** T6: la ÚNICA salida del error del espacio cuidador: SU reintento. */
  alReintentarCuidador?(): void;
  /** S2: relee un perfil; un 404 se muestra con el mensaje del contrato. */
  alRefrescarPerfil(id: string): void;
  /** S3: a la pantalla de alta (P6). */
  alCrearPerfil(): void;
  /**
   * P7/T3: entrada a la emisión del QR. Se ofrece para los DOS estados de
   * vínculo, con la entrada que corresponde a cada uno: un perfil `PENDING`
   * emite su primer código, y un perfil `LINKED` — S4 · revinculación —
   * vincula un teléfono nuevo, que reemplaza al actual en el canje.
   */
  alEmitirQr?(perfil: PerfilSenior): void;
  /**
   * P8: entrada a la red de cuidadores del perfil (quién tiene acceso y el
   * cuidador principal). S2/T9: la invitación de familiares secundarios ya no
   * se ofrece en ninguna pantalla.
   * Se ofrece para cualquier perfil: las rutas de la red sólo
   * exigen vínculo `ACTIVE` del cuidador, no el teléfono vinculado del senior.
   */
  alVerRed?(perfil: PerfilSenior): void;
  /** P18: abrir la rutina del día de este perfil. */
  alAbrirRutina?(perfil: PerfilSenior): void;
  /**
   * P20 · HU-021/HU-022: abrir la bitácora del día de este perfil — las notas
   * que la familia escribió y el compositor para agregar una nueva.
   */
  alVerBitacora?(perfil: PerfilSenior): void;
  /**
   * P22 · HU-026: abrir el centro de alertas SOS de este perfil — la alerta
   * abierta, su hora y su ubicación, con la acción de atenderla.
   */
  alAbrirAlertas?(perfil: PerfilSenior): void;
  /**
   * P23 · HU-027: abrir la ubicación del día de este perfil — el último
   * punto en el mapa, su hora y cuántos puntos trajo el día.
   */
  alVerUbicacion?(perfil: PerfilSenior): void;
  /**
   * P9 · HU-012: entrada a la desvinculación del DISPOSITIVO del perfil
   * (RF-9.1/9.2). Sólo se ofrece para un perfil ya `LINKED`: un perfil
   * `PENDING` no tiene teléfono reclamado que quitar y se le dibuja... nada.
   */
  alDesvincularDispositivo?(perfil: PerfilSenior): void;
  /**
   * T6/S4: entrada a la pantalla de asignaciones del perfil (la administra
   * el FAMILIAR, S7). Sólo la tarjeta del espacio FAMILIAR la ofrece; la
   * del cuidador jamás. El navegador la cablea para abrir las asignaciones.
   */
  alVerAsignaciones?(perfil: { id: string; fullName: string }): void;
  /**
   * T6/S7: la ÚNICA acción del espacio cuidador — leer la rutina que otro
   * familiar le dejó ver. Sin la prop la tarjeta no promete la acción.
   */
  alVerRutinaAsignada?(asignacion: AsignacionEnEspacioCuidador): void;
  /**
   * T8/S3: el bloque GLOBAL de red de la cuenta (no de una tarjeta): el QR
   * personal propio, el canje del QR de un familiar y la lista de cuidadores
   * vinculados. Son de la CUENTA, no de un perfil: sin las tres props el
   * bloque no existe y el panel se comporta como hoy.
   */
  alVerMiQr?(): void;
  alEscanearQrFamiliar?(): void;
  alVerRedVinculada?(): void;
  /**
   * P24 · T1: el aviso de desconexión del dispositivo (HU-028), OPCIONAL —
   * sin él el panel no dibuja nada del aviso y queda siendo la pantalla
   * presentacional de siempre. La banda sale sobre la lista y el nombre y
   * la zona del aviso salen de la MISMA lista de perfiles (S1, S3).
   */
  avisoDesconexion?: {
    avisos: AvisoDePerfil[];
    estadoCanal: EstadoCanal;
    alDescartar(seniorId: string): void;
  };
}

export function PantallaPanelFamiliar({
  estado,
  estadoCuidador,
  alCerrarSesion,
  alReintentar,
  alReintentarCuidador,
  alRefrescarPerfil,
  alCrearPerfil,
  alEmitirQr,
  alVerRed,
  alDesvincularDispositivo,
  alAbrirRutina,
  alVerAsignaciones,
  alVerRutinaAsignada,
  alVerMiQr,
  alEscanearQrFamiliar,
  alVerRedVinculada,
  alVerBitacora,
  alAbrirAlertas,
  alVerUbicacion,
  avisoDesconexion,
}: PropsPanelFamiliar): ReactElement | null {
  if (estado.tipo === 'sesionVencida' || estadoCuidador?.tipo === 'sesionVencida') {
    // S12: nada de una lista vacía que mienta; el navegador va al login.
    return null;
  }

  // S1: el espacio cuidador sólo se dibuja con al menos una asignación.
  const cuidadorConDatos =
    estadoCuidador !== undefined &&
    estadoCuidador.tipo === 'exito' &&
    estadoCuidador.asignaciones.length > 0;
  const cuidadorVacio =
    estadoCuidador !== undefined &&
    estadoCuidador.tipo === 'exito' &&
    estadoCuidador.asignaciones.length === 0;
  // S1: el espacio familiar se dibuja con perfiles, o con el espacio
  // cuidador vacío — así una cuenta recién creada conserva «Crear perfil».
  const familiarVacioVisible =
    estado.tipo === 'exito' && estado.seniors.length === 0 && (estadoCuidador === undefined || cuidadorVacio);
  const familiarVisible =
    estado.tipo !== 'exito' || estado.seniors.length > 0 || familiarVacioVisible;
  const cuidadorVisible =
    estadoCuidador !== undefined &&
    (cuidadorConDatos || estadoCuidador.tipo === 'cargando' || estadoCuidador.tipo === 'error');
  // T8/S3: el bloque global de red sólo existe con al menos una entrada cableada.
  const redGlobalVisible =
    alVerMiQr !== undefined || alEscanearQrFamiliar !== undefined || alVerRedVinculada !== undefined;

  return (
    <ScrollView contentContainerStyle={estilos.contenidoScroll}>
      <Text
        style={estilos.titulo}
        accessibilityRole="header"
        allowFontScaling
        accessibilityLabel="Panel del familiar"
        accessibilityHint="La lista de los adultos mayores que acompañás"
      >
        Panel del familiar
      </Text>
      <Pressable
        style={[estilos.boton, estilos.botonSecundario]}
        accessibilityRole="button"
        accessibilityLabel="Cerrar sesión"
        accessibilityHint="Cierra tu sesión y vuelve al login"
        onPress={alCerrarSesion}
      >
        <Text style={estilos.textoTinta} allowFontScaling>
          Cerrar sesión
        </Text>
      </Pressable>

      {redGlobalVisible ? (
        <View style={estilos.redGlobal}>
          {alVerMiQr !== undefined ? (
            <Pressable
              style={[estilos.boton, estilos.botonRedGlobal]}
              accessibilityRole="button"
              accessibilityLabel="Mi QR para vincular cuidadores"
              accessibilityHint="Muestra tu código QR personal: un cuidador lo escanea desde su cuenta para entrar en tu lista"
              onPress={alVerMiQr}
            >
              <Text style={estilos.textoTinta} allowFontScaling>
                Mi QR para vincular cuidadores
              </Text>
            </Pressable>
          ) : null}
          {alEscanearQrFamiliar !== undefined ? (
            <Pressable
              style={[estilos.boton, estilos.botonRedGlobal]}
              accessibilityRole="button"
              accessibilityLabel="Escanear el QR de un familiar"
              accessibilityHint="Abre la cámara para escanear el QR personal de tu familiar y vincularte a su red de cuidadores"
              onPress={alEscanearQrFamiliar}
            >
              <Text style={estilos.textoTinta} allowFontScaling>
                Escanear el QR de un familiar
              </Text>
            </Pressable>
          ) : null}
          {alVerRedVinculada !== undefined ? (
            <Pressable
              style={[estilos.boton, estilos.botonRedGlobal]}
              accessibilityRole="button"
              accessibilityLabel="Mis cuidadores vinculados"
              accessibilityHint="Abre tu red: los cuidadores en tu lista y los familiares que te vincularon"
              onPress={alVerRedVinculada}
            >
              <Text style={estilos.textoTinta} allowFontScaling>
                Mis cuidadores vinculados
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {familiarVisible ? (
        <View>
          <Text
            style={estilos.encabezadoEspacio}
            accessibilityRole="header"
            allowFontScaling
            accessibilityLabel="Mis familiares a cargo"
            accessibilityHint="El espacio de los adultos mayores de los que sos el familiar"
          >
            Mis familiares a cargo
          </Text>

          {/* P24 · T1: la banda del aviso vive SOBRE la lista (S3); con la
          lista cargada, porque el nombre y la zona salen de ella (S1). */}
          {estado.tipo === 'exito' && avisoDesconexion !== undefined ? (
            <AvisoDesconexion
              avisos={avisoDesconexion.avisos}
              perfiles={estado.seniors}
              estadoCanal={avisoDesconexion.estadoCanal}
              alDescartar={avisoDesconexion.alDescartar}
            />
          ) : null}

          {estado.tipo === 'cargando' ? <Cargando /> : null}

          {estado.tipo === 'error' ? <Error mensaje={estado.mensaje} alReintentar={alReintentar} /> : null}

          {estado.tipo === 'exito' && familiarVacioVisible ? (
            <Vacio alCrearPerfil={alCrearPerfil} />
          ) : null}

          {estado.tipo === 'exito' && estado.seniors.length > 0 ? (
            <View>
              {estado.seniors.map(perfil => (
                <Tarjeta
                  key={perfil.id}
                  perfil={perfil}
                  alRefrescarPerfil={alRefrescarPerfil}
                  {...(alEmitirQr === undefined ? {} : { alEmitirQr })}
                  {...(alVerRed === undefined ? {} : { alVerRed })}
                  {...(alDesvincularDispositivo === undefined ? {} : { alDesvincularDispositivo })}
                  {...(alAbrirRutina === undefined ? {} : { alAbrirRutina })}
                  {...(alVerAsignaciones === undefined ? {} : { alVerAsignaciones })}
                  {...(alVerBitacora === undefined ? {} : { alVerBitacora })}
                  {...(alAbrirAlertas === undefined ? {} : { alAbrirAlertas })}
                  {...(alVerUbicacion === undefined ? {} : { alVerUbicacion })}
                />
              ))}
              <Pressable
                style={[estilos.boton, estilos.botonSecundario]}
                accessibilityRole="button"
                accessibilityLabel="Crear perfil"
                accessibilityHint="Abre el formulario para dar de alta a otro adulto mayor"
                onPress={alCrearPerfil}
              >
                <Text style={estilos.textoTinta} allowFontScaling>
                  Crear perfil
                </Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      ) : null}

      {cuidadorVisible && estadoCuidador !== undefined ? (
        <View style={estilos.espacioCuidador}>
          <Text
            style={estilos.encabezadoEspacio}
            accessibilityRole="header"
            allowFontScaling
            accessibilityLabel="Personas a quienes cuido"
            accessibilityHint="El espacio de los adultos mayores que otro familiar te asignó"
          >
            Personas a quienes cuido
          </Text>

          {estadoCuidador.tipo === 'cargando' ? (
            <Text style={estilos.estado} allowFontScaling>
              Buscando el espacio de cuidador...
            </Text>
          ) : null}

          {estadoCuidador.tipo === 'error' && alReintentarCuidador !== undefined ? (
            <Error mensaje={estadoCuidador.mensaje} alReintentar={alReintentarCuidador} />
          ) : null}

          {estadoCuidador.tipo === 'exito'
            ? estadoCuidador.asignaciones.map(asignacion => (
                <TarjetaAsignada
                  key={asignacion.seniorId}
                  asignacion={asignacion}
                  {...(alVerRutinaAsignada === undefined ? {} : { alVerRutinaAsignada })}
                />
              ))
            : null}
        </View>
      ) : null}
    </ScrollView>
  );
}

/** S3: el vacío del panel es SU decisión de este tramo: dice qué hacer. */
function Vacio({ alCrearPerfil }: { alCrearPerfil(): void }): ReactElement {
  return (
    <View style={estilos.vacio}>
      <Text style={estilos.textoVacio} allowFontScaling>
        Todavía no acompañás a nadie.
      </Text>
      <Text style={estilos.textoVacioSecundario} allowFontScaling>
        Creá el perfil del adulto mayor para poder vincular su teléfono.
      </Text>
      <Pressable
        style={[estilos.boton, estilos.botonPrincipal]}
        accessibilityRole="button"
        accessibilityLabel="Crear perfil"
        accessibilityHint="Abre el formulario del adulto mayor que vas a acompañar"
        onPress={alCrearPerfil}
      >
        <Text style={estilos.textoBoton} allowFontScaling>
          Crear perfil
        </Text>
      </Pressable>
    </View>
  );
}

function Cargando(): ReactElement {
  return (
    <Text style={estilos.estado} allowFontScaling>
      Buscando tus adultos mayores...
    </Text>
  );
}

/** RG-4: UNA sola salida, siempre: volver a preguntar al servidor. */
function Error({ mensaje, alReintentar }: { mensaje: string; alReintentar(): void }): ReactElement {
  return (
    <View style={estilos.error}>
      <Text style={[estilos.estado, estilos.textoAviso]} accessibilityRole="alert" allowFontScaling>
        {mensaje}
      </Text>
      <Pressable
        style={[estilos.boton, estilos.botonPrincipal]}
        accessibilityRole="button"
        accessibilityLabel="Volver a intentar"
        accessibilityHint="Vuelve a pedir la lista al servidor"
        onPress={alReintentar}
      >
        <Text style={estilos.textoBoton} allowFontScaling>
          Volver a intentar
        </Text>
      </Pressable>
    </View>
  );
}

/**
 * S4: sólo los campos del contrato. La traducción del estado de vínculo es
 * SU texto del panel; el QR lo escribe el tramo C, nunca acá.
 */
function Tarjeta({
  perfil,
  alRefrescarPerfil,
  alEmitirQr,
  alVerRed,
  alDesvincularDispositivo,
  alAbrirRutina,
  alVerAsignaciones,
  alVerBitacora,
  alAbrirAlertas,
  alVerUbicacion,
}: {
  perfil: PerfilSenior;
  alRefrescarPerfil(id: string): void;
  alEmitirQr?(perfil: PerfilSenior): void;
  alVerRed?(perfil: PerfilSenior): void;
  /** P18: abrir la rutina del día de este perfil. */
  alAbrirRutina?(perfil: PerfilSenior): void;
  /** P20: abrir la bitácora del día de este perfil (HU-021/HU-022). */
  alVerBitacora?(perfil: PerfilSenior): void;
  /** P22: abrir el centro de alertas SOS de este perfil (HU-026). */
  alAbrirAlertas?(perfil: PerfilSenior): void;
  /** P23: abrir la ubicación del día de este perfil (HU-027). */
  alVerUbicacion?(perfil: PerfilSenior): void;
  alDesvincularDispositivo?(perfil: PerfilSenior): void;
  /** T6/S4: entrada a la administración de asignaciones del FAMILIAR (S7). */
  alVerAsignaciones?(perfil: { id: string; fullName: string }): void;
}): ReactElement {
  const pendiente = perfil.linkStatus !== 'LINKED';
  return (
    <View style={estilos.tarjeta}>
      <Text style={estilos.nombre} allowFontScaling>
        {perfil.fullName}
      </Text>
      <Text
        style={[estilos.vinculo, pendiente ? estilos.vinculoPendiente : estilos.vinculoVinculado]}
        allowFontScaling
      >
        {pendiente ? 'Pendiente de vincular' : 'Vinculado'}
      </Text>
      <Text style={estilos.zona} allowFontScaling>
        {`Zona horaria: ${perfil.timezone}`}
      </Text>
      <Pressable
        style={[estilos.boton, estilos.botonChico]}
        accessibilityRole="button"
        accessibilityLabel={`Actualizar ${perfil.fullName}`}
        accessibilityHint="Relee este perfil del servidor"
        onPress={() => alRefrescarPerfil(perfil.id)}
      >
        <Text style={estilos.textoChico} allowFontScaling>
          Actualizar
        </Text>
      </Pressable>
      {pendiente && alEmitirQr !== undefined ? (
        <Pressable
          style={[estilos.boton, estilos.botonChico]}
          accessibilityRole="button"
          accessibilityLabel={`Emitir el código QR de ${perfil.fullName}`}
          accessibilityHint="Muestra el código que el adulto mayor escanea para vincular su teléfono"
          onPress={() => alEmitirQr(perfil)}
        >
          <Text style={estilos.textoChico} allowFontScaling>
            Emitir código QR
          </Text>
        </Pressable>
      ) : null}
      {!pendiente && alEmitirQr !== undefined ? (
        <Pressable
          style={[estilos.boton, estilos.botonChico]}
          accessibilityRole="button"
          accessibilityLabel={`Vincular un teléfono nuevo de ${perfil.fullName}`}
          accessibilityHint="Muestra el código que el teléfono nuevo escanea: el teléfono actual deja de funcionar en cuanto el nuevo termine de vincularse"
          onPress={() => alEmitirQr(perfil)}
        >
          <Text style={estilos.textoChico} allowFontScaling>
            Vincular un teléfono nuevo
          </Text>
        </Pressable>
      ) : null}
      {alVerRed !== undefined ? (
        <Pressable
          style={[estilos.boton, estilos.botonChico]}
          accessibilityRole="button"
          accessibilityLabel={`Red de cuidadores de ${perfil.fullName}`}
          accessibilityHint="Abre la lista de familiares vinculados y el cuidador principal"
          onPress={() => alVerRed(perfil)}
        >
          <Text style={estilos.textoChico} allowFontScaling>
            Red de cuidadores
          </Text>
        </Pressable>
      ) : null}
      {alAbrirRutina !== undefined ? (
        <Pressable
          style={[estilos.boton, estilos.botonChico]}
          accessibilityRole="button"
          accessibilityLabel={`Ver la rutina de ${perfil.fullName}`}
          accessibilityHint="Abre la rutina del día de este perfil, con crear, editar y retirar"
          onPress={() => alAbrirRutina(perfil)}
        >
          <Text style={estilos.textoChico} allowFontScaling>
            Ver rutina
          </Text>
        </Pressable>
      ) : null}
      {alVerAsignaciones !== undefined ? (
        <Pressable
          style={[estilos.boton, estilos.botonChico]}
          accessibilityRole="button"
          accessibilityLabel={`Cuidadores de ${perfil.fullName}`}
          accessibilityHint="Abre la lista de cuidadores asignados a este perfil"
          onPress={() => alVerAsignaciones({ id: perfil.id, fullName: perfil.fullName })}
        >
          <Text style={estilos.textoChico} allowFontScaling>
            Cuidadores
          </Text>
        </Pressable>
      ) : null}
      {alVerBitacora !== undefined ? (
        <Pressable
          style={[estilos.boton, estilos.botonChico]}
          accessibilityRole="button"
          accessibilityLabel={`Bitácora de ${perfil.fullName}`}
          accessibilityHint="Abre las notas del día de este adulto mayor, con el espacio para escribir una nueva"
          onPress={() => alVerBitacora(perfil)}
        >
          <Text style={estilos.textoChico} allowFontScaling>
            Bitácora
          </Text>
        </Pressable>
      ) : null}
      {alAbrirAlertas !== undefined ? (
        <Pressable
          style={[estilos.boton, estilos.botonChico]}
          accessibilityRole="button"
          accessibilityLabel={`Alertas de ${perfil.fullName}`}
          accessibilityHint="Abre la alerta SOS de este adulto mayor, con la acción de atenderla"
          onPress={() => alAbrirAlertas(perfil)}
        >
          <Text style={estilos.textoChico} allowFontScaling>
            Alertas
          </Text>
        </Pressable>
      ) : null}
      {alVerUbicacion !== undefined ? (
        <Pressable
          style={[estilos.boton, estilos.botonChico]}
          accessibilityRole="button"
          accessibilityLabel={`Ubicación de ${perfil.fullName}`}
          accessibilityHint="Abre el mapa con la última ubicación del día de este adulto mayor"
          onPress={() => alVerUbicacion(perfil)}
        >
          <Text style={estilos.textoChico} allowFontScaling>
            Ubicación
          </Text>
        </Pressable>
      ) : null}
      {!pendiente && alDesvincularDispositivo !== undefined ? (
        <Pressable
          style={[estilos.boton, estilos.botonChico]}
          accessibilityRole="button"
          accessibilityLabel={`Desvincular el dispositivo de ${perfil.fullName}`}
          accessibilityHint="Abre la confirmación para quitar el teléfono de este perfil; las actividades y la bitácora se conservan"
          onPress={() => alDesvincularDispositivo(perfil)}
        >
          <Text style={estilos.textoChico} allowFontScaling>
            Desvincular el dispositivo
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/**
 * T6/S7: la tarjeta del espacio cuidador SÓLO proyecta la asignación — el
 * nombre, el chip de confianza de S6 y «Ver rutina». NUNCA administra: ni
 * «Crear perfil», ni QR, ni red de cuidadores, ni desvinculación.
 */
function TarjetaAsignada({
  asignacion,
  alVerRutinaAsignada,
}: {
  asignacion: AsignacionEnEspacioCuidador;
  alVerRutinaAsignada?(asignacion: AsignacionEnEspacioCuidador): void;
}): ReactElement {
  return (
    <View style={estilos.tarjeta}>
      <Text style={estilos.nombre} allowFontScaling>
        {asignacion.fullName}
      </Text>
      {asignacion.trusted ? (
        <Text
          style={[estilos.chip, { backgroundColor: colores.exitoFondo, color: colores.exito }]}
          allowFontScaling
        >
          Cuidador de confianza
        </Text>
      ) : null}
      {alVerRutinaAsignada !== undefined ? (
        <Pressable
          style={[estilos.boton, estilos.botonChico]}
          accessibilityRole="button"
          accessibilityLabel={`Ver rutina de ${asignacion.fullName}`}
          accessibilityHint="Abre la rutina del día de este adulto mayor, sólo para leerla"
          onPress={() => alVerRutinaAsignada(asignacion)}
        >
          <Text style={estilos.textoChico} allowFontScaling>
            Ver rutina
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const estilos = StyleSheet.create({
  pantalla: {
    backgroundColor: colores.fondo,
  },
  contenidoScroll: {
    paddingHorizontal: aire.margenLateral,
    paddingTop: aire.aireVertical,
    paddingBottom: aire.aireVertical,
  },
  titulo: {
    fontSize: tipografia.titulo,
    color: colores.tinta,
    lineHeight: tipografia.titulo * tipografia.interlineado,
    marginBottom: espaciado.xl,
    textAlign: 'center',
  },
  /** T8/S3: el bloque de la red de la CUENTA vive entre el título y los espacios. */
  redGlobal: {
    gap: espaciado.md,
    marginBottom: espaciado.xl,
  },
  botonRedGlobal: {
    borderWidth: 1,
    borderColor: colores.linea,
    backgroundColor: colores.superficie,
  },
  encabezadoEspacio: {
    fontSize: tipografia.cuerpo,
    fontWeight: '700',
    color: colores.tinta,
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
    marginBottom: espaciado.md,
  },
  espacioCuidador: {
    marginTop: espaciado.xl,
  },
  estado: {
    fontSize: tipografia.cuerpo,
    color: colores.tinta,
    textAlign: 'center',
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
  },
  vacio: {
    marginTop: espaciado.xxl,
    alignItems: 'center',
  },
  textoVacio: {
    fontSize: tipografia.cuerpo,
    color: colores.tinta,
    textAlign: 'center',
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
  },
  textoVacioSecundario: {
    fontSize: tipografia.cuerpoSecundario,
    color: colores.tintaSecundaria,
    textAlign: 'center',
    lineHeight: tipografia.cuerpoSecundario * tipografia.interlineado,
    marginTop: espaciado.sm,
    marginBottom: espaciado.lg,
  },
  error: {
    marginTop: espaciado.xxl,
    alignItems: 'center',
  },
  textoAviso: {
    color: colores.aviso,
  },
  lista: {
    gap: aire.separacionBloques,
    paddingBottom: espaciado.lg,
  },
  tarjeta: {
    backgroundColor: colores.superficie,
    borderRadius: radio.chico,
    borderWidth: 1,
    borderColor: colores.linea,
    paddingVertical: aire.rellenoTarjetaVertical,
    paddingHorizontal: aire.rellenoTarjetaHorizontal,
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
  chip: {
    alignSelf: 'flex-start',
    fontSize: 13,
    fontWeight: '700',
    borderRadius: radio.chico,
    paddingHorizontal: espaciado.sm,
    marginTop: espaciado.xs,
    marginBottom: espaciado.md,
    overflow: 'hidden',
  },
  zona: {
    fontSize: tipografia.cuerpoSecundario,
    color: colores.tintaSecundaria,
    lineHeight: tipografia.cuerpoSecundario * tipografia.interlineado,
    marginTop: espaciado.xs,
    marginBottom: espaciado.md,
  },
  boton: {
    minHeight: toque.minimo,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: radio.chico,
    paddingVertical: espaciado.md,
    paddingHorizontal: espaciado.xl,
  },
  botonPrincipal: {
    backgroundColor: colores.tinta,
    marginTop: espaciado.lg,
  },
  botonSecundario: {
    borderWidth: 1,
    borderColor: colores.linea,
    backgroundColor: colores.superficie,
  },
  botonChico: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderColor: colores.linea,
    backgroundColor: colores.superficie,
    paddingVertical: espaciado.md,
    paddingHorizontal: espaciado.xl,
  },
  textoBoton: {
    fontSize: tipografia.cuerpo,
    color: colores.fondo,
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
  },
  textoTinta: {
    fontSize: tipografia.cuerpo,
    color: colores.tinta,
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
  },
  textoChico: {
    fontSize: tipografia.cuerpoSecundario,
    color: colores.tinta,
    lineHeight: tipografia.cuerpoSecundario * tipografia.interlineado,
  },
});
