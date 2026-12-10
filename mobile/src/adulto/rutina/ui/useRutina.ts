import { useCallback, useEffect, useRef, useState } from 'react';
import type { Almacen } from '../../../compartido/almacen/almacen';
import { ErrorDelContrato, ErrorSinConexion } from '../../../compartido/http/errores';
import type { Actividad } from '../dominio/Actividad';
import { esRevocacionDeVinculo } from '../../desvinculacion/guardia';
import { guardarRutina, leerRutinaGuardada } from '../datos/almacenRutina';
import type { RepositorioRutina } from '../datos/repositorioRutina';

/** Los cuatro estados de RG-4, con el matiz de SN-13 en `desactualizada`. */
export type EstadoRutina =
  | { tipo: 'cargando' }
  | { tipo: 'lista'; dia: string; actividades: Actividad[]; desactualizada: boolean }
  | { tipo: 'vacio'; dia: string; desactualizada: boolean }
  | { tipo: 'error' };

export interface DependenciasRutina {
  repositorio: RepositorioRutina;
  almacen: Almacen;
  /**
   * Reloj INYECTADO (S8): la ventana de Deshacer no lee `Date.now()` por su
   * cuenta, así que el reloj es una decisión de quien compone la pantalla.
   */
  reloj?: () => number;
  /**
   * P16a (RF-16.1): un 401/sv (o `SENIOR_NOT_FOUND`) dice que el vínculo del
   * dispositivo murió en el servidor. El gancho NOTICIA al navegador — la
   * limpieza de la bóveda y el salto a P10 son DEL NAVEGADOR — y nada más:
   * RG-4 del estado de la rutina queda intacto.
   */
  alRevocar?: ((error: ErrorDelContrato) => void) | undefined;
}

/**
 * S2 / S8: la ventana de Deshacer es política DEL CLIENTE. El servidor no la
 * valida (acepta deshacer cualquier ocurrencia de hoy), la vencida no habla
 * con él y su duración vive en una sola constante nombrada.
 */
export const VENTANA_DESHACER_MS = 10_000;

function desdeElSobre(dia: string, actividades: Actividad[], desactualizada: boolean): EstadoRutina {
  return actividades.length === 0
    ? { tipo: 'vacio', dia, desactualizada }
    : { tipo: 'lista', dia, actividades, desactualizada };
}

/** SN-13: arranca con lo que haya en el almacén, sin esperar a la red. */
function estadoInicial(almacen: Almacen): EstadoRutina {
  const guardada = leerRutinaGuardada(almacen);
  return guardada === null
    ? { tipo: 'cargando' }
    : desdeElSobre(guardada.date, guardada.activities, true);
}

/** S6: la frase que se muestra viene del sobre del servidor; la genérica, de compartido. */
function fraseDeRechazo(error: unknown): string {
  if (error instanceof ErrorDelContrato || error instanceof ErrorSinConexion) {
    return error.message;
  }
  // Un error fuera de los dos tipos es «no es del contrato»: el mensaje
  // genérico de compartido/http/errores.
  return new ErrorSinConexion().message;
}

/** Sustituye la ocurrencia por la que devolvió el servidor (S3), sin reordenar. */
function conActividadReal(estado: EstadoRutina, actividad: Actividad): EstadoRutina {
  if (estado.tipo !== 'lista') {
    return estado;
  }
  let encontrada = false;
  const actividades = estado.actividades.map(actual =>
    actual.id === actividad.id ? ((encontrada = true), actividad) : actual,
  );
  return encontrada ? { ...estado, actividades } : estado;
}

