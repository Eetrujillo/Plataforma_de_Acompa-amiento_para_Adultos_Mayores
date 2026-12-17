import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { ReactElement } from 'react';
import type { EstadoAlta, FormularioAlta } from './useAltaPerfil';
import { GRUPOS_SANGUINEOS, MAX_ITEMS_DE_LISTA, MAX_LARGO_DE_ITEM, type GrupoSanguineo } from '../datos/puertoPerfiles';
import { LISTA_DE_ZONAS, type ZonaDePerfiles } from '../dominio/zonas';
import { aire } from '../../diseno';
import { colores, espaciado, radio, tipografia, toque } from '../../tema';

/**
 * Pantalla P6 · alta del perfil y su ficha médica (T3). Presentacional. S9:
 * el alta es SÓLO creación — no hay edición, ni PUT/PATCH simulado con un
 * segundo POST. S6: el grupo sanguíneo se elige de la enumeración cerrada,
 * las listas tienen el tope del contrato y un 400 se muestra con SU mensaje,
 * junto al campo que el sobre señala (RG-2). S8: la zona horaria se elige de
 * una lista cerrada de IANA con Bogotá por defecto, y el servidor la decide:
 * nada se corrige en silencio. S7: NO existe PIN, clave ni credencial alguno:
 * el perfil nace sin credenciales y su teléfono se vincula después con el
 * QR (HU-009), no acá.
 */
export interface PropsPantallaAltaPerfil {
  estado: EstadoAlta;
  formulario: FormularioAlta;
  alCambiarNombre(valor: string): void;
  alCambiarBorrador(lista: 'alergia' | 'condicion' | 'medicacion', valor: string): void;
  alAgregar(lista: 'alergias' | 'condiciones' | 'medicaciones'): void;
  alQuitar(lista: 'alergias' | 'condiciones' | 'medicaciones', indice: number): void;
  alCambiarContactoNombre(valor: string): void;
  alCambiarContactoTelefono(valor: string): void;
  alElegirZona(zona: ZonaDePerfiles): void;
  alElegirGrupo(grupo: GrupoSanguineo): void;
  alCrear(): void;
}

