import { useCallback, useEffect, useRef, useState } from 'react';
import { ErrorDelContrato, ErrorSinConexion } from '../../../compartido/http/errores';
import { diaAnterior, diaSiguiente, validarContenido } from '../../../compartido/bitacora/nota';
import type {
  CuerpoDeNota,
  Nota,
  PeriodoDeAvance,
  PuertoBitacora,
  SobreDeAvance,
} from '../../../compartido/bitacora/puertoBitacora';

/**
 * Gancho de la bitácora en el panel del familiar (P20 · HU-021/HU-022). La
 * regla es la del resto del panel: TODO lo que se muestra lo contesta el
 * servidor — el día del sobre, las notas en SU orden y la hora que el
 * servidor selló. Escribir AGREGA: después del `201` la lista se relee DEL
 * SERVIDOR, nunca se toca a mano, y el día pedido se conserva.
 *
 * S2: un contenido que el cliente ya sabe inválido (vacío o más de 1000
 * puntos de código) no gasta un pedido; un `400 INVALID_NOTE` del sobre se
 * muestra en el campo con SU mensaje (RG-2) sin borrar la lista. S12: un
 * 401 avisa al navegador. RG-4: el error tiene UNA salida.
 */
export type EstadoBitacora =
  | { tipo: 'cargando' }
  | {
      tipo: 'exito';
      /** El día que el SERVIDOR leyó: el pedido o el hoy del perfil. */
      dia: string;
      /** Las notas en el orden del servidor (`createdAt` ascendente). */
      notas: Nota[];
      /** El aviso fijo del `201`: la nota se agregó. */
      aviso?: 'notaAgregada';
      /** El mensaje del campo de la nota, local o del sobre. */
      errorDeCampo?: string;
    }
  | { tipo: 'error'; mensaje: string }
  | { tipo: 'sesionVencida' };

/**
 * S8: el avance es UNA PIEZA SEPARADA del estado del día — un avance que
 * falla (o sigue cargando) no puede tapar las notas que ya están. Lleva sus
 * propios cuatro estados de RG-4, con su salida única de error.
 */
export type EstadoAvance =
  | { tipo: 'cargando' }
  | { tipo: 'exito'; sobre: SobreDeAvance }
  | { tipo: 'error'; mensaje: string }
  | { tipo: 'sesionVencida' };

export interface PuertosBitacora {
  seniorId: string;
  bitacora: PuertoBitacora;
  /** S12: el navegador limpia la bóveda del cuidador y vuelve al login. */
  alSesionVencida(): void | Promise<void>;
}

export interface Bitacora {
  estado: EstadoBitacora;
  /**
   * R3-001: el borrador es del GANCHO, no de la pantalla. Sólo se limpia
   * cuando el servidor aceptó la nota; un rechazo o un envío en vuelo lo
   * conserva, así que nada de lo que el familiar escribió se pierde.
   */
  borrador: string;
  /** Un `POST` en vuelo: la pantalla deshabilita el botón mientras dure. */
  enviando: boolean;
  cambiarBorrador(texto: string): void;
  recargar(): void;
  retrocederDia(): void;
  avanzarDia(): void;
  /** Envía lo que hay en el borrador; no recibe el texto por parámetro. */
  enviarNota(): Promise<void>;
  /** S8: el alcance activo del avance, el que la tarjeta marca. */
  alcance: PeriodoDeAvance;
  /** S8: la pieza separada del avance — cuatro estados propios (RG-4). */
  estadoAvance: EstadoAvance;
  /** Pide el avance del alcance y lo deja activo; el sobre es del SERVIDOR. */
  cambiarAlcance(periodo: PeriodoDeAvance): void;
  /** RG-4 del avance: la ÚNICA salida de su estado de error. */
  reintentarAvance(): void;
}

