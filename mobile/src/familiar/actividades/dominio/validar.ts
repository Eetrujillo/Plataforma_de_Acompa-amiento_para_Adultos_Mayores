/**
 * Las reglas del formulario de actividades (P17 · HU-013/HU-014/HU-015) que
 * se validan EN el cliente con la MISMA regla del contrato
 * `docs/activities-api.md`: título de hasta 60 caracteres contados en puntos
 * de código tras normalizar, `localDateTime` con la forma exacta
 * `YYYY-MM-DDTHH:mm` sin zona (la ZONA la resuelve el servidor con la del
 * perfil — RG-5: el cliente no calcula ni inventa horas), y la regla de
 * repetición de HU-014. El cliente ayuda, el servidor decide: un 400 del
 * contrato manda siempre.
 */

/** Tope del contrato del título: 60 caracteres contados en PUNTOS DE CÓDIGO. */
export const MAX_LARGO_TITULO = 60;

/** El fin de una serie queda a lo sumo a 3 660 días de calendario de su primera ocurrencia. */
export const FIN_DE_SERIE_MAX_DIAS = 3660;

/** El tope de ocurrencias de una serie: entero de 1 a 366 (un año, tope defensivo). */
export const MAX_TOPE_DE_SERIE = 366;

/** Los tres campos que el contrato le devuelve al cliente en `details.field`. */
export type CampoActividad = 'title' | 'localDateTime' | 'repeat';

/**
 * Los mensajes locales del formulario: UNA frase por campo, compartida por
 * los tres lados que la escriben (regla local, 400 del contrato). Nada
 * duplicado, igual que `MENSAJE_CLAVE_LOCAL` del registro.
 */
export const MENSAJE_TITULO_LOCAL = 'Escribí el título entre 1 y 60 caracteres';
export const MENSAJE_FECHA_HORA_LOCAL = 'Escribí la fecha como AAAA-MM-DD y la hora como HH:mm';
export const MENSAJE_SIN_CAMBIOS = 'Todavía no hay nada que editar';
export const MENSAJE_DIAS_DE_SERIE_LOCAL = 'Marcá al menos un día de la semana, sin repetir';
export const MENSAJE_FIN_DE_SERIE_LOCAL =
  'La serie necesita un fin y sólo uno: fecha límite o máximo de veces';
export const MENSAJE_RANGO_DE_SERIE_LOCAL =
  'El fin de la serie no es válido: una fecha AAAA-MM-DD o un tope entre 1 y 366';

/**
 * La normalización del título es la MISMA regla del backend
 * (`collapseSpaces`): espacios internos colapsados y bordes recortados.
 * Lo que se cuenta es el texto y luego normalizado, en puntos de código.
 */
export function normalizarTitulo(bruto: string): string {
  return bruto.trim().replace(/\s+/g, ' ');
}

/** null cuando el título vale tal cual llega; el mensaje local cuando no. */
export function validarTitulo(bruto: string): string | null {
  const normalizado = normalizarTitulo(bruto);
  // Puntos de código, no unidades UTF-16: un emoji o un acento son UN carácter.
  const largo = Array.from(normalizado).length;
  if (largo < 1 || largo > MAX_LARGO_TITULO) {
    return MENSAJE_TITULO_LOCAL;
  }
  return null;
}

const FORMA_FECHA = /^\d{4}-\d{2}-\d{2}$/;
const FORMA_LOCAL_DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

function diasDelMes(anio: number, mes: number): number {
  if (mes === 2) {
    const bisiesto = (anio % 4 === 0 && anio % 100 !== 0) || anio % 400 === 0;
    return bisiesto ? 29 : 28;
  }
  const DIAS_DEL_MES = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  // El mes sale de una fecha con forma de calendario (1..12); un 0 guarda la
  // invalidez para un mes fuera de rango en vez de leer un índice inexistente.
  return DIAS_DEL_MES[mes - 1] ?? 0;
}

/**
 * Una fecha local `YYYY-MM-DD` que existe en el calendario. Sólo forma de
 * calendario: los DOS lados —cliente y servidor— la muestran y la reciben
 * como hora de pared sin zona.
 */
export function esFechaDeCalendario(valor: string): boolean {
  if (!FORMA_FECHA.test(valor)) {
    return false;
  }
  const anio = Number(valor.slice(0, 4));
  const mes = Number(valor.slice(5, 7));
  const dia = Number(valor.slice(8, 10));
  if (mes < 1 || mes > 12) {
    return false;
  }
  return dia >= 1 && dia <= diasDelMes(anio, mes);
}