export function PantallaAltaPerfil({
  estado,
  formulario,
  alCambiarNombre,
  alCambiarBorrador,
  alAgregar,
  alQuitar,
  alCambiarContactoNombre,
  alCambiarContactoTelefono,
  alElegirZona,
  alElegirGrupo,
  alCrear,
}: PropsPantallaAltaPerfil): ReactElement | null {
  if (estado.tipo === 'exito' || estado.tipo === 'sesionVencida') {
    // El éxito no dibuja: el navegador vuelve al panel y lo recarga (S5).
    // La sesión vencida tampoco: el navegador va al login (S12).
    return null;
  }

  const nombreDeCampo =
    estado.tipo === 'error' ? estado.campo : null;
  const mensajeError =
    estado.tipo === 'error' ? estado.mensaje : null;

  return (
    <ScrollView contentContainerStyle={estilos.pantalla}>
      <Text
        style={estilos.titulo}
        accessibilityRole="header"
        accessibilityLabel="Nuevo adulto mayor"
        accessibilityHint="Formulario de alta del adulto mayor que vas a acompañar"
        allowFontScaling
      >
        Nuevo adulto mayor
      </Text>
      <Text style={estilos.bajada} allowFontScaling>
        Su teléfono se vincula después, con un QR.
      </Text>

      <View style={estilos.grupoCampo}>
        <Text style={estilos.etiqueta} allowFontScaling>
          Nombre completo
        </Text>
        <TextInput
          style={estilos.campo}
          value={formulario.fullName}
          onChangeText={alCambiarNombre}
          accessibilityLabel="Nombre completo"
          accessibilityHint="Como se llama el adulto mayor: entre 3 y 120 caracteres"
          autoComplete="name"
        />
        <Alerta campo="nombre" nombreDeCampo={nombreDeCampo} mensaje={mensajeError} />
      </View>

      <Seccion etiqueta="Zona horaria" pista="Elegí la zona del perfil; por defecto, Bogotá.">
        <View style={estilos.chips}>
          {LISTA_DE_ZONAS.map(zona => (
            <Chip
              key={zona}
              etiqueta={`Zona horaria ${zona}`}
              texto={zona}
              elegido={formulario.zona === zona}
              pista="Marca la zona horaria del perfil"
              alElegir={() => alElegirZona(zona)}
            />
          ))}
        </View>
        <Alerta campo="zona" nombreDeCampo={nombreDeCampo} mensaje={mensajeError} />
      </Seccion>

      <Seccion etiqueta="Grupo sanguíneo" pista="Se elige de la lista del contrato.">
        <View style={estilos.chips}>
          {GRUPOS_SANGUINEOS.map(grupo => (
            <Chip
              key={grupo}
              etiqueta={`Grupo ${grupo}`}
              texto={grupo}
              elegido={formulario.grupo === grupo}
              pista="Marca el grupo sanguíneo"
              alElegir={() => alElegirGrupo(grupo)}
            />
          ))}
        </View>
        <Alerta campo="sanguineo" nombreDeCampo={nombreDeCampo} mensaje={mensajeError} />
      </Seccion>

      <ListaAgregable
        seccion="Alergias"
        registro="alergia"
        lista="alergias"
        etiquetaInput="Elemento de alergias"
        etiquetaAgregar="Agregar alergia"
        listaItems={formulario.alergias}
        borrador={formulario.borradorAlergia}
        alCambiarBorrador={alCambiarBorrador}
        alAgregar={alAgregar}
        alQuitar={alQuitar}
        nombreDeCampo={nombreDeCampo}
        mensaje={mensajeError}
        campoAlerta="alergias"
      />

      <ListaAgregable
        seccion="Condiciones"
        registro="condicion"
        lista="condiciones"
        etiquetaInput="Elemento de condiciones"
        etiquetaAgregar="Agregar condición"
        listaItems={formulario.condiciones}
        borrador={formulario.borradorCondicion}
        alCambiarBorrador={alCambiarBorrador}
        alAgregar={alAgregar}
        alQuitar={alQuitar}
        nombreDeCampo={nombreDeCampo}
        mensaje={mensajeError}
        campoAlerta="condiciones"
      />

      <ListaAgregable
        seccion="Medicación"
        registro="medicacion"
        lista="medicaciones"
        etiquetaInput="Elemento de medicación"
        etiquetaAgregar="Agregar medicación"
        listaItems={formulario.medicaciones}
        borrador={formulario.borradorMedicacion}
        alCambiarBorrador={alCambiarBorrador}
        alAgregar={alAgregar}
        alQuitar={alQuitar}
        nombreDeCampo={nombreDeCampo}
        mensaje={mensajeError}
        campoAlerta="medicacion"
      />

      <Seccion etiqueta="Contacto de emergencia" pista="La ficha médica lo lleva en la tarjeta de auxilio.">
        <Text style={estilos.subEtiqueta} allowFontScaling>
          Nombre del contacto
        </Text>
        <TextInput
          style={estilos.campo}
          value={formulario.contacto.fullName}
          onChangeText={alCambiarContactoNombre}
          accessibilityLabel="Nombre del contacto"
          accessibilityHint="La persona a avisar si pasa algo: entre 3 y 120 caracteres"
          autoComplete="name"
        />
        <Text style={estilos.subEtiqueta} allowFontScaling>
          Teléfono
        </Text>
        <TextInput
          style={estilos.campo}
          value={formulario.contacto.phone}
          onChangeText={alCambiarContactoTelefono}
          accessibilityLabel="Teléfono"
          accessibilityHint="Entre 6 y 20 caracteres: +, números, espacios o guiones"
          inputMode="tel"
        />
        <Alerta campo="contacto" nombreDeCampo={nombreDeCampo} mensaje={mensajeError} />
      </Seccion>

      <Alerta campo={null} nombreDeCampo={nombreDeCampo} mensaje={mensajeError} />

      <Pressable
        style={[estilos.boton, estilos.botonPrincipal]}
        accessibilityRole="button"
        accessibilityLabel="Crear perfil"
        accessibilityHint="Envía el alta del perfil del adulto mayor"
        accessibilityState={{ disabled: false }}
        disabled={false}
        onPress={alCrear}
      >
        <Text style={estilos.textoBoton} allowFontScaling>
          {estado.tipo === 'enviando' ? 'Creando el perfil...' : 'Crear perfil'}
        </Text>
      </Pressable>
    </ScrollView>
  );
}

