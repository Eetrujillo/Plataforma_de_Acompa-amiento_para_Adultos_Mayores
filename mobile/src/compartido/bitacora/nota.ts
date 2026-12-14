/**
 * Las reglas de la nota que el cliente puede juzgar SIN salir a la red
 * (`docs/logbook-api.md` § «El contenido, normalizado antes de contarse» y
 * skill `bitacora-hexagonal` §4/§5): se normaliza con la MISMA regla del
 * servidor —espacios internos colapsados y bordes recortados—, se cuenta en
 * PUNTOS DE CÓDIGO (`Array.from`: un emoji o un acento son UN carácter) y el
 * tope es 1000.
 *
 * El cliente AYUDA, el servidor DECIDE: un `400 INVALID_NOTE` del sobre se
 * muestra con SU mensaje (RG-2); estos textos locales son sólo para el caso
 * que no gasta un pedido.
 *
 * Vive en `compartido/` porque los dos binarios leen la MISMA bitácora: lo
 * que cambia es la sesión que pide, no la ruta ni la regla.
 */

/** Tope del contrato: 1000 puntos de código por nota. */
export const MAX_NOTA = 1000;

/** El mensaje local del campo, una sola frase para el vacío y el tope. */
export const MENSAJE_NOTA_LOCAL = 'Escribí la nota entre 1 y 1000 caracteres';

/** El día es un día de calendario `YYYY-MM-DD`, la misma forma del contrato. */
export const MENSAJE_DIA_LOCAL = 'Elegí un día del calendario, como AAAA-MM-DD';

/** La normalización del servidor (`collapseSpaces`), escrita igual acá. */
export function normalizarContenido(bruto: string): string {
  return bruto.trim().replace(/\s+/g, ' ');
}

/** Puntos de código, no unidades UTF-16: un emoji cuenta uno. */
export function contarPuntosDeCodigo(texto: string): number {
  return Array.from(texto).length;
}

/** null cuando el contenido vale tal cual llega; el mensaje local cuando no. */
export function validarContenido(bruto: string): string | null {
  const largo = contarPuntosDeCodigo(normalizarContenido(bruto));
  if (largo < 1 || largo > MAX_NOTA) {
    return MENSAJE_NOTA_LOCAL;
  }
  return null;
}

const FORMA_DE_DIA = /^\d{4}-\d{2}-\d{2}$/;

function diasDelMes(anio: number, mes: number): number {
  const BISIESTOS = anio % 4 === 0 && (anio % 100 !== 0 || anio % 400 === 0);
  const DIAS = [31, BISIESTOS ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return DIAS[mes - 1] ?? 0;
}

/** Un día que EXISTE en el calendario y con la forma exacta del contrato. */
export function esDiaDeCalendario(texto: string): boolean {
  if (!FORMA_DE_DIA.test(texto)) {
    return false;
  }
  const anio = Number(texto.slice(0, 4));
  const mes = Number(texto.slice(5, 7));
  const dia = Number(texto.slice(8, 10));
  if (mes < 1 || mes > 12 || dia < 1) {
    return false;
  }
  return dia <= diasDelMes(anio, mes);
}

/**
 * La aritmética del día es de CALENDARIO, no de instantes: se mueve en UTC
 * para no heredar el hoy del teléfono ni el horario de verano del aparato.
 * RG-5: el día de la bitácora lo dijo el servidor; acá se cuenta desde él.
 */
function correrDia(dia: string, dias: number): string {
  if (!esDiaDeCalendario(dia)) {
    return dia;
  }
  const instante =
    Date.UTC(Number(dia.slice(0, 4)), Number(dia.slice(5, 7)) - 1, Number(dia.slice(8, 10))) +
    dias * 24 * 60 * 60 * 1000;
  const fecha = new Date(instante);
  const dosDigitos = (valor: number): string => String(valor).padStart(2, '0');
  return `${fecha.getUTCFullYear()}-${dosDigitos(fecha.getUTCMonth() + 1)}-${dosDigitos(
    fecha.getUTCDate(),
  )}`;
}

/** El día de calendario anterior; un texto que no es un día se devuelve igual. */
export function diaAnterior(dia: string): string {
  return correrDia(dia, -1);
}

/** El día de calendario siguiente; un texto que no es un día se devuelve igual. */
export function diaSiguiente(dia: string): string {
  return correrDia(dia, 1);
}

/**
 * La hora que se MUESTRA de una nota (RG-5): el instante que selló el
 * servidor, resuelto con `Intl` en la zona del PERFIL —el sobre de la nota no
 * la trae, la del perfil sí—. Acá no se calcula ningún instante.
 */
export function horaDeLaNota(createdAt: string, timezone: string): string {
  const partes = new Intl.DateTimeFormat('en', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(createdAt));
  const valorDe = (tipo: string): string => partes.find(parte => parte.type === tipo)?.value ?? '';
  return `${valorDe('hour')}:${valorDe('minute')}`;
}
