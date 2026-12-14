import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  KeyboardAvoidingView,
  DatePickerAndroid,
  TimePickerAndroid,
  Platform,
} from 'react-native';
import type { ReactElement } from 'react';
import { useState } from 'react';
import type {
  EstadoFormulario,
  FormularioActividad,
  OpcionesDeRepeticion,
} from './useFormularioActividad';
import { colores, espaciado, radio, tipografia, toque } from '../../tema';

/**
 * Pantalla P17a/P17b · crear y editar una actividad (HU-013/HU-014/HU-015).
 * Presentacional: el estado y las reglas del contrato los lleva el gancho
 * (`useFormularioActividad`) y acá no se valida ni se reescribe nada
 * (RG-2): un 400/409 del contrato sube con SU mensaje junto a SU campo, y
 * el 201 con SCHEDULED_IN_PAST muestra SU aviso tal cual, que NO se
 * esconde (S2). La fecha y la hora viajan en hora de PARED sin zona
 * (RG-5): la zona del adulto mayor la resuelve el servidor. La opción
 * «sin cambiar» del modo editar deja la repetición fuera del PATCH (S4).
 */
export interface PropsPantallaFormularioActividad {
  /** El encabezado y el botón cambian con el modo; la regla es UNA. */
  modo: 'crear' | 'editar';
  /** Para la bajada: de qué adulto mayor es esta actividad. */
  nombreSenior: string;
  /** El snapshot de zona del perfil (RG-5): dónde se resuelve la pared. */
  zonaSenior: string;
  estado: EstadoFormulario;
  formulario: FormularioActividad;
  alCambiarTitulo(valor: string): void;
  alCambiarFecha(valor: string): void;
  alCambiarHora(valor: string): void;
  alElegirRepeticion(opcion: OpcionesDeRepeticion): void;
  alTocarDia(dia: number): void;
  alCambiarFechaFin(valor: string): void;
  alCambiarTope(valor: string): void;
  /** El gancho valida y manda (o manda SU error); acá nunca se decide. */
  alEnviar(): void;
  /** El botón X del arteboard: regreso al listado del día. */
  alRegresar(): void;
}

const ETIQUETA_DE_REPETICION: Record<OpcionesDeRepeticion, string> = {
  'sin-cambio': 'Mantener como está',
  once: 'Una sola vez',
  daily: 'Todos los días',
  weekly: 'Días sueltos',
};

const DESCRIPCION_DE_REPETICION: Record<OpcionesDeRepeticion, string> = {
  'sin-cambio': 'La repetición de la serie queda tal cual.',
  once: 'Solo ese día y hora, sin fin ni tope.',
  daily: 'Se repite cada día hasta su fin o su tope.',
  weekly: 'Los días de la semana que elijas, hasta su fin o su tope.',
};

const DIAS_DE_SEMANA = [
  { numero: 1, letra: 'L', nombre: 'lunes' },
  { numero: 2, letra: 'M', nombre: 'martes' },
  { numero: 3, letra: 'X', nombre: 'miércoles' },
  { numero: 4, letra: 'J', nombre: 'jueves' },
  { numero: 5, letra: 'V', nombre: 'viernes' },
  { numero: 6, letra: 'S', nombre: 'sábado' },
  { numero: 7, letra: 'D', nombre: 'domingo' },
] as const;

const OPCIONES_POR_MODO = {
  crear: ['once', 'daily', 'weekly'],
  editar: ['sin-cambio', 'once', 'daily', 'weekly'],
} as const;

