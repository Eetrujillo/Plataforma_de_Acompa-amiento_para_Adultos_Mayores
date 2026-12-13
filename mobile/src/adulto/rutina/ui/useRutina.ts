import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import type { Almacen } from '../../../compartido/almacen/almacen';
import { ErrorDelContrato, ErrorSinConexion } from '../../../compartido/http/errores';
import type { Actividad } from '../dominio/Actividad';
import { esRevocacionDeVinculo } from '../../desvinculacion/guardia';
import { guardarRutina, leerRutinaGuardada } from '../datos/almacenRutina';
import type { RepositorioRutina } from '../datos/repositorioRutina';
import {
  encolarConfirmacion,
  leerColaConfirmaciones,
  retirarConfirmacionesDeActividad,
  retirarPrimeraConfirmacion,
} from '../datos/colaConfirmaciones';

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
  /** Timer explícito e inyectable (patrón de `useSos`): ninguna prueba espera tiempo real. */
  programar?: Programador;
  /** Volver al primer plano, inyectable: por defecto el `AppState` de RN. */
  suscribirPrimerPlano?: SuscriptorPrimerPlano;
}

/**
 * S2 / S8: la ventana de Deshacer es política DEL CLIENTE. El servidor no la
 * valida (acepta deshacer cualquier ocurrencia de hoy), la vencida no habla
 * con él y su duración vive en una sola constante nombrada.
 */
export const VENTANA_DESHACER_MS = 10_000;

/**
 * S2 (HU-029): la política del cliente para el reintento de la cola de
 * confirmaciones. Fija, como en el SOS: sin dependencia de red que anuncie
 * la reconexión, se reintenta cada 15 s hasta que el servidor conteste.
 */
export const INTERVALO_REINTENTO_SYNC_MS = 15_000;

/** Firma del timer inyectable (patrón de `useSos`): agenda y devuelve cómo cancelar. */
export type Programador = (ejecutar: () => void, ms: number) => () => void;

function agendarConTimeout(ejecutar: () => void, ms: number): () => void {
  const id = setTimeout(ejecutar, ms);
  return () => clearTimeout(id);
}

/**
 * S2: la suscripción al primer plano, inyectable. Por defecto es el
 * `AppState` de react-native: cada vez que la app vuelve a estar activa se
 * corre el listener — el reintento decide si hay algo que mandar.
 */
type SuscriptorPrimerPlano = (listener: () => void) => () => void;

function suscribirConAppState(listener: () => void): () => void {
  const suscripcion = AppState.addEventListener('change', estado => {
    if (estado === 'active') {
      listener();
    }
  });
  return () => suscripcion.remove();
}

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

