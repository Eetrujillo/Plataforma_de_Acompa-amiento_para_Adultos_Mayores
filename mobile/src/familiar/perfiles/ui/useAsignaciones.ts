import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AsignacionCuidador,
  CuidadorVinculado,
  FalloRed,
  PuertoRedCuidadores,
} from '../../red/datos/puertoRedCuidadores';

/**
 * Gancho de las asignaciones de UN adulto mayor (T7 · S4/S5/S6 del
 * `odd/tasks/rol-cuidador.md`). La regla es la del panel: TODO lo que se
 * muestra lo contesta el servidor — la carga lee las DOS listas (asignados
 * del perfil y cuidadores vinculados de mi red), los candidatos son los
 * vinculados que NO están asignados y ninguna acción agrega ni quita nada a
 * mano: cada una recarga del servidor. El puerto NUNCA lanza (RG-2), así
 * que los fallos llegan como `FalloRed` por `error.code` y el mensaje que
 * se muestra es el del contrato; lo que la UI distingue por su cuenta es el
 * 409 ASSIGNMENT_ALREADY_ACTIVE (aviso fijo + reintento de la lectura), el
 * NOT_FOUND genérico de «no está en tu red» y el SIN_CONEXION del
 * transporte. Un 401 sube como `OTRO_ERROR` con código `UNAUTHORIZED` y
 * avisa al navegador (S12): nada de una pantalla que mienta.
 */

/** El mensaje genérico del contrato para el NOT_FOUND (RG-2): «no está en tu red». */
const MENSAJE_NO_EN_RED = 'El cuidador no está en tu red.';
const MENSAJE_SIN_CONEXION = 'sin conexión';
const MENSAJE_FALLA = 'No se pudo completar con el servidor.';

/** Aviso fijo del 409: no es un error, es el reintento de la lectura que lo confirma. */
export type AvisoAsignaciones = 'yaActivo';

export type EstadoAsignaciones =
  | { tipo: 'cargando' }
  | {
      tipo: 'exito';
      /** La administración del familiar: cada asignación con SU interruptor. */
      asignados: AsignacionCuidador[];
      /** Cuidadores vinculados de mi red que todavía NO están asignados. */
      candidatos: CuidadorVinculado[];
      aviso?: AvisoAsignaciones;
    }
  | { tipo: 'error'; mensaje: string }
  | { tipo: 'sesionVencida' };

/** La operación en vuelo, con SU fila: nada de doble envío en el mismo renglón. */
export type OperacionAsignaciones =
  | { tipo: 'asignar'; caregiverId: string }
  | { tipo: 'confianza'; caregiverId: string }
  | { tipo: 'desasignar'; caregiverId: string };

export interface PuertosAsignaciones {
  /** El adulto mayor cuya administración de cuidadores se lee y se escribe. */
  seniorId: string;
  /** T3: el puerto de la red de cuidadores, inyectado; los tests no tocan axios. */
  red: PuertoRedCuidadores;
  /** S12: el navegador limpia la bóveda y vuelve al login. */
  alSesionVencida(): void | Promise<void>;
}