export function useRutina({ repositorio, almacen, reloj = Date.now, alRevocar }: DependenciasRutina): {
  estado: EstadoRutina;
  recargar: () => void;
  /** S1: el toque marca en el instante, antes de que el PUT viaje. */
  confirmar: (actividadId: string) => void;
  /** S2: deshace dentro de la ventana; vencida, no manda nada (S8). */
  deshacer: (actividadId: string) => void;
  /**
   * S7: las marcas optimistas viven EN MEMORIA. `true` es «se pidió
   * confirmar» y `false` «se pidió deshacer», hasta que el servidor contesta;
   * con su respuesta la sobreescritura se retira y la verdad es la del campo
   * `completedAt`. Nada de esto pasa por el almacén.
   */
  sobreescrituras: ReadonlyMap<string, boolean>;
  /** S2/S8: id → expiración de la ventana de Deshacer, en epoch ms. */
  ventanas: ReadonlyMap<string, number>;
  /** S1/S6: la frase del último rechazo; nula mientras nada falló. */
  aviso: string | null;
} {
  const relojRef = useRef(reloj);
  relojRef.current = reloj;

  const [estado, setEstado] = useState<EstadoRutina>(() => estadoInicial(almacen));
  const [intento, setIntento] = useState(0);
  const [sobreescrituras, setSobreescrituras] = useState<ReadonlyMap<string, boolean>>(
    () => new Map(),
  );
  const [ventanas, setVentanas] = useState<ReadonlyMap<string, number>>(() => new Map());
  const [aviso, setAviso] = useState<string | null>(null);

  /** S9: los ids con una escritura en vuelo; nada dispara un segundo pedido. */
  const vuelosRef = useRef<Set<string>>(new Set());
  const vivoRef = useRef(true);
  useEffect(() => {
    vivoRef.current = true;
    return () => {
      vivoRef.current = false;
    };
  }, []);

  const recargar = useCallback(() => {
    setIntento(previo => previo + 1);
  }, []);

  useEffect(() => {
    let vigente = true;

    const cargar = async (): Promise<void> => {
      try {
        const respuesta = await repositorio.obtenerDelDia();
        if (!vigente) {
          return;
        }
        guardarRutina(almacen, respuesta);
        setEstado(desdeElSobre(respuesta.date, respuesta.activities, false));
      } catch (error) {
        if (!vigente) {
          return;
        }
        // P16a: si el sobre dice vínculo muerto, el navegador se entera ANTES
        // de que RG-4 pinte su salida — la transición a P10 se arma una vez.
        if (esRevocacionDeVinculo(error)) {
          alRevocar?.(error);
        }
        // Con copia local se sigue mostrando la rutina (SN-13); sin copia, hay
        // un solo error y una sola salida.
        setEstado(previo =>
          previo.tipo === 'lista' || previo.tipo === 'vacio'
            ? { ...previo, desactualizada: true }
            : { tipo: 'error' },
        );
      }
    };

    cargar();

    return () => {
      vigente = false;
    };
  }, [almacen, repositorio, intento, alRevocar]);

  /**
   * La expiración de la ventana (S8) es una poda de interfaz: quita el control
   * y nada más. No reintenta, no deshace y no habla con el servidor.
   */
  useEffect(() => {
    if (ventanas.size === 0) {
      return;
    }
    let restante = Infinity;
    ventanas.forEach(expiraEn => {
      restante = Math.min(restante, expiraEn - relojRef.current());
    });
    const temporizador = setTimeout(
      () => {
        if (!vivoRef.current) {
          return;
        }
        const ahora = relojRef.current();
        setVentanas(previa => {
          const vigentes = new Map<string, number>();
          previa.forEach((expiraEn, id) => {
            if (expiraEn > ahora) {
              vigentes.set(id, expiraEn);
            }
          });
          return vigentes;
        });
      },
      Math.max(0, restante + 1),
    );
    return () => {
      clearTimeout(temporizador);
    };
  }, [ventanas]);

  const confirmar = useCallback(
    (actividadId: string) => {
      // S9: mientras un pedido de esta ocurrencia está en vuelo, no hay doble toque.
      if (vuelosRef.current.has(actividadId)) {
        return;
      }
      vuelosRef.current.add(actividadId);
      setAviso(null);
      // S1: optimista en memoria, antes de que el PUT salga.
      setSobreescrituras(previa => new Map(previa).set(actividadId, true));
      setVentanas(previa =>
        new Map(previa).set(actividadId, relojRef.current() + VENTANA_DESHACER_MS),
      );

      repositorio
        .confirmarCumplimiento(actividadId)
        .then(actividad => {
          if (!vivoRef.current) {
            return;
          }
          vuelosRef.current.delete(actividadId);
          setSobreescrituras(previa => {
            const retirada = new Map(previa);
            retirada.delete(actividadId);
            return retirada;
          });
          // S3: la verdad del servidor entra al estado, con su `completedAt`.
          setEstado(previo => conActividadReal(previo, actividad));
        })
        .catch((error: unknown) => {
          if (!vivoRef.current) {
            return;
          }
          vuelosRef.current.delete(actividadId);
          // S1: un rechazo revierte solo; nada queda mintiendo.
          setSobreescrituras(previa => {
            const retirada = new Map(previa);
            retirada.delete(actividadId);
            return retirada;
          });
          setVentanas(previa => {
            const quedan = new Map(previa);
            quedan.delete(actividadId);
            return quedan;
          });
          // P16a: la escritura con la sesión muerta también notica la
          // desvinculación — una sola transición, COLA RETENIDA (S11 de P14).
          if (esRevocacionDeVinculo(error)) {
            alRevocar?.(error);
          }
          // S6: la frase del sobre, no una inventada.
          setAviso(fraseDeRechazo(error));
        });
    },
    [repositorio, alRevocar],
  );

  const deshacer = useCallback(
    (actividadId: string) => {
      if (vuelosRef.current.has(actividadId)) {
        return; // S9: no hay segundo pedido del mismo sub-recurso.
      }
      // S8: sin ventana abierta el control ya no existe: nada viaja.
      if (!ventanas.has(actividadId)) {
        return;
      }
      vuelosRef.current.add(actividadId);
      setAviso(null);
      setVentanas(previa => {
        const cerrada = new Map(previa);
        cerrada.delete(actividadId);
        return cerrada;
      });
      setSobreescrituras(previa => new Map(previa).set(actividadId, false));

      repositorio
        .deshacerCumplimiento(actividadId)
        .then(actividad => {
          if (!vivoRef.current) {
            return;
          }
          vuelosRef.current.delete(actividadId);
          setSobreescrituras(previa => {
            const retirada = new Map(previa);
            retirada.delete(actividadId);
            return retirada;
          });
          setEstado(previo => conActividadReal(previo, actividad));
        })
        .catch((error: unknown) => {
          if (!vivoRef.current) {
            return;
          }
          vuelosRef.current.delete(actividadId);
          // El deshacer falló: la marca del servidor vuelve a verse (S1).
          setSobreescrituras(previa => {
            const retirada = new Map(previa);
            retirada.delete(actividadId);
            return retirada;
          });
          // P16a: igual que la confirmación, el deshacer con la sesión muerta
          // avisa al navegador una sola vez.
          if (esRevocacionDeVinculo(error)) {
            alRevocar?.(error);
          }
          setAviso(fraseDeRechazo(error));
        });
    },
    [repositorio, ventanas, alRevocar],
  );

  return {
    estado,
    recargar,
    confirmar,
    deshacer,
    sobreescrituras,
    ventanas,
    aviso,
  };
}