export function useRutina({
  repositorio,
  almacen,
  reloj = Date.now,
  alRevocar,
  programar = agendarConTimeout,
  suscribirPrimerPlano = suscribirConAppState,
}: DependenciasRutina): {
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
  const programarRef = useRef(programar);
  const suscribirRef = useRef(suscribirPrimerPlano);
  relojRef.current = reloj;
  programarRef.current = programar;
  suscribirRef.current = suscribirPrimerPlano;

  const [estado, setEstado] = useState<EstadoRutina>(() => estadoInicial(almacen));
  const [intento, setIntento] = useState(0);
  const [sobreescrituras, setSobreescrituras] = useState<ReadonlyMap<string, boolean>>(
    () => new Map(),
  );
  const [ventanas, setVentanas] = useState<ReadonlyMap<string, number>>(() => new Map());
  const [aviso, setAviso] = useState<string | null>(null);

  /** S9: los ids con una escritura en vuelo; nada dispara un segundo pedido. */
  const vuelosRef = useRef<Set<string>>(new Set());
  /** S2: single-flight del reenvío de la cola, como en `useSos`. */
  const mandandoPendientesRef = useRef(false);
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
   * S2: el reenvío de la cola de confirmaciones. Toma la PRIMERA (FIFO, como
   * la cola del SOS) y la manda con SU toque (S3), no con el reloj del
   * reintento. La respuesta del contrato la retira y entra la verdad del
   * servidor; sin red nada se descarta (S1); un rechazo del contrato retira
   * las pendientes de ESA actividad — el toque no puede aterrizar.
   */
  const enviarPendientes = useCallback(() => {
    if (!vivoRef.current || mandandoPendientesRef.current) {
      return;
    }
    const primera = leerColaConfirmaciones(almacen)[0];
    if (primera === undefined) {
      return;
    }
    mandandoPendientesRef.current = true;
    repositorio
      .confirmarCumplimiento(primera.activityId, primera.completedAt)
      .then(actividad => {
        mandandoPendientesRef.current = false;
        if (!vivoRef.current) {
          return;
        }
        retirarPrimeraConfirmacion(almacen);
        setSobreescrituras(previa => {
          const retirada = new Map(previa);
          retirada.delete(primera.activityId);
          return retirada;
        });
        // S3: la verdad del servidor entra al estado, con su `completedAt`.
        setEstado(previo => conActividadReal(previo, actividad));
        if (leerColaConfirmaciones(almacen).length > 0) {
          programarRef.current(enviarPendientes, INTERVALO_REINTENTO_SYNC_MS);
        }
      })
      .catch((error: unknown) => {
        mandandoPendientesRef.current = false;
        if (!vivoRef.current) {
          return;
        }
        if (error instanceof ErrorSinConexion) {
          // S1/S8: fracasar no descarta nada; reintento cada 15 s.
          programarRef.current(enviarPendientes, INTERVALO_REINTENTO_SYNC_MS);
          return;
        }
        // El contrato rechazó el toque: no puede aterrizar jamás. Las
        // pendientes de ESA actividad salen, la marca y la ventana se
        // revierten y la frase del sobre se dice.
        retirarConfirmacionesDeActividad(almacen, primera.activityId);
        setSobreescrituras(previa => {
          const retirada = new Map(previa);
          retirada.delete(primera.activityId);
          return retirada;
        });
        setVentanas(previa => {
          const cerrada = new Map(previa);
          cerrada.delete(primera.activityId);
          return cerrada;
        });
        setAviso(fraseDeRechazo(error));
        // P16a: la escritura con la sesión muerta también notica la
        // desvinculación — una sola transición.
        if (esRevocacionDeVinculo(error)) {
          alRevocar?.(error);
        }
        if (leerColaConfirmaciones(almacen).length > 0) {
          programarRef.current(enviarPendientes, INTERVALO_REINTENTO_SYNC_MS);
        }
      });
  }, [almacen, repositorio, alRevocar]);

  /**
   * S2: arranque y primer plano. Lo que quedó en cola de una sesión anterior
   * sale al montar, y al volver a la app también. Limpieza en el unmount:
   * nada vivo post-desmonte y las cancelaciones del timer y del listener.
   */
  useEffect(() => {
    vivoRef.current = true;

    const arrancarSiHayPendientes = (): void => {
      if (!vivoRef.current) {
        return;
      }
      if (leerColaConfirmaciones(almacen).length > 0) {
        enviarPendientes();
      }
    };

    const cancelarArranque = programarRef.current(arrancarSiHayPendientes, 0);
    const dejarDeObservar = suscribirRef.current(arrancarSiHayPendientes);

    return () => {
      vivoRef.current = false;
      cancelarArranque();
      dejarDeObservar();
    };
  }, [almacen, enviarPendientes]);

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
      // S3: el toque se captura UNA vez al presionar, con el reloj inyectado;
      // los reintentos reusan esta marca, jamás la de su propio reloj.
      const toque = new Date(relojRef.current()).toISOString();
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
          if (error instanceof ErrorSinConexion) {
            // S1 (HU-029): sin red la marca queda — el adulto ya lo hizo —,
            // la ventana de Deshacer sigue abierta y el evento se PERSISTE
            // ANTES de agendar cualquier reintento. El reenvío manda el
            // toque capturado, no la hora de la sincronización (S3).
            encolarConfirmacion(almacen, { completedAt: toque, activityId: actividadId });
            // S2: reintento cada 15 s hasta que el servidor conteste.
            programarRef.current(enviarPendientes, INTERVALO_REINTENTO_SYNC_MS);
            setAviso(fraseDeRechazo(error));
            return;
          }
          // S1: un rechazo del contrato revierte solo; nada queda mintiendo.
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
    [repositorio, alRevocar, enviarPendientes, almacen],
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

      // S2/S8 (HU-029): una decisión en cola que todavía no salió no se
      // manda — deshacer la retira del almacén ANTES del DELETE.
      retirarConfirmacionesDeActividad(almacen, actividadId);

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
    [repositorio, ventanas, alRevocar, almacen],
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
