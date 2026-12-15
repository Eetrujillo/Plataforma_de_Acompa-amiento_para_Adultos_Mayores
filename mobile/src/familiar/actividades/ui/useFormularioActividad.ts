import { useCallback, useRef, useState } from 'react';
import { ErrorDelContrato, ErrorSinConexion } from '../../../compartido/http/errores';
import type {
  Actividad,
  CuerpoDeCreacion,
  CuerpoDeEdicion,
  RepeatDeActividad,
  SobreDeActividad,
} from '../datos/puertoActividades';
import { fechaDePared, horaDePared } from '../dominio/hora';
import {
  MENSAJE_SIN_CAMBIOS,
  filtrarFecha,
  filtrarHora,
  normalizarTitulo,
  validarFechaYHora,
  validarReglaDeRepeticion,
  validarTitulo,
  type CampoActividad,
  type ReglaDeRepeticionLocal,
} from '../dominio/validar';

/**
 * Gancho del formulario de actividades (P17a crear · HU-013/HU-014, P17b
 * editar · HU-015). La fecha y hora que se escriben son hora de PARED sin
 * zona — la del adulto mayor la resuelve el servidor (RG-5). La validación
 * LOCAL usa la MISMA regla del contrato (el cliente ayuda, el servidor
 * decide: un 400 del contrato manda) y nace PENDING_APPROVAL — el
 * formulario lo dice, no lo esconde. El PATCH es parcial: un campo que no
 * se tocó no viaja, y un cuerpo sin cambios no se envía.
 */

export type EstadoFormulario =
  | { tipo: 'escribiendo' }
  | { tipo: 'enviando' }
  | { tipo: 'exito'; sobre: SobreDeActividad }
  | { tipo: 'error'; mensaje: string; campo: CampoActividad | null }
  | { tipo: 'sesionVencida' };

/** En crear sólo las tres reglas; en editar además «sin cambiar». */
export type OpcionesDeRepeticion = 'sin-cambio' | 'once' | 'daily' | 'weekly';

export interface FormularioActividad {
  titulo: string;
  /** Hora de PARED sin zona: `YYYY-MM-DD` y `HH:mm` separados. */
  fecha: string;
  hora: string;
  repeticion: OpcionesDeRepeticion;
  /** Días ISO 1..7 marcados para la serie `WEEKLY`. */
  dias: number[];
  /** Los dos candidatos al fin: EXACTAMENTE uno (la regla del contrato). */
  fechaFin: string;
  tope: string;
}

export type PuertosFormularioActividad =
  | {
      modo: 'crear';
      seniorId: string;
      /** La firma del adaptador: el identificador del adulto mayor primero. */
      crear(seniorId: string, cuerpo: CuerpoDeCreacion): Promise<SobreDeActividad>;
      /** S5: el 201 avisa; el navegador vuelve a la lista y RECARGA. */
      alGuardado(sobre: SobreDeActividad): void | Promise<void>;
      /** S12: el navegador limpia la bóveda del cuidador y vuelve al login. */
      alSesionVencida(): void | Promise<void>;
    }
  | {
      modo: 'editar';
      seniorId: string;
      /** La actividad que se abre: su pared prefiere la fecha y la hora. */
      actividad: Actividad;
      editar(
        seniorId: string,
        activityId: string,
        parche: CuerpoDeEdicion,
      ): Promise<SobreDeActividad>;
      alGuardado(sobre: SobreDeActividad): void | Promise<void>;
      alSesionVencida(): void | Promise<void>;
    };

