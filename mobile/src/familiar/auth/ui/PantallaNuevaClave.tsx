import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { ReactElement } from 'react';
import type { EstadoNuevaClave } from './useNuevaClave';
import { aire } from '../../diseno';
import { colores, espaciado, radio, tipografia, toque } from '../../tema';

/**
 * Pantalla P4b · "nueva contraseña" (RF-4.2). La entrada de la clave es
 * GRANDE (RF-4.2) y va a ciegas (RFN-1.1 del módulo). Presentacional:
 * llama una sola vez al endpoint por entrada (en el gancho), y al éxito
 * la pantalla se cierra — la salida la pone el navegador.
 */
export interface PropsPantallaNuevaClave {
  estado: EstadoNuevaClave;
  clave: string;
  alCambiarClave(valor: string): void;
  alGuardar(): void;
  alVolverALogin(): void;
}

export function PantallaNuevaClave({
  estado,
  clave,
  alCambiarClave,
  alGuardar,
  alVolverALogin,
}: PropsPantallaNuevaClave): ReactElement | null {
  if (estado.tipo === 'exito') {
    // S5: el uso válido fijó la clave y la pantalla se cierra — con texto,
    // nunca un vacío (RG-4): la salida al login queda a un toque.
    return (
      <View style={estilos.pantalla}>
        <Text style={estilos.titulo} accessibilityRole="header" allowFontScaling>
          Todo listo
        </Text>
        <Text style={estilos.texto} allowFontScaling>
          Se cambió tu clave.
        </Text>
        <View style={estilos.controles}>
          <Pressable
            style={[estilos.boton, estilos.botonPrincipal]}
            accessibilityRole="button"
            accessibilityLabel="Volver al inicio de sesión"
            accessibilityHint="Ingresa con la clave nueva"
            onPress={alVolverALogin}
          >
            <Text style={estilos.textoPrincipal} allowFontScaling>
              Volver al inicio de sesión
            </Text>
          </Pressable>
        </View>
      </View>
    );
  }

  const esEnvio = estado.tipo === 'enviando';
  const conError = estado.tipo === 'error';

  return (
    <View style={estilos.pantalla}>
      <Text style={estilos.titulo} accessibilityRole="header" allowFontScaling>
        Crear la clave nueva
      </Text>
      <Text style={estilos.texto} allowFontScaling>
        Elegí la clave nueva para tu cuenta.
      </Text>

      <Text style={estilos.etiqueta} allowFontScaling>
        Clave nueva
      </Text>
      <TextInput
        style={[estilos.campo, estilos.campoGrande]}
        value={clave}
        onChangeText={alCambiarClave}
        accessibilityLabel="Clave nueva"
        accessibilityHint="La clave nueva para tu cuenta"
        accessibilityRole="text"
        secureTextEntry
        autoComplete="new-password"
        autoCapitalize="none"
      />
      <Text style={estilos.pista} allowFontScaling>
        Al menos 8 caracteres, con una letra y un número.
      </Text>

      {conError ? (
        <View style={estilos.tarjetaError}>
          <Text style={estilos.error} accessibilityRole="alert" allowFontScaling>
            {estado.mensaje}
          </Text>
        </View>
      ) : null}

      <View style={estilos.controles}>
        <Pressable
          style={[estilos.boton, estilos.botonPrincipal]}
          accessibilityRole="button"
          accessibilityLabel="Guardar la clave"
          accessibilityHint="Cambia la contraseña de tu cuenta"
          accessibilityState={{ disabled: clave === '' }}
          disabled={clave === ''}
          onPress={alGuardar}
        >
          <Text style={estilos.textoPrincipal} allowFontScaling>
            {esEnvio ? 'Guardando la clave...' : 'Guardar la clave'}
          </Text>
        </Pressable>
        <Pressable
          style={[estilos.boton, estilos.botonSecundario]}
          accessibilityRole="button"
          accessibilityLabel="Volver al inicio de sesión"
          accessibilityHint="Regresa al inicio de sesión sin cambiar la clave"
          onPress={alVolverALogin}
        >
          <Text style={estilos.textoSecundario} allowFontScaling>
            Volver al inicio de sesión
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const estilos = StyleSheet.create({
  pantalla: {
    flex: 1,
    backgroundColor: colores.fondo,
    justifyContent: 'center',
    paddingHorizontal: aire.margenLateral,
    paddingVertical: aire.aireVertical,
  },
  titulo: {
    fontSize: tipografia.titulo,
    color: colores.tinta,
    lineHeight: tipografia.titulo * tipografia.interlineado,
    marginBottom: espaciado.lg,
    textAlign: 'center',
  },
  texto: {
    fontSize: tipografia.cuerpo,
    color: colores.tinta,
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
    textAlign: 'center',
    marginBottom: espaciado.lg,
  },
  etiqueta: {
    fontSize: tipografia.cuerpoSecundario,
    color: colores.tintaSecundaria,
    marginBottom: espaciado.xs,
  },
  campo: {
    minHeight: toque.minimo,
    fontSize: tipografia.cuerpo,
    color: colores.tinta,
    borderWidth: 1,
    borderColor: colores.linea,
    borderRadius: radio.chico,
    backgroundColor: colores.superficie,
    paddingHorizontal: espaciado.md,
  },
  /** RF-4.2: el input de la clave nueva es GRANDE, no el campo común. */
  campoGrande: {
    minHeight: toque.minimo * 1.5,
    fontSize: tipografia.titulo * 0.8,
  },
  pista: {
    fontSize: tipografia.cuerpoSecundario,
    color: colores.tintaSecundaria,
    marginTop: espaciado.xs,
    marginBottom: espaciado.lg,
  },
  tarjetaError: {
    backgroundColor: colores.superficie,
    borderColor: colores.linea,
    borderWidth: 1,
    borderRadius: radio.grande,
    padding: espaciado.lg,
    marginBottom: espaciado.lg,
  },
  error: {
    fontSize: tipografia.cuerpo,
    color: colores.aviso,
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
  },
  controles: {
    gap: toque.separacion,
  },
  boton: {
    minHeight: toque.minimo,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: radio.chico,
    paddingVertical: espaciado.md,
  },
  botonPrincipal: {
    backgroundColor: colores.tinta,
  },
  textoPrincipal: {
    fontSize: tipografia.cuerpo,
    color: colores.fondo,
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
  },
  botonSecundario: {
    backgroundColor: colores.superficie,
    borderWidth: 1,
    borderColor: colores.tintaSecundaria,
  },
  textoSecundario: {
    fontSize: tipografia.cuerpo,
    color: colores.tinta,
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
  },
});
