import type { AxiosInstance } from 'axios';
import type { RespuestaRutina } from '../dominio/Actividad';

export interface PendienteDeRed {
  resolver: (respuesta: RespuestaRutina) => void;
  rechazar: (error: unknown) => void;
}

/**
 * Doble del repositorio cuyas búsquedas quedan pendientes hasta que la prueba
 * las resuelve o las rechaza, en orden de llegada.
 */
export function repositorioConPromesasPendientes(): {
  repositorio: { obtenerDelDia: () => Promise<RespuestaRutina> };
  pendientes: PendienteDeRed[];
} {
  const pendientes: PendienteDeRed[] = [];
  const repositorio: { obtenerDelDia: () => Promise<RespuestaRutina> } = {
    obtenerDelDia: () =>
      new Promise<RespuestaRutina>((resolver, rechazar) => {
        pendientes.push({ resolver, rechazar });
      }),
  };
  return { repositorio, pendientes };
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