export function useFormularioActividad(puertos: PuertosFormularioActividad): {
  estado: EstadoFormulario;
  formulario: FormularioActividad;
  alCambiarTitulo(valor: string): void;
  alCambiarFecha(valor: string): void;
  alCambiarHora(valor: string): void;
  alElegirRepeticion(opcion: OpcionesDeRepeticion): void;
  alTocarDia(dia: number): void;
  alCambiarFechaFin(valor: string): void;
  alCambiarTope(valor: string): void;
  enviar(): Promise<void>;
} {
  const inicial = formularioInicial(puertos);
  const [estado, setEstado] = useState<EstadoFormulario>({ tipo: 'escribiendo' });
  const [formulario, setFormulario] = useState<FormularioActividad>(inicial);
  const enVuelo = useRef(false);

  const alCambiarTitulo = useCallback((valor: string): void => {
    setFormulario(prev => ({ ...prev, titulo: valor }));
  }, []);

  const alCambiarFecha = useCallback((valor: string): void => {
    setFormulario(prev => ({ ...prev, fecha: filtrarFecha(valor) }));
  }, []);

  const alCambiarHora = useCallback((valor: string): void => {
    setFormulario(prev => ({ ...prev, hora: filtrarHora(valor) }));
  }, []);

  const alElegirRepeticion = useCallback((opcion: OpcionesDeRepeticion): void => {
    setFormulario(prev => ({ ...prev, repeticion: opcion }));
  }, []);

  const alTocarDia = useCallback((dia: number): void => {
    setFormulario(prev => {
      const dias = prev.dias.includes(dia) ? prev.dias.filter(visto => visto !== dia) : [...prev.dias, dia];
      return { ...prev, dias };
    });
  }, []);

  const alCambiarFechaFin = useCallback((valor: string): void => {
    setFormulario(prev => ({ ...prev, fechaFin: filtrarFecha(valor) }));
  }, []);

  const alCambiarTope = useCallback((valor: string): void => {
    setFormulario(prev => ({ ...prev, tope: valor }));
  }, []);

  const enviar = useCallback(async (): Promise<void> => {
    if (enVuelo.current) {
      return;
    }
    enVuelo.current = true;
    setEstado({ tipo: 'enviando' });
    try {
      if (puertos.modo === 'crear') {
        const cuerpo = cuerpoDeCreacion(formulario);
        if ('fallo' in cuerpo) {
          setEstado({ tipo: 'error', mensaje: cuerpo.fallo.mensaje, campo: cuerpo.fallo.campo });
          enVuelo.current = false;
          return;
        }
        const sobre = await puertos.crear(puertos.seniorId, cuerpo.cuerpo);
        enVuelo.current = false;
        setEstado({ tipo: 'exito', sobre });
        // El navegador decide el regreso; la lista recarga contra el servidor.
        puertos.alGuardado(sobre);
        return;
      }
      const parche = parcheDeEdicion(formulario, puertos.actividad);
      if ('fallo' in parche) {
        setEstado({ tipo: 'error', mensaje: parche.fallo.mensaje, campo: parche.fallo.campo });
        enVuelo.current = false;
        return;
      }
      if (parche.parche === null) {
        // Un PATCH vacío es un 400 garantizado; el formulario lo avisa ANTES.
        setEstado({ tipo: 'error', mensaje: MENSAJE_SIN_CAMBIOS, campo: null });
        enVuelo.current = false;
        return;
      }
      const sobreEditado = await puertos.editar(
        puertos.seniorId,
        puertos.actividad.id,
        parche.parche,
      );
      enVuelo.current = false;
      setEstado({ tipo: 'exito', sobre: sobreEditado });
      puertos.alGuardado(sobreEditado);
      return;
    } catch (error) {
      enVuelo.current = false;
      if (error instanceof ErrorDelContrato) {
        if (error.estado === 401) {
          // S12: nada guardado, el navegador cierra la sesión.
          setEstado({ tipo: 'sesionVencida' });
          puertos.alSesionVencida();
          return;
        }
        // RG-2: SU mensaje, junto al campo que el contrato señala.
        setEstado({
          tipo: 'error',
          mensaje: error.message,
          campo: campoDeError(error.campo),
        });
        return;
      }
      setEstado({
        tipo: 'error',
        mensaje: error instanceof ErrorSinConexion ? error.message : 'sin conexión',
        campo: null,
      });
    }
    // El formulario entra por los puertos; se reconstruye en cada tipeo y en
    // cada cambio de puerto, así el cuerpo del envío siempre es el actual.
  }, [formulario, puertos]);

  return {
    estado,
    formulario,
    alCambiarTitulo,
    alCambiarFecha,
    alCambiarHora,
    alElegirRepeticion,
    alTocarDia,
    alCambiarFechaFin,
    alCambiarTope,
    enviar,
  };
}

interface FalloDeFormulario {
  mensaje: string;
  campo: CampoActividad;
}

type CuerpoOAviso = { cuerpo: CuerpoDeCreacion } | { fallo: FalloDeFormulario };

