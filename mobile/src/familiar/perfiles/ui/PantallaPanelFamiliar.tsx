import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { ReactElement } from 'react';
import type { EstadoCanal } from '../../../compartido/realtime/puertoRealtime';
import type { EstadoPanel } from './usePanelPerfiles';
import type { PerfilSenior } from '../datos/puertoPerfiles';
import { AvisoDesconexion } from '../../dispositivo/ui/AvisoDesconexion';
import type { AvisoDePerfil } from '../../dispositivo/ui/useAvisoDesconexion';
import { colores, espaciado, radio, tipografia, toque } from '../../tema';

/**
 * Pantalla P5 · panel raíz del familiar (T2). Presentacional: el estado del
 * contrato lo decide el gancho, y el navegador reacciona (RG-2). S4: la
 * tarjeta muestra EXACTAMENTE la proyección pública —ningún conteo de
 * actividades, ni progreso del día, ni SOS que el contrato no da (S4).
 * S3: la lista vacía es un éxito accionable que dice qué hacer — crear el
 * perfil del adulto mayor, el eslabón del QR de vinculación (tramo C).
 */
export interface PropsPanelFamiliar {
  estado: EstadoPanel;
  /** RG-4: la ÚNICA salida del estado de error. */
  alReintentar(): void;
  /** S2: relee un perfil; un 404 se muestra con el mensaje del contrato. */
  alRefrescarPerfil(id: string): void;
  /** S3: a la pantalla de alta (P6). */
  alCrearPerfil(): void;
  /**
   * P7/T3: entrada a la emisión del QR. Sólo se ofrece para un perfil que
   * todavía puede vincularse; un perfil ya `LINKED` no puede emitir, así que no
   * se le dibuja el botón en vez de ofrecerle un control que va a fallar con
   * `409`.
   */
  alEmitirQr?(perfil: PerfilSenior): void;
  /**
   * P8: entrada a la red de cuidadores del perfil (vinculados, invitaciones,
   * principal). Se ofrece para cualquier perfil: las rutas de la red sólo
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
  alReintentar,
  alRefrescarPerfil,
  alCrearPerfil,
  alEmitirQr,
  alVerRed,
  alDesvincularDispositivo,
  alAbrirRutina,
  alVerBitacora,
  alAbrirAlertas,
  alVerUbicacion,
  avisoDesconexion,
}: PropsPanelFamiliar): ReactElement | null {
  if (estado.tipo === 'sesionVencida') {
    // S12: nada de una lista vacía que mienta; el navegador va al login.
    return null;
  }

  return (
    <View style={estilos.pantalla}>
      <Text
        style={estilos.titulo}
        accessibilityRole="header"
        allowFontScaling
        accessibilityLabel="Panel del familiar"
        accessibilityHint="La lista de los adultos mayores que acompañás"
      >
        Panel del familiar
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

      {estado.tipo === 'exito' && estado.seniors.length === 0 ? <Vacio alCrearPerfil={alCrearPerfil} /> : null}

      {estado.tipo === 'exito' && estado.seniors.length > 0 ? (
        <ScrollView contentContainerStyle={estilos.lista}>
          {estado.seniors.map(perfil => (
            <Tarjeta
              key={perfil.id}
              perfil={perfil}
              alRefrescarPerfil={alRefrescarPerfil}
              {...(alEmitirQr === undefined ? {} : { alEmitirQr })}
              {...(alVerRed === undefined ? {} : { alVerRed })}
              {...(alDesvincularDispositivo === undefined ? {} : { alDesvincularDispositivo })}
              {...(alAbrirRutina === undefined ? {} : { alAbrirRutina })}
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
        </ScrollView>
      ) : null}
    </View>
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
      {alVerRed !== undefined ? (
        <Pressable
          style={[estilos.boton, estilos.botonChico]}
          accessibilityRole="button"
          accessibilityLabel={`Red de cuidadores de ${perfil.fullName}`}
          accessibilityHint="Abre la lista de familiares vinculados, las invitaciones pendientes y el cuidador principal"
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

const estilos = StyleSheet.create({
  pantalla: {
    flex: 1,
    backgroundColor: colores.fondo,
    padding: espaciado.xxl,
  },
  titulo: {
    fontSize: tipografia.titulo,
    color: colores.tinta,
    lineHeight: tipografia.titulo * tipografia.interlineado,
    marginBottom: espaciado.xl,
    textAlign: 'center',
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
    fontSize: tipografia.cuerpo,
    color: colores.tintaSecundaria,
    textAlign: 'center',
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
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
    gap: toque.separacion,
    paddingBottom: espaciado.xl,
  },
  tarjeta: {
    backgroundColor: colores.superficie,
    borderRadius: radio.chico,
    borderWidth: 1,
    borderColor: colores.linea,
    padding: espaciado.lg,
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
    paddingVertical: espaciado.sm,
    paddingHorizontal: espaciado.lg,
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