export function useAsignaciones(puertos: PuertosAsignaciones): {
  estado: EstadoAsignaciones;
  /** La fila que tiene una operación en vuelo, o null si ninguna. */
  enVuelo: OperacionAsignaciones | null;
  /** La única salida del error: volver a preguntarle las dos listas al servidor. */
  recargar(): void;
  /** S4: la asignación es explícita y por perfil. */
  asignar(caregiverId: string): void;
  /** S6: el interruptor es por (cuidador × adulto mayor). */
  cambiarConfianza(caregiverId: string, trusted: boolean): void;
  /** S5: desasignar; el servidor reparte lo pendiente, no el cliente. */
  desasignar(caregiverId: string): void;
} {
  const { seniorId, red } = puertos;
  const [estado, setEstado] = useState<EstadoAsignaciones>({ tipo: 'cargando' });
  const [operacion, setOperacion] = useState<OperacionAsignaciones | null>(null);
  const vivo = useRef(true);
  const enVuelo = useRef(false);
  // El aviso del navegador va en ref: la pantalla puede pasarlo o no, y una
  // función nueva en cada render no debe re-disparar la carga.
  const salidaVencida = useRef(puertos.alSesionVencida);

  useEffect(() => {
    salidaVencida.current = puertos.alSesionVencida;
  });

  useEffect(() => {
    return () => {
      vivo.current = false;
    };
  }, []);

  const cargar = useCallback(
    async (aviso?: AvisoAsignaciones): Promise<void> => {
      if (enVuelo.current) {
        return;
      }
      enVuelo.current = true;
      setEstado({ tipo: 'cargando' });
      try {
        const [asignaciones, vinculados] = await Promise.all([
          red.listarAsignacionesDelPerfil(seniorId),
          red.listarCuidadoresVinculados(),
        ]);
        if (!vivo.current) {
          return;
        }
        if (asignaciones.clase !== 'EXITO') {
          setEstado(estadoDeFallo(asignaciones, salidaVencida.current));
          return;
        }
        if (vinculados.clase !== 'EXITO') {
          setEstado(estadoDeFallo(vinculados, salidaVencida.current));
          return;
        }
        const asignados = asignaciones.datos;
        const yaAsignados = new Set(asignados.map(entrada => entrada.caregiverId));
        setEstado({
          tipo: 'exito',
          asignados,
          candidatos: vinculados.datos.filter(candidato => !yaAsignados.has(candidato.caregiverId)),
          ...(aviso === undefined ? {} : { aviso }),
        });
      } catch {
        // Defensa: el puerto promete no lanzar; si algo escapa, es el transporte.
        if (vivo.current) {
          setEstado({ tipo: 'error', mensaje: MENSAJE_SIN_CONEXION });
        }
      } finally {
        enVuelo.current = false;
      }
    },
    [seniorId, red],
  );

  useEffect(() => {
    cargar();
  }, [cargar]);

  const asignar = useCallback(
    async (caregiverId: string): Promise<void> => {
      if (enVuelo.current) {
        return;
      }
      enVuelo.current = true;
      setOperacion({ tipo: 'asignar', caregiverId });
      try {
        const resultado = await red.asignarCuidador(seniorId, caregiverId);
        enVuelo.current = false;
        setOperacion(null);
        if (resultado.clase === 'EXITO') {
          // El 201 ya escribió: las dos listas vuelven DEL SERVIDOR.
          await cargar();
        } else if (resultado.clase === 'ASSIGNMENT_ALREADY_ACTIVE') {
          // No es un error que la pantalla mienta: reintenta la lectura y lo cuenta.
          await cargar('yaActivo');
        } else if (vivo.current) {
          setEstado(estadoDeFallo(resultado, salidaVencida.current));
        }
      } catch {
        enVuelo.current = false;
        setOperacion(null);
        if (vivo.current) {
          setEstado({ tipo: 'error', mensaje: MENSAJE_SIN_CONEXION });
        }
      }
    },
    [seniorId, red, cargar],
  );

  const cambiarConfianza = useCallback(
    async (caregiverId: string, trusted: boolean): Promise<void> => {
      if (enVuelo.current) {
        return;
      }
      enVuelo.current = true;
      setOperacion({ tipo: 'confianza', caregiverId });
      try {
        const resultado = await red.cambiarConfianza(seniorId, caregiverId, trusted);
        enVuelo.current = false;
        setOperacion(null);
        if (resultado.clase === 'EXITO') {
          // El servidor decidió; la pantalla muestra SU estado, nunca el local.
          await cargar();
        } else if (vivo.current) {
          setEstado(estadoDeFallo(resultado, salidaVencida.current));
        }
      } catch {
        enVuelo.current = false;
        setOperacion(null);
        if (vivo.current) {
          setEstado({ tipo: 'error', mensaje: MENSAJE_SIN_CONEXION });
        }
      }
    },
    [seniorId, red, cargar],
  );

  const desasignar = useCallback(
    async (caregiverId: string): Promise<void> => {
      if (enVuelo.current) {
        return;
      }
      enVuelo.current = true;
      setOperacion({ tipo: 'desasignar', caregiverId });
      try {
        const resultado = await red.desasignarCuidador(seniorId, caregiverId);
        enVuelo.current = false;
        setOperacion(null);
        if (resultado.clase === 'EXITO') {
          // S5 lo decide el servidor: las APPROVED se mantienen y las
          // pendientes vuelven al familiar. La lista nueva lo muestra.
          await cargar();
        } else if (vivo.current) {
          setEstado(estadoDeFallo(resultado, salidaVencida.current));
        }
      } catch {
        enVuelo.current = false;
        setOperacion(null);
        if (vivo.current) {
          setEstado({ tipo: 'error', mensaje: MENSAJE_SIN_CONEXION });
        }
      }
    },
    [seniorId, red, cargar],
  );

  return {
    estado,
    enVuelo: operacion,
    recargar: cargar,
    asignar,
    cambiarConfianza,
    desasignar,
  };
}

function estadoDeFallo(
  fallo: FalloRed,
  salidaVencida: () => void | Promise<void>,
): EstadoAsignaciones {
  switch (fallo.clase) {
    case 'NOT_FOUND':
      return { tipo: 'error', mensaje: MENSAJE_NO_EN_RED };
    case 'SIN_CONEXION':
      return { tipo: 'error', mensaje: MENSAJE_SIN_CONEXION };
    case 'OTRO_ERROR':
      if (fallo.codigo === 'UNAUTHORIZED') {
        // S12: el navegador cierra la sesión; acá no se dibuja nada que mienta.
        salidaVencida();
        return { tipo: 'sesionVencida' };
      }
      // RG-2: el mensaje es el del sobre (SENIOR_NOT_FOUND, 500, lo que venga).
      return { tipo: 'error', mensaje: fallo.mensaje };
    default:
      return { tipo: 'error', mensaje: MENSAJE_FALLA };
  }
}