/**
 * La hora de pared del pedido tiene la forma EXACTA `YYYY-MM-DDTHH:mm`:
 * sin `Z`, sin offset, sin segundos y con una fecha que existe. Cualquier
 * otra cosa es `400 INVALID_SCHEDULED_AT` en el servidor; acá el mismo
 * juicio le ahorra al formulario un envío garantizado a caer.
 */
/**
 * El campo de fecha SÓLO acepta la forma `AAAA-MM-DD`: se descarta todo lo
 * que no sea dígito y los guiones se ponen solos mientras se escribe. Así
 * el usuario no puede dejar una fecha con forma inválida en el campo — la
 * regla de calendario (mes 13, 30 de febrero) la sigue juzgando
 * `validarFechaYHora` al enviar, con SU mensaje junto al campo.
 */
export function filtrarFecha(bruta: string): string {
  const digitos = bruta.replace(/\D/g, '').slice(0, 8);
  if (digitos.length <= 4) return digitos;
  if (digitos.length <= 6) return `${digitos.slice(0, 4)}-${digitos.slice(4)}`;
  return `${digitos.slice(0, 4)}-${digitos.slice(4, 6)}-${digitos.slice(6)}`;
}

/**
 * El campo de hora SÓLO acepta la forma `HH:mm`: dígitos y los dos puntos
 * puestos solos. `validarFechaYHora` juzga el rango (hora ≤ 23, minuto ≤ 59)
 * al enviar.
 */
export function filtrarHora(bruta: string): string {
  const digitos = bruta.replace(/\D/g, '').slice(0, 4);
  if (digitos.length <= 2) return digitos;
  return `${digitos.slice(0, 2)}:${digitos.slice(2)}`;
}

export function validarFechaYHora(fechaBruta: string, horaBruta: string): string | null {
  const fecha = fechaBruta.trim();
  const hora = horaBruta.trim();
  if (!esFechaDeCalendario(fecha)) {
    return MENSAJE_FECHA_HORA_LOCAL;
  }
  if (!FORMA_LOCAL_DATE_TIME.test(`${fecha}T${hora}`)) {
    return MENSAJE_FECHA_HORA_LOCAL;
  }
  const horas = Number(hora.slice(0, 2));
  const minutos = Number(hora.slice(3, 5));
  if (horas > 23 || minutos > 59) {
    return MENSAJE_FECHA_HORA_LOCAL;
  }
  return null;
}

/** El día ISO-8601 de una fecha `YYYY-MM-DD`: 1 = lunes … 7 = domingo. */
export function diaDeLaSemanaISO(valor: string): number {
  const utc = Date.UTC(
    Number(valor.slice(0, 4)),
    Number(valor.slice(5, 7)) - 1,
    Number(valor.slice(8, 10)),
  );
  const diaUTC = new Date(utc).getUTCDay();
  return diaUTC === 0 ? 7 : diaUTC;
}

/** La fecha `YYYY-MM-DD` que queda `n` días de calendario después de otra. */
export function sumarDias(valor: string, dias: number): string {
  const utc = Date.UTC(
    Number(valor.slice(0, 4)),
    Number(valor.slice(5, 7)) - 1,
    Number(valor.slice(8, 10)),
  );
  const condicional = new Date(utc + dias * 24 * 60 * 60 * 1000);
  const numero = (parte: number, largo: number): string => String(parte).padStart(largo, '0');
  return `${condicional.getUTCFullYear()}-${numero(condicional.getUTCMonth() + 1, 2)}-${numero(
    condicional.getUTCDate(),
    2,
  )}`;
}

/** La fecha local de la PRIMERA ocurrencia de una serie `WEEKLY`: el primer día elegido desde el ancla. */
function primerDiaElegido(anclaje: string, dias: number[]): string {
  const anclajeISO = diaDeLaSemanaISO(anclaje);
  const salto = Math.min(...dias.map(dia => (dia === anclajeISO ? 0 : (dia - anclajeISO + 7) % 7)));
  return sumarDias(anclaje, salto);
}

/**
 * La regla de repetición normalizada con la MISMA forma del contrato: el
 * tipo con los días elegidos y exactamente UN fin (`endsAt` o
 * `maxOccurrences`). El ancla es la fecha del pedido y en `WEEKLY` la serie
 * arranca en el PRIMER día elegido a partir de ella — igual que en el
 * servidor (`activities-scheduler` §3).
 */
