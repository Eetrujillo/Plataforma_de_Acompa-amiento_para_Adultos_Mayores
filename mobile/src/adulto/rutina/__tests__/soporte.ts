import type { AxiosInstance } from 'axios';
import type { Actividad, RespuestaRutina } from '../dominio/Actividad';
import type { RepositorioRutina } from '../datos/repositorioRutina';

export interface PendienteDeRed {
  resolver: (respuesta: RespuestaRutina) => void;
  rechazar: (error: unknown) => void;
}

export interface PendienteDeEscritura {
  tipo: 'confirmar' | 'deshacer';
  resolver: (respuesta: Actividad) => void;
  rechazar: (error: unknown) => void;
}

/**
 * Doble del repositorio completo (lectura y escritura): sus promesas quedan
 * pendientes hasta que la prueba las resuelve o las rechaza, en orden de
 * llegada. Las escrituras quedan etiquetadas por dirección (S5).
 */
export function repositorioConPromesasPendientes(): {
  repositorio: RepositorioRutina;
  pendientes: PendienteDeRed[];
  escrituras: PendienteDeEscritura[];
} {
  const pendientes: PendienteDeRed[] = [];
  const escrituras: PendienteDeEscritura[] = [];
  const repositorio: RepositorioRutina = {
    obtenerDelDia: () =>
      new Promise<RespuestaRutina>((resolver, rechazar) => {
        pendientes.push({ resolver, rechazar });
      }),
    confirmarCumplimiento: () =>
      new Promise<Actividad>((resolver, rechazar) => {
        escrituras.push({ tipo: 'confirmar', resolver, rechazar });
      }),
    deshacerCumplimiento: () =>
      new Promise<Actividad>((resolver, rechazar) => {
        escrituras.push({ tipo: 'deshacer', resolver, rechazar });
      }),
  };
  return { repositorio, pendientes, escrituras };
}

/**
 * Doble de AxiosInstance: la promesa se resuelve en la forma que axios le da
 * al componente —el sobre dentro de `data`— y la prueba puede leer las URLs
 * pedidas.
 */
export function clienteConGet(get: (url: string) => Promise<unknown>): {
  cliente: AxiosInstance;
  urlsPedidas: string[];
} {
  const urlsPedidas: string[] = [];
  const cliente = {
    get: async (url: string) => {
      urlsPedidas.push(url);
      return { data: await get(url) };
    },
  } as unknown as AxiosInstance;
  return { cliente, urlsPedidas };
}

export interface SistemaHttp {
  get?: (url: string) => Promise<unknown>;
  put?: (url: string, cuerpo?: unknown) => Promise<unknown>;
  /** `delete` es palabra reservada de objeto con datos; se nombra `borrar`. */
  borrar?: (url: string) => Promise<unknown>;
}

export interface MetodoPedido {
  metodo: 'get' | 'put' | 'delete';
  url: string;
  cuerpo?: unknown;
}

/**
 * Doble de AxiosInstance para el sub-recurso de escritura: graba cada pedido
 * —método, url y cuerpo— y responde con la forma que axios le da al
 * repositorio —el sobre dentro de `data`—. Lo que la prueba no sistema,
 * responde 404 para no silenciar un pedido inesperado.
 */
export function clienteConHttp(sistema: SistemaHttp): {
  cliente: AxiosInstance;
  metodos: MetodoPedido[];
} {
  const metodos: MetodoPedido[] = [];
  const pedir =
    (metodo: MetodoPedido['metodo']) =>
    async (url: string, cuerpo?: unknown) => {
      if (metodo === 'put') {
        metodos.push({ metodo, url, cuerpo });
      } else {
        metodos.push({ metodo, url });
      }
      // Lo que la prueba no sistema responde explícito para no silenciarlo.
      if (metodo === 'get' && sistema.get !== undefined) {
        return { data: await sistema.get(url) };
      }
      if (metodo === 'put' && sistema.put !== undefined) {
        return { data: await sistema.put(url, cuerpo) };
      }
      if (metodo === 'delete' && sistema.borrar !== undefined) {
        return { data: await sistema.borrar(url) };
      }
      throw new Error(`pedido inesperado: ${metodo} ${url}`);
    };
  const cliente = {
    get: pedir('get'),
    put: pedir('put'),
    delete: pedir('delete'),
  } as unknown as AxiosInstance;
  return { cliente, metodos };
}