function cuerpoDeCreacion(
  formulario: FormularioActividad,
): CuerpoOAviso {
  const fallaTitulo = validarTitulo(formulario.titulo);
  if (fallaTitulo !== null) {
    return { fallo: { mensaje: fallaTitulo, campo: 'title' } };
  }
  const fallaFecha = validarFechaYHora(formulario.fecha, formulario.hora);
  if (fallaFecha !== null) {
    return { fallo: { mensaje: fallaFecha, campo: 'localDateTime' } };
  }
  const localDateTime = `${formulario.fecha.trim()}T${formulario.hora.trim()}`;

  if (formulario.repeticion === 'once') {
    // Una sola vez: sin `repeat` en el cuerpo — el sobre de HU-013 byte a byte.
    return { cuerpo: { title: normalizarTitulo(formulario.titulo), localDateTime } };
  }

  const regla = validarReglaDeRepeticion(
    formulario.repeticion === 'daily' ? 'daily' : 'weekly',
    formulario.dias,
    formulario.fechaFin,
    formulario.tope,
    formulario.fecha.trim(),
  );
  if (!regla.ok) {
    return { fallo: { mensaje: regla.mensaje, campo: 'repeat' } };
  }
  return { cuerpo: { title: normalizarTitulo(formulario.titulo), localDateTime, repeat: reglaDe(regla.regla) } };
}

type ParcheOAviso = { parche: CuerpoDeEdicion | null } | { fallo: FalloDeFormulario };

/**
 * El PATCH es PARCIAL: un campo que no se tocó no viaja; ninguno tocado es
 * `null` para que el formulario avise antes de mandar un 400 garantizado.
 * La validación local corre sólo sobre lo que viaja (el 400 del contrato
 * manda siempre).
 */
function parcheDeEdicion(
  formulario: FormularioActividad,
  actividad: Actividad,
): ParcheOAviso {
  const parche: CuerpoDeEdicion = {};

  const tituloNormalizado = normalizarTitulo(formulario.titulo);
  if (tituloNormalizado !== actividad.title) {
    const fallaTitulo = validarTitulo(formulario.titulo);
    if (fallaTitulo !== null) {
      return { fallo: { mensaje: fallaTitulo, campo: 'title' } };
    }
    parche.title = tituloNormalizado;
  }

  const localDateTime = `${formulario.fecha.trim()}T${formulario.hora.trim()}`;
  const pared = horaDePared(actividad.scheduledAt, actividad.timezone);
  if (localDateTime !== `${pared.slice(0, 10)}T${pared.slice(11)}`) {
    const fallaFecha = validarFechaYHora(formulario.fecha, formulario.hora);
    if (fallaFecha !== null) {
      return { fallo: { mensaje: fallaFecha, campo: 'localDateTime' } };
    }
    parche.localDateTime = localDateTime;
  }

  if (formulario.repeticion !== 'sin-cambio') {
    if (formulario.repeticion === 'once') {
      parche.repeat = { type: 'ONCE' };
    } else {
      const regla = validarReglaDeRepeticion(
        formulario.repeticion,
        formulario.dias,
        formulario.fechaFin,
        formulario.tope,
        formulario.fecha.trim(),
      );
      if (!regla.ok) {
        return { fallo: { mensaje: regla.mensaje, campo: 'repeat' } };
      }
      parche.repeat = reglaDe(regla.regla);
    }
  }

  return { parche: Object.keys(parche).length === 0 ? null : parche };
}

function reglaDe(regla: ReglaDeRepeticionLocal): RepeatDeActividad {
  if ('endsAt' in regla) {
    return regla.tipo === 'daily'
      ? { type: 'DAILY', endsAt: regla.endsAt }
      : { type: 'WEEKLY', daysOfWeek: regla.dias, endsAt: regla.endsAt };
  }
  return regla.tipo === 'daily'
    ? { type: 'DAILY', maxOccurrences: regla.maxOccurrences }
    : { type: 'WEEKLY', daysOfWeek: regla.dias, maxOccurrences: regla.maxOccurrences };
}

/** Sólo los tres campos del contrato van a su desde sobre; nada más. */
function campoDeError(campo: string | undefined): CampoActividad | null {
  if (campo === 'title' || campo === 'localDateTime' || campo === 'repeat') {
    return campo;
  }
  return null;
}

function formularioInicial(puertos: PuertosFormularioActividad): FormularioActividad {
  if (puertos.modo === 'editar') {
    // La pared del snapshot: fecha y hora que guardó el SERVIDOR al crear
    // (RG-5), nunca la que calcula el teléfono. La repetición sin cambiar:
    // la regla de la serie no viaja en el JSON y un PATCH parcial la deja.
    const pared = horaDePared(puertos.actividad.scheduledAt, puertos.actividad.timezone);
    return {
      titulo: puertos.actividad.title,
      fecha: fechaDePared(pared),
      hora: pared.slice(11, 16),
      repeticion: 'sin-cambio',
      dias: [],
      fechaFin: '',
      tope: '',
    };
  }
  return {
    titulo: '',
    fecha: '',
    hora: '',
    repeticion: 'once',
    dias: [],
    fechaFin: '',
    tope: '',
  };
}
