import { AxiosError, type AxiosInstance, type InternalAxiosRequestConfig } from 'axios';
import {
  StyleSheet,
  type StyleProp,
  type TextStyle,
} from 'react-native';
import type { RenderResult } from '@testing-library/react-native';
import { crearCliente } from '../../../compartido/http/cliente';
import { ErrorDelContrato } from '../../../compartido/http/errores';

/**
 * Inspector del árbol para las pruebas de estilos del binario familiar
 * (S14): tamaños, separación y contraste medidos, no estimados.
 */
export interface Instancia {
  type: unknown;
  props: { style?: unknown } & Record<string, unknown>;
  findAll: (predicado: (hija: Instancia) => boolean) => Instancia[];
}

export function raizDe(pantalla: RenderResult): Instancia {
  const raiz = (pantalla as unknown as { UNSAFE_root?: Instancia }).UNSAFE_root;
  if (raiz === undefined) {
    throw new Error('el runner no expone el árbol para las pruebas de estilos');
  }
  return raiz;
}

export function planosDe(instancias: Instancia[]): Array<Record<string, unknown>> {
  const planos: Array<Record<string, unknown>> = [];
  for (const instancia of instancias) {
    if (typeof instancia.props.style === 'string' || instancia.props.style === undefined) {
      continue;
    }
    const plano = StyleSheet.flatten(instancia.props.style as StyleProp<TextStyle>) as
      | Record<string, unknown>
      | null
      | undefined;
    if (plano !== null && plano !== undefined) {
      planos.push(plano);
    }
  }
  return planos;
}

export function textosDe(raiz: Instancia): Instancia[] {
  return raiz.findAll(instancia => instancia.type === 'Text');
}

export function anfitrionesDe(raiz: Instancia): Instancia[] {
  return raiz.findAll(instancia => typeof instancia.type === 'string');
}

/** Un solo plano a partir del props de un nodo. */
export function planoDe(props: { style?: unknown }): Record<string, unknown> | null {
  if (typeof props.style === 'string' || props.style === undefined) {
    return null;
  }
  const plano = StyleSheet.flatten(props.style as StyleProp<TextStyle>) as
    | Record<string, unknown>
    | null;
  return plano ?? null;
}

export function numeroDe(
  plano: Record<string, unknown> | null,
  llave: string,
): number | null {
  if (plano === null) {
    return null;
  }
  const valor = plano[llave];
  return typeof valor === 'number' ? valor : null;
}

/**
 * Doble del transporte para los tests del adaptador de auth: un adaptador de
 * axios en memoria que captura cada pedido y responde lo que el test prende.
 * La sesión inyectable simula el interceptor del `crearCliente` compartido.
 */
export interface PedidoMemoria {
  url: string;
  metodo: string;
  cuerpo: unknown;
  sesion: { token: string } | null;
}

type Preparado = { estado: number; cuerpo: unknown } | { sinRed: true };

export function clienteMemoria(): {
  cliente: AxiosInstance;
  pedidos: PedidoMemoria[];
  /** Prende una respuesta del contrato para `METODO /ruta`. */
  responder(metodoYRuta: string, estado: number, cuerpo: unknown): void;
  /** Prende un pedido que no llega: sin red, sin respuesta (RG-4). */
  cortar(metodoYRuta: string): void;
  /** La sesión que el interceptor inyecta en los pedidos siguientes. */
  usarSesion(sesion: { token: string } | null): void;
} {
  const pedidos: PedidoMemoria[] = [];
  const rutas = new Map<string, Preparado>();
  let sesionActual: { token: string } | null = null;

  const cliente = crearCliente({ baseURL: 'http://backend-de-prueba', sesion: () => sesionActual });

  cliente.defaults.adapter = async (configuración: InternalAxiosRequestConfig) => {
    const url = String(configuración.url ?? '');
    const metodo = String(configuración.method ?? 'get').toUpperCase();
    let cuerpo: unknown = configuración.data;
    if (typeof cuerpo === 'string' && cuerpo.length > 0) {
      cuerpo = JSON.parse(cuerpo) as unknown;
    }
    pedidos.push({ url, metodo, cuerpo, sesion: sesionActual });
    const preparado = rutas.get(`${metodo} ${url}`);
    if (preparado === undefined) {
      throw new AxiosError(`ruta no preparada: ${metodo} ${url}`, 'ERR_BAD_REQUEST', configuración);
    }
    if ('sinRed' in preparado) {
      throw new AxiosError('network error', 'ERR_NETWORK', configuración);
    }
    const respuesta = {
      data: preparado.cuerpo,
      status: preparado.estado,
      statusText: String(preparado.estado),
      headers: {},
      config: configuración,
      request: {},
    };
    if (preparado.estado < 400) {
      return respuesta;
    }
    throw new AxiosError('cuerpo del contrato', undefined, configuración, undefined, respuesta);
  };

  return {
    cliente,
    pedidos,
    responder(metodoYRuta, estado, cuerpo) {
      rutas.set(metodoYRuta, { estado, cuerpo });
    },
    cortar(metodoYRuta) {
      rutas.set(metodoYRuta, { sinRed: true });
    },
    usarSesion(sesion) {
      sesionActual = sesion;
    },
  };
}

/** S10/S11/S12: error tal como llega del sobre del contrato. */
export function errorDe(
  estado: number,
  codigo: string,
  mensaje: string,
  detalles?: { retryAfterSeconds?: number },
): ErrorDelContrato {
  return new ErrorDelContrato(estado, {
    error: {
      code: codigo,
      message: mensaje,
      ...(detalles === undefined ? {} : { details: detalles }),
    },
  });
}

/**
 * S8/T7: los dos tics del estado bloqueado vienen de un reloj y un
 * programador inyectados, dobles en memoria que el test controla.
 */
export function relojYprogramador(): {
  reloj: { ahora(): number };
  programador: { programar(ms: number, alVencer: () => void): () => void };
  /** Hace avanzar el reloj y dispara los vencimientos que quedaron pactos. */
  avanzar(ms: number): void;
} {
  let ahora = 0;
  const pactos: Array<{ vence: number; alVencer: () => void }> = [];
  return {
    reloj: { ahora: () => ahora },
    programador: {
      programar(ms, alVencer) {
        const vence = ahora + ms;
        const pacto = { vence, alVencer };
        pactos.push(pacto);
        return () => {
          const indice = pactos.indexOf(pacto);
          if (indice >= 0) {
            pactos.splice(indice, 1);
          }
        };
      },
    },
    avanzar(ms) {
      ahora += ms;
      for (const pacto of [...pactos].sort((a, b) => a.vence - b.vence)) {
        if (pacto.vence <= ahora) {
          const indice = pactos.indexOf(pacto);
          if (indice >= 0) {
            pactos.splice(indice, 1);
          }
          pacto.alVencer();
        }
      }
    },
  };
}