export function useBitacora(puertos: PuertosBitacora): Bitacora {
  const { seniorId, bitacora, alSesionVencida } = puertos;
  const [estado, setEstado] = useState<EstadoBitacora>({ tipo: 'cargando' });
  // R3-001: el borrador y el envío en vuelo viven acá para que la pantalla no
  // pueda borrar un texto que el servidor todavía no aceptó.
  const [borrador, setBorrador] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [estadoAvance, setEstadoAvance] = useState<EstadoAvance>({ tipo: 'cargando' });
  const [alcance, setAlcance] = useState<PeriodoDeAvance>('day');
  const vivo = useRef(true);
  const enVuelo = useRef(false);
  /** El vuelo del avance es SUYO: no compite con el guard del día. */
  const avanceEnVuelo = useRef(false);
  /** El día que se pidió: `undefined` es «el hoy del perfil», no una fecha. */
  const diaPedido = useRef<string | undefined>(undefined);

  useEffect(() => {
    return () => {
      vivo.current = false;
    };
  }, []);

  const cargar = useCallback(
    async (dia: string | undefined, aviso?: 'notaAgregada'): Promise<void> => {
      if (enVuelo.current) {
        return;
      }
      enVuelo.current = true;
      diaPedido.current = dia;
      setEstado({ tipo: 'cargando' });
      try {
        const sobre = await bitacora.listarNotas(seniorId, dia);
        if (vivo.current) {
          setEstado({
            tipo: 'exito',
            dia: sobre.date,
            notas: sobre.notes,
            ...(aviso === undefined ? {} : { aviso }),
          });
        }
      } catch (error) {
        if (vivo.current) {
          setEstado(estadoDeError(error, alSesionVencida));
        }
      } finally {
        enVuelo.current = false;
      }
    },
    [seniorId, bitacora, alSesionVencida],
  );

  useEffect(() => {
    cargar(undefined);
  }, [cargar]);

  const cargarAvance = useCallback(
    async (periodo: PeriodoDeAvance): Promise<void> => {
      if (avanceEnVuelo.current) {
        return;
      }
      avanceEnVuelo.current = true;
      setEstadoAvance({ tipo: 'cargando' });
      try {
        // Sin día: el hoy del perfil lo resuelve el servidor (RG-5), igual
        // que las notas. El sobre sube tal cual (S8).
        const sobre = await bitacora.leerAvance(seniorId, periodo);
        if (vivo.current) {
          setEstadoAvance({ tipo: 'exito', sobre });
        }
      } catch (error) {
        if (vivo.current) {
          setEstadoAvance(estadoDeErrorDeAvance(error, alSesionVencida));
        }
      } finally {
        avanceEnVuelo.current = false;
      }
    },
    [seniorId, bitacora, alSesionVencida],
  );

  useEffect(() => {
    cargarAvance('day');
  }, [cargarAvance]);

  const cambiarAlcance = useCallback(
    (periodo: PeriodoDeAvance): void => {
      setAlcance(periodo);
      cargarAvance(periodo);
    },
    [cargarAvance],
  );

  const reintentarAvance = useCallback((): void => {
    cargarAvance(alcance);
  }, [cargarAvance, alcance]);

  const enviarNota = useCallback(
    async (): Promise<void> => {
      const mensajeLocal = validarContenido(borrador);
      if (mensajeLocal !== null) {
        // S2: el cliente ayuda y este caso no gasta un pedido. El texto se queda.
        setEstado(actual =>
          actual.tipo === 'exito' ? { ...actual, errorDeCampo: mensajeLocal } : actual,
        );
        return;
      }
      if (enVuelo.current) {
        // R3-001: un segundo envío mientras el primero vuela no borra nada.
        return;
      }
      enVuelo.current = true;
      setEnviando(true);
      // El texto que este pedido lleva: lo que el familiar escriba mientras vuela
      // no es de este envío y no se limpia con su respuesta.
      const textoEnviado = borrador;
      try {
        await bitacora.crearNota(seniorId, cuerpoDe(textoEnviado, diaPedido.current));
        // R3-001: la ÚNICA limpieza del borrador es la confirmación del servidor,
        // y limpia SÓLO el texto que se envió.
        if (vivo.current) {
          setBorrador(actual => (actual === textoEnviado ? '' : actual));
        }
        enVuelo.current = false;
        // El `201` ya escribió: la lista nueva lee DEL SERVIDOR.
        await cargar(diaPedido.current, 'notaAgregada');
      } catch (error) {
        enVuelo.current = false;
        if (!vivo.current) {
          return;
        }
        if (error instanceof ErrorDelContrato && error.codigo === 'INVALID_NOTE') {
          // El 400 del contenido es del CAMPO: la lista que ya está no se borra
          // y el texto escrito sigue en el borrador para corregirlo.
          setEstado(actual =>
            actual.tipo === 'exito'
              ? { ...actual, errorDeCampo: error.message }
              : { tipo: 'error', mensaje: error.message },
          );
          return;
        }
        setEstado(estadoDeError(error, alSesionVencida));
      } finally {
        if (vivo.current) {
          setEnviando(false);
        }
      }
    },
    [borrador, seniorId, bitacora, cargar, alSesionVencida],
  );

  const retrocederDia = useCallback((): void => {
    if (estado.tipo !== 'exito') {
      return;
    }
    cargar(diaAnterior(estado.dia));
  }, [estado, cargar]);

  const avanzarDia = useCallback((): void => {
    if (estado.tipo !== 'exito') {
      return;
    }
    cargar(diaSiguiente(estado.dia));
  }, [estado, cargar]);

  return {
    estado,
    borrador,
    enviando,
    cambiarBorrador: setBorrador,
    recargar: () => cargar(diaPedido.current),
    retrocederDia,
    avanzarDia,
    enviarNota,
    alcance,
    estadoAvance,
    cambiarAlcance,
    reintentarAvance,
  };
}

/** El cuerpo del alta: sin día NO se manda el campo (su ausencia es «hoy del perfil»). */
function cuerpoDe(contenido: string, dia: string | undefined): CuerpoDeNota {
  return dia === undefined ? { content: contenido } : { content: contenido, date: dia };
}

function estadoDeError(
  error: unknown,
  alSesionVencida: () => void | Promise<void>,
): EstadoBitacora {
  if (error instanceof ErrorDelContrato) {
    if (error.estado === 401) {
      // S12: nada de una bitácora que mienta; el navegador cierra la sesión.
      alSesionVencida();
      return { tipo: 'sesionVencida' };
    }
    // RG-2: el mensaje es el del sobre — `404 SENIOR_NOT_FOUND` incluido.
    return { tipo: 'error', mensaje: error.message };
  }
  return { tipo: 'error', mensaje: error instanceof ErrorSinConexion ? error.message : 'sin conexión' };
}

/**
 * El error del avance tiene SU pieza de estado y SU regla, con la misma
 * ética: el mensaje es el del sobre (RG-2, `400 INVALID_PERIOD` incluido) y
 * un 401 también avisa al navegador (S12).
 */
function estadoDeErrorDeAvance(
  error: unknown,
  alSesionVencida: () => void | Promise<void>,
): EstadoAvance {
  if (error instanceof ErrorDelContrato) {
    if (error.estado === 401) {
      alSesionVencida();
      return { tipo: 'sesionVencida' };
    }
    return { tipo: 'error', mensaje: error.message };
  }
  return {
    tipo: 'error',
    mensaje: error instanceof ErrorSinConexion ? error.message : 'sin conexión',
  };
}
