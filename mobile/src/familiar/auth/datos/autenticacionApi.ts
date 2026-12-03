import type { AxiosInstance } from 'axios';
import type { UsuarioFamiliar } from '../../../compartido/sesion/sesionFamiliar';
import {
  colapsarEspacios,
  normalizarCorreo,
} from '../dominio/normalizar';
import type {
  DatosRegistro,
  PuertoAutenticacion,
  RespuestaRegistro,
  SesionRecibida,
} from './puertoAutenticacion';

/**
 * Adaptador HTTP del puerto de autenticación (T2): un axios del cliente
 * compartido (`compartido/http/cliente.ts`, que inyecta el Bearer de la
 * sesión) contra las rutas congeladas de `docs/auth-api.md`. El cliente no
 * re-escribe mensajes ni interpreta códigos: los errores del sobre suben tal
 * cual como `ErrorDelContrato` (RG-2).
 *
 * S5: la normalización del correo y del nombre se hace AQUÍ, antes de
 * viajar, para que ninguna pantalla pueda mandar un correo con mayúsculas.
 * S4: el cuerpo del registro lleva `acceptedTerms` y nada de evidencia legal
 * (`termsVersion`, `acceptedTermsAt`, `ipAddress` las arma el servidor).
 */
export function crearAutenticacion(cliente: AxiosInstance): PuertoAutenticacion {
  return {
    async registrarme(datos: DatosRegistro): Promise<RespuestaRegistro> {
      const respuesta = await cliente.post<RespuestaRegistro>('/api/auth/register', {
        fullName: colapsarEspacios(datos.fullName),
        email: normalizarCorreo(datos.email),
        password: datos.password,
        acceptedTerms: datos.acceptedTerms,
      });
      return respuesta.data;
    },

    async iniciarSesion(correo: string, clave: string): Promise<SesionRecibida> {
      const respuesta = await cliente.post<SesionRecibida>('/api/auth/login', {
        email: normalizarCorreo(correo),
        password: clave,
      });
      return respuesta.data;
    },

    async verificarCorreo(token: string): Promise<{ user: UsuarioFamiliar & { emailVerified: boolean } }> {
      const respuesta = await cliente.post<{ user: UsuarioFamiliar & { emailVerified: boolean } }>(
        '/api/auth/verify-email',
        { token },
      );
      return respuesta.data;
    },

    async reenviarVerificacion(correo: string): Promise<void> {
      await cliente.post('/api/auth/resend-verification', {
        email: normalizarCorreo(correo),
      });
    },

    async revisarSesion(): Promise<UsuarioFamiliar> {
      const respuesta = await cliente.get<{ user: UsuarioFamiliar }>('/api/auth/me');
      return respuesta.data.user;
    },
  };
}

export type { PuertoAutenticacion };