/**
 * Una regla de repetición ya validada: la serie lleva EXACTAMENTE UN fin —
 * `endsAt` (fecha de calendario) o `maxOccurrences` (tope), nunca los dos ni
 * ninguno. La uniún la hace exigible en el compilador, igual que en el
 * servidor (`activities-scheduler`).
 */
export type ReglaDeRepeticionLocal =
  | { tipo: 'daily' | 'weekly'; dias: number[]; endsAt: string }
  | { tipo: 'daily' | 'weekly'; dias: number[]; maxOccurrences: number };

/** Los días ISO 1..7, sin repetidos y en el orden en que se marcaron. */
export function normalizarDiasDeSemana(brutos: number[]): number[] | null {
  const vistas = new Set<number>();
  for (const bruto of brutos) {
    if (!Number.isInteger(bruto) || bruto < 1 || bruto > 7 || vistas.has(bruto)) {
      return null;
    }
    vistas.add(bruto);
  }
  return vistas.size === 0 ? null : [...vistas];
}

/**
 * Valida la regla de repetición con la MISMA regla del servidor ANTES de
 * enviar: falla con SU frase local (campo `repeat`, la misma para el 400
 * `INVALID_REPEAT`) y da la regla lista para viajar cuando todo cumple.
 */
export type ReglaValidada =
  | { ok: true; regla: ReglaDeRepeticionLocal }
  | { ok: false; mensaje: string };

export function validarReglaDeRepeticion(
  tipo: 'daily' | 'weekly',
  diasBrutos: number[],
  fechaFinBruta: string,
  topeBruto: string,
  anclaje: string,
): ReglaValidada {
  const dias = tipo === 'weekly' ? normalizarDiasDeSemana(diasBrutos) : [];
  if (tipo === 'weekly' && dias === null) {
    // Vacío, repetido, fuera de 1..7 o no entero: la MISMA regla de HU-014.
    return { ok: false, mensaje: MENSAJE_DIAS_DE_SERIE_LOCAL };
  }
  const diasElegidos: number[] = dias === null ? [] : dias;

  const fechaFin = fechaFinBruta.trim();
  const tope = topeBruto.trim();
  const conFechaFin = fechaFin !== '';
  const conTope = tope !== '';
  if (conFechaFin === conTope) {
    // Ninguno, o los dos: la regla del contrato exige EXACTAMENTE uno.
    return { ok: false, mensaje: MENSAJE_FIN_DE_SERIE_LOCAL };
  }

  const primeraFecha =
    tipo === 'weekly' ? primerDiaElegido(anclaje, diasElegidos) : anclaje;

  if (conFechaFin) {
    const diasDeSerie = diasEntre(primeraFecha, fechaFin);
    // El fin se lee INCLUSIVO (el día de la primera ocurrencia vale), con forma
    // de calendario, y no queda a más de 3 660 días de calendario de ella.
    if (
      Number.isNaN(diasDeSerie) ||
      diasDeSerie < 0 ||
      diasDeSerie > FIN_DE_SERIE_MAX_DIAS
    ) {
      return { ok: false, mensaje: MENSAJE_RANGO_DE_SERIE_LOCAL };
    }
    return { ok: true, regla: { tipo, dias: diasElegidos, endsAt: fechaFin } };
  }

  if (!/^\d+$/.test(tope)) {
    return { ok: false, mensaje: MENSAJE_RANGO_DE_SERIE_LOCAL };
  }
  const topeNumero = Number(tope);
  if (!Number.isInteger(topeNumero) || topeNumero < 1 || topeNumero > MAX_TOPE_DE_SERIE) {
    return { ok: false, mensaje: MENSAJE_RANGO_DE_SERIE_LOCAL };
  }
  return { ok: true, regla: { tipo, dias: diasElegidos, maxOccurrences: topeNumero } };
}

/** Los días de calendario de `origen` a `destino`: negativo si `destino` es anterior. */
export function diasEntre(origen: string, destino: string): number {
  if (!esFechaDeCalendario(origen) || !esFechaDeCalendario(destino)) {
    return Number.NaN;
  }
  const utcDe = (valor: string): number =>
    Date.UTC(
      Number(valor.slice(0, 4)),
      Number(valor.slice(5, 7)) - 1,
      Number(valor.slice(8, 10)),
    );
  return Math.round((utcDe(destino) - utcDe(origen)) / 24 / 60 / 60 / 1000);
}
