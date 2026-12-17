import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { ReactElement } from 'react';
import type { EstadoRegistro } from './useRegistroFamiliar';
import { aire } from '../../diseno';
import { colores, espaciado, radio, tipografia, toque } from '../../tema';

/**
 * Pantalla P2 · registro del cuidador (HU-001). Presentacional. S4: el
 * casillero de la Ley 1581 nace desmarcado y la red la corta el gancho, no
 * esta vista. S6: cada 400 abre SU alerta junto al campo que el código
 * señala; un 400 genérico abre la del sobre, sin campo. RFN-2.1: la clave
 * viaja a ciegas.
 */
export interface PropsPantallaRegistro {
  estado: EstadoRegistro;
  nombre: string;
  correo: string;
  clave: string;
  acepta: boolean;
  alCambiarNombre(valor: string): void;
  alCambiarCorreo(valor: string): void;
  alCambiarClave(valor: string): void;
  alCambiarAcepta(): void;
  alCrearCuenta(): void;
  /** C8: la salida del alta sin matar la app («Ya tengo cuenta»). */
  alVolverALogin(): void;
}

export function PantallaRegistroFamiliar({
  estado,
  nombre,
  correo,
  clave,
  acepta,
  alCambiarNombre,
  alCambiarCorreo,
  alCambiarClave,
  alCambiarAcepta,
  alCrearCuenta,
  alVolverALogin,
}: PropsPantallaRegistro): ReactElement | null {
  if (estado.tipo === 'exito') {
    // El éxito no dibuja: el navegador lleva a la pantalla pendiente (S5).
    return null;
  }

  /** C1: la verdad del botón, derivada una sola vez. */
  const faltaConsentimiento = !acepta;
  const enVuelo = estado.tipo === 'enviando';

  return (
    <View style={estilos.pantalla}>
      <Text style={estilos.titulo} accessibilityRole="header" allowFontScaling>
        Crear tu cuenta
      </Text>

      <View style={estilos.grupoCampo}>
        <Text style={estilos.etiqueta} allowFontScaling>
          Nombre completo
        </Text>
        <TextInput
          style={estilos.campo}
          value={nombre}
          onChangeText={alCambiarNombre}
          accessibilityLabel="Nombre completo"
          accessibilityHint="Como quieres que aparezcas en la app"
          autoComplete="name"
        />
      </View>

      <View style={estilos.grupoCampo}>
        <Text style={estilos.etiqueta} allowFontScaling>
          Correo
        </Text>
        <TextInput
          style={estilos.campo}
          value={correo}
          onChangeText={alCambiarCorreo}
          accessibilityLabel="Correo"
          accessibilityHint="Ahí te llega el enlace de verificación"
          autoComplete="email"
          inputMode="email"
          autoCapitalize="none"
        />
        {estado.tipo === 'error' && estado.campo === 'correo' ? <Alerta mensaje={estado.mensaje} /> : null}
      </View>

      <View style={estilos.grupoCampo}>
        <Text style={estilos.etiqueta} allowFontScaling>
          Clave
        </Text>
        <TextInput
          style={estilos.campo}
          value={clave}
          onChangeText={alCambiarClave}
          accessibilityLabel="Clave"
          accessibilityHint="Al menos 8 caracteres, con letra y número"
          secureTextEntry
          autoComplete="new-password"
          autoCapitalize="none"
        />
        {estado.tipo === 'error' && estado.campo === 'clave' ? <Alerta mensaje={estado.mensaje} /> : null}
      </View>

      {/* S4: consentimiento Ley 1581 — nace desmarcado; su corte es del gancho. */}
      <Pressable
        style={estilos.casillero}
        accessibilityRole="checkbox"
        accessibilityLabel="Acepto la política de datos"
        accessibilityHint="Necesario para crear la cuenta: autoriza el tratamiento de tus datos"
        accessibilityState={{ checked: acepta }}
        onPress={alCambiarAcepta}
      >
        <Text style={estilos.textoCasillero} allowFontScaling>
          {acepta ? '☑' : '☐'}
        </Text>
        <Text style={estilos.textoCasillero} allowFontScaling>
          Acepto la política de datos
        </Text>
      </Pressable>
      {estado.tipo === 'error' && estado.campo === 'terminos' ? <Alerta mensaje={estado.mensaje} /> : null}

      {estado.tipo === 'error' && estado.campo === null ? <Alerta mensaje={estado.mensaje} /> : null}

      {/*
        C1: el botón dice la verdad — queda deshabilitado mientras falte el
        consentimiento o el envío esté en vuelo, y `accessibilityState` lo
        anuncia igual. Sin casillero, la frase de qué falta sale del gancho
        y queda junto al casillero; no hay no-op silencioso.
      */}
      <Pressable
        style={[estilos.boton, estilos.botonPrincipal]}
        accessibilityRole="button"
        accessibilityLabel="Crear cuenta"
        accessibilityHint="Envía el registro con el consentimiento marcado"
        accessibilityState={{ disabled: faltaConsentimiento || enVuelo }}
        disabled={faltaConsentimiento || enVuelo}
        onPress={alCrearCuenta}
      >
        <Text style={estilos.textoPrincipal} allowFontScaling>
          {estado.tipo === 'enviando' ? 'Creando tu cuenta...' : 'Crear cuenta'}
        </Text>
      </Pressable>
      {/* C8: la salida del alta sin matar la app. */}
      <Pressable
        style={[estilos.boton, estilos.botonSecundario]}
        accessibilityRole="button"
        accessibilityLabel="Ya tengo cuenta"
        accessibilityHint="Va al login para entrar con tu cuenta"
        onPress={alVolverALogin}
      >
        <Text style={estilos.textoSecundario} allowFontScaling>
          Ya tengo cuenta
        </Text>
      </Pressable>
    </View>
  );
}

/** La alerta de un 400, junto al campo que apunta el código del contrato. */
function Alerta({ mensaje }: { mensaje: string }): ReactElement {
  return (
    <Text style={estilos.alerta} accessibilityRole="alert" allowFontScaling>
      {mensaje}
    </Text>
  );
}

const estilos = StyleSheet.create({
  pantalla: {
    flex: 1,
    backgroundColor: colores.fondo,
    paddingHorizontal: aire.margenLateral,
    paddingVertical: aire.aireVertical,
  },
  titulo: {
    fontSize: tipografia.titulo,
    color: colores.tinta,
    lineHeight: tipografia.titulo * tipografia.interlineado,
    marginBottom: espaciado.xl,
    textAlign: 'center',
  },
  grupoCampo: {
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
  casillero: {
    minHeight: toque.minimo,
    flexDirection: 'row',
    alignItems: 'center',
    gap: espaciado.sm,
    marginBottom: espaciado.lg,
  },
  textoCasillero: {
    fontSize: tipografia.cuerpo,
    color: colores.tinta,
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
  },
  alerta: {
    fontSize: tipografia.cuerpoSecundario,
    color: colores.aviso,
    marginTop: espaciado.xs,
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