/** La alerta de un 400, junto al campo que apunta el sobre del contrato (S6). */
function Alerta({
  campo,
  nombreDeCampo,
  mensaje,
}: {
  campo: string | null;
  nombreDeCampo: string | null;
  mensaje: string | null;
}): ReactElement | null {
  if (mensaje === null || nombreDeCampo !== campo) {
    return null;
  }
  return (
    <Text style={estilos.alerta} accessibilityRole="alert" allowFontScaling>
      {mensaje}
    </Text>
  );
}

function Seccion({
  etiqueta,
  pista,
  children,
}: {
  etiqueta: string;
  pista: string;
  children: React.ReactNode;
}): ReactElement {
  return (
    <View style={estilos.grupoCampo}>
      <View style={estilos.filaEtiqueta}>
        <Text style={estilos.etiqueta} allowFontScaling>
          {etiqueta}
        </Text>
        <Text style={estilos.pista} allowFontScaling>
          {pista}
        </Text>
      </View>
      {children}
    </View>
  );
}

interface PropsChip {
  etiqueta: string;
  texto: string;
  elegido: boolean;
  pista: string;
  alElegir(): void;
}

/** S6/S8: la única escritura del valor es un chip de la lista cerrada. */
function Chip({ etiqueta, texto, elegido, pista, alElegir }: PropsChip): ReactElement {
  return (
    <Pressable
      style={[estilos.chip, elegido ? estilos.chipElegido : estilos.chipApagado]}
      accessibilityRole="radio"
      accessibilityLabel={etiqueta}
      accessibilityHint={pista}
      accessibilityState={{ checked: elegido }}
      onPress={alElegir}
    >
      <Text style={elegido ? estilos.textoChipElegido : estilos.textoChip} allowFontScaling>
        {texto}
      </Text>
    </Pressable>
  );
}

interface PropsListaAgregable {
  seccion: string;
  registro: 'alergia' | 'condicion' | 'medicacion';
  lista: 'alergias' | 'condiciones' | 'medicaciones';
  etiquetaInput: string;
  etiquetaAgregar: string;
  listaItems: string[];
  borrador: string;
  alCambiarBorrador(lista: 'alergia' | 'condicion' | 'medicacion', valor: string): void;
  alAgregar(lista: 'alergias' | 'condiciones' | 'medicaciones'): void;
  alQuitar(lista: 'alergias' | 'condiciones' | 'medicaciones', indice: number): void;
  nombreDeCampo: string | null;
  mensaje: string | null;
  campoAlerta: 'alergias' | 'condiciones' | 'medicacion';
}

function ListaAgregable({
  seccion,
  registro,
  lista,
  etiquetaInput,
  etiquetaAgregar,
  listaItems,
  borrador,
  alCambiarBorrador,
  alAgregar,
  alQuitar,
  nombreDeCampo,
  mensaje,
  campoAlerta,
}: PropsListaAgregable): ReactElement {
  const item = borrador.trim();
  const completa = listaItems.length >= MAX_ITEMS_DE_LISTA;
  const muyLargo = item.length > MAX_LARGO_DE_ITEM;
  return (
    <View style={estilos.grupoCampo}>
      <View style={estilos.filaEtiqueta}>
        <Text style={estilos.etiqueta} allowFontScaling>
          {seccion}
        </Text>
        <Text style={estilos.pista} allowFontScaling>
          Máximo 20 elementos de 80 caracteres
        </Text>
      </View>
      <TextInput
        style={estilos.campo}
        value={borrador}
        onChangeText={valor => alCambiarBorrador(registro, valor)}
        accessibilityLabel={etiquetaInput}
        accessibilityHint="Escribe el elemento y usa Agregar"
        placeholder="Agregar un elemento"
      />
      <Pressable
        style={[estilos.boton, estilos.botonChico, item === '' || muyLargo || completa ? estilos.botonApagado : null]}
        accessibilityRole="button"
        accessibilityLabel={etiquetaAgregar}
        accessibilityHint="Agrega el elemento a la lista, dentro del tope del contrato"
        accessibilityState={{ disabled: item === '' || muyLargo || completa }}
        disabled={item === '' || muyLargo || completa}
        onPress={() => alAgregar(lista)}
      >
        <Text style={estilos.textoChico} allowFontScaling>
          {etiquetaAgregar}
        </Text>
      </Pressable>
      {listaItems.map((itemLista, indice) => (
        <View key={`${itemLista}-${indice}`} style={estilos.item}>
          <Text style={estilos.textoItem} allowFontScaling>
            {itemLista}
          </Text>
          <Pressable
            style={[estilos.boton, estilos.botonChico]}
            accessibilityRole="button"
            accessibilityLabel={`Quitar ${itemLista}`}
            accessibilityHint="Saca este elemento de la lista"
            onPress={() => alQuitar(lista, indice)}
          >
            <Text style={estilos.textoChico} allowFontScaling>
              Quitar
            </Text>
          </Pressable>
        </View>
      ))}
      <Alerta campo={campoAlerta} nombreDeCampo={nombreDeCampo} mensaje={mensaje} />
    </View>
  );
}