export function PantallaFormularioActividad({
  modo,
  nombreSenior,
  zonaSenior,
  estado,
  formulario,
  alCambiarTitulo,
  alCambiarFecha,
  alCambiarHora,
  alElegirRepeticion,
  alTocarDia,
  alCambiarFechaFin,
  alCambiarTope,
  alEnviar,
  alRegresar,
}: PropsPantallaFormularioActividad): ReactElement | null {
  if (estado.tipo === 'sesionVencida') {
    // S3: el navegador limpia la bóveda y va al login; nada que dibujar.
    return null;
  }

  if (estado.tipo === 'exito') {
    // El regreso lo manda el navegador con alGuardado; mientras este estado
    // existe, el sobre se muestra tal cual: SU aviso no se esconde (S2) y
    // el nacimiento por aprobar se dice, no se calla.
    const sobre = estado.sobre;
    return (
      <ScrollView contentContainerStyle={estilos.pantalla}>
        <Text style={estilos.titulo} accessibilityRole="header" allowFontScaling>
          {modo === 'crear' ? 'Actividad creada' : 'Cambios guardados'}
        </Text>
        <Text style={estilos.bajada} allowFontScaling>
          {sobre.activity.title}
        </Text>
        <Text style={estilos.bajada} allowFontScaling>
          {sobre.activity.status === 'PENDING_APPROVAL' ? 'Quedó por aprobar' : 'Aprobada'}
        </Text>
        {sobre.warnings.length > 0 ? (
          <View style={estilos.sobreAviso} testID="avisos-del-contrato">
            {sobre.warnings.map(aviso => (
              <Text
                key={aviso.code}
                style={estilos.avisoDelContrato}
                accessibilityRole="alert"
                allowFontScaling
              >
                {aviso.message}
              </Text>
            ))}
          </View>
        ) : null}
      </ScrollView>
    );
  }

  const enEnvio = estado.tipo === 'enviando';
  const mensajeDeError = estado.tipo === 'error' ? estado.mensaje : null;
  const campoDeError = estado.tipo === 'error' ? estado.campo : null;
  const errorDeTitulo = mensajeDeError !== null && campoDeError === 'title';
  const errorDePared = mensajeDeError !== null && campoDeError === 'localDateTime';
  const errorDeRegla = mensajeDeError !== null && campoDeError === 'repeat';
  const conFinDeSerie = formulario.repeticion === 'daily' || formulario.repeticion === 'weekly';
  const [mostrandoFecha, setMostrandoFecha] = useState(false);
  const [mostrandoHora, setMostrandoHora] = useState(false);

  const abrirSelectorFecha = async (): Promise<void> => {
    if (Platform.OS !== 'android') return;
    try {
      const fechaBase = formulario.fecha ? new Date(formulario.fecha) : new Date();
      const resultado = await DatePickerAndroid.open({
        date: fechaBase,
        minDate: new Date(),
      });
      if (resultado.action !== DatePickerAndroid.dismissedAction) {
        const { day, month, year } = resultado;
        const fechaFormateada = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        alCambiarFecha(fechaFormateada);
      }
    } catch {
      // El usuario canceló o el dispositivo no soporta el selector nativo.
    }
  };

  const abrirSelectorHora = async (): Promise<void> => {
    if (Platform.OS !== 'android') return;
    try {
      const horaBase = formulario.hora ? formulario.hora.split(':').map(Number) : [12, 0];
      const horaBruta = horaBase[0] ?? 12;
      const minutoBruto = horaBase[1] ?? 0;
      const resultado = await TimePickerAndroid.open({
        hour: horaBruta,
        minute: minutoBruto,
        is24Hour: true,
      });
      if (resultado.action !== TimePickerAndroid.dismissedAction) {
        const { hour, minute } = resultado;
        const horaFormateada = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
        alCambiarHora(horaFormateada);
      }
    } catch {
      // El usuario canceló o el dispositivo no soporta el selector nativo.
    }
  };

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={estilos.pantalla} keyboardShouldPersistTaps="handled">
      <View style={estilos.encabezado}>
        <Pressable
          style={estilos.cerrar}
          accessibilityRole="button"
          accessibilityLabel="Cerrar"
          accessibilityHint="Regresa al listado de actividades sin guardar cambios"
          onPress={alRegresar}
        >
          <Text style={estilos.letraCerrar} allowFontScaling>
            ✕
          </Text>
        </Pressable>
        <Text style={estilos.titulo} accessibilityRole="header" allowFontScaling>
          {modo === 'crear' ? 'Nueva actividad' : 'Editar actividad'}
        </Text>
      </View>

      <Text style={estilos.bajada} allowFontScaling>
        Para <Text style={estilos.nombreSenior}>{nombreSenior}</Text> · hora
        mostrada en {zonaSenior}
      </Text>

      <Text style={estilos.etiqueta} allowFontScaling>
        ¿Qué va a hacer {nombreSenior}?
      </Text>
      <TextInput
        style={estilos.campo}
        value={formulario.titulo}
        onChangeText={alCambiarTitulo}
        accessibilityLabel={`Título de la actividad para ${nombreSenior}`}
        placeholder="Escribe el título"
        editable={!enEnvio}
        allowFontScaling
      />
      <Text style={estilos.contador} allowFontScaling>
        {Array.from(formulario.titulo).length}/60 · quepa en puntos de código
      </Text>
      {errorDeTitulo ? (
        <Text style={estilos.textoError} accessibilityRole="alert" allowFontScaling>
          {mensajeDeError}
        </Text>
      ) : null}

      <View style={estilos.duo}>
        <View style={estilos.duoItem}>
          <Text style={estilos.etiqueta} allowFontScaling>
            Fecha de la primera
          </Text>
          <Pressable
            style={[estilos.campo, enEnvio && estilos.campoDeshabilitado]}
            accessibilityLabel="Fecha de la primera actividad"
            accessibilityHint="Selecciona la fecha del calendario"
            onPress={abrirSelectorFecha}
          >
            <Text style={estilos.textoCampo} allowFontScaling>
              {formulario.fecha || 'AAAA-MM-DD'}
            </Text>
          </Pressable>
        </View>
        <View style={estilos.duoItem}>
          <Text style={estilos.etiqueta} allowFontScaling>
            Hora
          </Text>
          <Pressable
            style={[estilos.campo, enEnvio && estilos.campoDeshabilitado]}
            accessibilityLabel="Hora de la actividad"
            accessibilityHint="Selecciona la hora del reloj"
            onPress={abrirSelectorHora}
          >
            <Text style={estilos.textoCampo} allowFontScaling>
              {formulario.hora || 'HH:mm'}
            </Text>
          </Pressable>
        </View>
      </View>
      {errorDePared ? (
        <Text style={estilos.textoError} accessibilityRole="alert" allowFontScaling>
          {mensajeDeError}
        </Text>
      ) : null}

      <Text style={estilos.etiqueta} allowFontScaling>
        ¿Se repite?
      </Text>
      {OPCIONES_POR_MODO[modo].map(opcion => {
        const elegida = formulario.repeticion === opcion;
        return (
          <Pressable
            key={opcion}
            style={[estilos.regla, elegida && estilos.reglaElegida]}
            accessibilityRole="radio"
            accessibilityLabel={ETIQUETA_DE_REPETICION[opcion]}
            accessibilityState={{ selected: elegida }}
            onPress={() => alElegirRepeticion(opcion)}
          >
            <View style={[estilos.circulo, elegida && estilos.circuloElegido]} />
            <View style={estilos.textoRegla}>
              <Text style={estilos.textoReglaTitulo} allowFontScaling>
                {ETIQUETA_DE_REPETICION[opcion]}
              </Text>
              <Text style={estilos.textoReglaBajada} allowFontScaling>
                {DESCRIPCION_DE_REPETICION[opcion]}
              </Text>
            </View>
          </Pressable>
        );
      })}
      {errorDeRegla ? (
        <Text style={estilos.textoError} accessibilityRole="alert" allowFontScaling>
          {mensajeDeError}
        </Text>
      ) : null}

      {formulario.repeticion === 'weekly' ? (
        <View
          style={estilos.dias}
          accessibilityLabel="Días de la semana (se repite en los marcados)"
          accessibilityRole="radiogroup"
        >
          {DIAS_DE_SEMANA.map(dia => {
            const marcado = formulario.dias.includes(dia.numero);
            return (
              <Pressable
                key={dia.numero}
                style={[estilos.botonDia, marcado && estilos.botonDiaMarcado]}
                accessibilityRole="button"
                accessibilityLabel={`Marcar ${dia.nombre}`}
                accessibilityState={{ selected: marcado }}
                onPress={() => alTocarDia(dia.numero)}
              >
                <Text style={[estilos.letraDia, marcado && estilos.letraDiaMarcada]} allowFontScaling>
                  {dia.letra}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      {conFinDeSerie ? (
        <View>
          <View style={estilos.duo}>
            <View style={estilos.duoItem}>
              <Text style={estilos.etiqueta} allowFontScaling>
                Termina el
              </Text>
              <TextInput
                style={estilos.campo}
                value={formulario.fechaFin}
                onChangeText={alCambiarFechaFin}
                accessibilityLabel="Fecha de fin de la serie"
                placeholder="AAAA-MM-DD"
                editable={!enEnvio}
                allowFontScaling
              />
            </View>
            <View style={estilos.duoItem}>
              <Text style={estilos.etiqueta} allowFontScaling>
                — o — después de
              </Text>
              <TextInput
                style={estilos.campo}
                value={formulario.tope}
                onChangeText={alCambiarTope}
                accessibilityLabel="Número de repeticiones"
                placeholder="N"
                editable={!enEnvio}
                allowFontScaling
              />
            </View>
          </View>
          <Text style={estilos.contador} allowFontScaling>
            Exactamente uno: un fin o un tope, nunca los dos ni ninguno.
          </Text>
        </View>
      ) : null}

      <View style={estilos.informativo}>
        <Text style={estilos.textoInformativo} allowFontScaling>
          Toda serie debe tener un fin: fecha límite o número de repeticiones, nunca abierto. Si una
          hora cae en un hueco del cambio de horario, esa cita se omite y el resto sigue.
        </Text>
      </View>

      {enEnvio ? (
        <Text style={estilos.textoBarra} accessibilityRole="alert" allowFontScaling>
          Guardando actividad...
        </Text>
      ) : null}

      <Pressable
        style={[estilos.botonPrincipal, enEnvio && estilos.botonPrincipalEnEnvio]}
        accessibilityRole="button"
        accessibilityLabel={modo === 'crear' ? 'Crear actividad' : 'Guardar cambios'}
        accessibilityState={{ busy: enEnvio }}
        disabled={enEnvio}
        onPress={alEnviar}
      >
        <Text style={estilos.textoBotonPrincipal} allowFontScaling>
          {modo === 'crear' ? 'Crear actividad' : 'Guardar cambios'}
        </Text>
      </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const estilos = StyleSheet.create({
  pantalla: {
    backgroundColor: colores.fondo,
    padding: espaciado.xl,
    paddingBottom: espaciado.xxl,
    gap: espaciado.md,
  },
  encabezado: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: espaciado.sm,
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
    fontSize: tipografia.cuerpo,
    color: colores.tinta,
  },
  titulo: {
    fontSize: tipografia.titulo,
    fontWeight: '700',
    color: colores.tinta,
    flex: 1,
  },
  bajada: {
    fontSize: tipografia.cuerpoSecundario,
    color: colores.tintaSecundaria,
  },
  nombreSenior: {
    fontWeight: '700',
    color: colores.tinta,
  },
  etiqueta: {
    fontSize: tipografia.cuerpoSecundario,
    fontWeight: '700',
    color: colores.tintaSecundaria,
  },
  campo: {
    minHeight: toque.minimo,
    borderRadius: radio.chico,
    backgroundColor: colores.superficie,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colores.linea,
    paddingHorizontal: espaciado.md,
    justifyContent: 'center',
  },
  campoDeshabilitado: {
    opacity: 0.5,
  },
  textoCampo: {
    fontSize: tipografia.cuerpo,
    color: colores.tinta,
  },
  contador: {
    fontSize: tipografia.cuerpoSecundario,
    color: colores.tintaSecundaria,
    alignSelf: 'flex-end',
  },
  duo: {
    flexDirection: 'row',
    gap: espaciado.sm,
  },
  duoItem: {
    flex: 1,
    gap: espaciado.xs,
  },
  regla: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: espaciado.sm,
    minHeight: toque.minimo,
    padding: espaciado.md,
    borderRadius: radio.chico,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colores.linea,
    backgroundColor: colores.superficie,
  },
  reglaElegida: {
    borderColor: colores.info,
    backgroundColor: colores.infoFondo,
  },
  circulo: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: colores.linea,
  },
  circuloElegido: {
    borderColor: colores.info,
    backgroundColor: colores.info,
  },
  textoRegla: {
    flex: 1,
  },
  textoReglaTitulo: {
    fontSize: tipografia.cuerpo,
    fontWeight: '700',
    color: colores.tinta,
  },
  textoReglaBajada: {
    fontSize: tipografia.cuerpoSecundario,
    color: colores.tintaSecundaria,
  },
  dias: {
    flexDirection: 'row',
    gap: espaciado.xs,
  },
  botonDia: {
    flex: 1,
    minHeight: toque.minimo,
    borderRadius: radio.chico,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colores.linea,
    backgroundColor: colores.superficie,
    alignItems: 'center',
    justifyContent: 'center',
  },
  botonDiaMarcado: {
    backgroundColor: colores.info,
    borderColor: colores.info,
  },
  letraDia: {
    fontSize: tipografia.cuerpoSecundario,
    fontWeight: '700',
    color: colores.tinta,
  },
  letraDiaMarcada: {
    color: '#FFFFFF',
  },
  textoError: {
    fontSize: tipografia.cuerpoSecundario,
    fontWeight: '700',
    color: colores.aviso,
  },
  informativo: {
    padding: espaciado.md,
    borderRadius: radio.chico,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colores.info,
    backgroundColor: colores.infoFondo,
  },
  textoInformativo: {
    fontSize: tipografia.cuerpoSecundario,
    lineHeight: tipografia.cuerpoSecundario * tipografia.interlineado,
    color: colores.info,
  },
  sobreAviso: {
    padding: espaciado.sm,
    borderRadius: radio.chico,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colores.info,
    backgroundColor: colores.infoFondo,
  },
  avisoDelContrato: {
    fontSize: tipografia.cuerpoSecundario,
    color: colores.info,
  },
  textoBarra: {
    fontSize: tipografia.cuerpoSecundario,
    color: colores.info,
    textAlign: 'center',
  },
  botonPrincipal: {
    minHeight: toque.minimo,
    borderRadius: radio.grande,
    backgroundColor: colores.info,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: espaciado.sm,
  },
  botonPrincipalEnEnvio: {
    opacity: 0.6,
  },
  textoBotonPrincipal: {
    fontSize: tipografia.cuerpo,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});

