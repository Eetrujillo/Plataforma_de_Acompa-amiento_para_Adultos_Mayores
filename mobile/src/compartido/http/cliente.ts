import axios, { AxiosError, type AxiosInstance } from 'axios';
import { ErrorDelContrato, ErrorSinConexion, esCuerpoDeError } from './errores';

/**
 * Cliente HTTP compartido por los dos binarios. Solo cambia la sesión que
 * inyecta el interceptor: el familiar con su JWT, el adulto mayor con el suyo.
 */
export interface OpcionesCliente {
  baseURL: string;
  sesion: () => { token: string } | null;
}

export function crearCliente({ baseURL, sesion }: OpcionesCliente): AxiosInstance {
  const instancia = axios.create({ baseURL, timeout: 10_000 });

  instancia.interceptors.request.use(configuracion => {
    const actual = sesion();
    if (actual !== null) {
      configuracion.headers.set('Authorization', `Bearer ${actual.token}`);
    }
    return configuracion;
  });

  instancia.interceptors.response.use(
    respuesta => respuesta,
    (error: AxiosError) => {
      if (!error.response) {
        return Promise.reject(new ErrorSinConexion(error));
      }
      if (esCuerpoDeError(error.response.data)) {
        return Promise.reject(new ErrorDelContrato(error.response.status, error.response.data));
      }
      // Una respuesta que no es del contrato es un reporte (R1), no un texto inventado.
      return Promise.reject(new ErrorSinConexion(error));
    },
  );

  return instancia;
}