const estilos = StyleSheet.create({
  pantalla: {
    backgroundColor: colores.fondo,
    paddingHorizontal: aire.margenLateral,
    paddingVertical: aire.aireVertical,
  },
  titulo: {
    fontSize: tipografia.titulo,
    color: colores.tinta,
    lineHeight: tipografia.titulo * tipografia.interlineado,
    textAlign: 'center',
  },
  bajada: {
    fontSize: tipografia.cuerpoSecundario,
    color: colores.tintaSecundaria,
    textAlign: 'center',
    lineHeight: tipografia.cuerpoSecundario * tipografia.interlineado,
    marginBottom: espaciado.xl,
  },
  grupoCampo: {
    marginBottom: espaciado.lg,
  },
  filaEtiqueta: {
    marginBottom: espaciado.xs,
  },
  etiqueta: {
    fontSize: tipografia.cuerpo,
    color: colores.tinta,
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
  },
  pista: {
    fontSize: tipografia.cuerpoSecundario,
    color: colores.tintaSecundaria,
    lineHeight: tipografia.cuerpoSecundario * tipografia.interlineado,
  },
  subEtiqueta: {
    fontSize: tipografia.cuerpoSecundario,
    color: colores.tintaSecundaria,
    lineHeight: tipografia.cuerpoSecundario * tipografia.interlineado,
    marginTop: espaciado.sm,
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
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: toque.separacion,
  },
  chip: {
    minHeight: toque.minimo,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: radio.chico,
    borderWidth: 1,
    paddingHorizontal: espaciado.md,
  },
  chipElegido: {
    backgroundColor: colores.tinta,
    borderColor: colores.tinta,
  },
  chipApagado: {
    backgroundColor: colores.superficie,
    borderColor: colores.linea,
  },
  textoChip: {
    fontSize: tipografia.cuerpo,
    color: colores.tinta,
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
  },
  textoChipElegido: {
    fontSize: tipografia.cuerpo,
    color: colores.fondo,
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: toque.separacion,
    gap: toque.separacion,
  },
  textoItem: {
    flex: 1,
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
    paddingHorizontal: espaciado.lg,
  },
  botonPrincipal: {
    backgroundColor: colores.tinta,
    marginTop: espaciado.lg,
  },
  botonChico: {
    alignSelf: 'flex-start',
    marginTop: toque.separacion,
    borderWidth: 1,
    borderColor: colores.linea,
    backgroundColor: colores.superficie,
  },
  botonApagado: {
    opacity: 0.4,
  },
  textoBoton: {
    fontSize: tipografia.cuerpo,
    color: colores.fondo,
    lineHeight: tipografia.cuerpo * tipografia.interlineado,
  },
  textoChico: {
    fontSize: tipografia.cuerpoSecundario,
    color: colores.tinta,
    lineHeight: tipografia.cuerpoSecundario * tipografia.interlineado,
  },
});
