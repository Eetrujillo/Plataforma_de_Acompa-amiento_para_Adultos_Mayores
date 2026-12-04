import type { UsuarioFamiliar } from '../../../compartido/sesion/sesionFamiliar';

/**
 * Puerto de autenticación del cuidador (T2). Los contratos congelados son
 * `docs/auth-api.md`: register, login, verify-email, resend-verification,
 * forgot-password, reset-password y `me`. Las pantallas hablan con este
 * puerto; el adaptador de HTTP vive en `autenticacionApi.ts` y los dobles
 * de los tests no tocan axios.
 */
export interface DatosRegistro {
  fullName: string;
  email: string;
  password: string;
  /** S4: la evidencia de la Ley 1581 la arma el servidor; éste es el único booleano. */
  acceptedTerms: boolean;
}

export interface RespuestaRegistro {
  user: UsuarioFamiliar;
  verificationSent: boolean;
}

export interface SesionRecibida {
  token: string;
  user: UsuarioFamiliar;
}

export interface PuertoAutenticacion {
  /** HU-001 · 201 con `verificationSent`; NUNCA emite JWT (S5). */
  registrarme(datos: DatosRegistro): Promise<RespuestaRegistro>;
  /** HU-003 · 200 con `{ token, user }`; el sobre de errores llega tal cual. */
  iniciarSesion(correo: string, clave: string): Promise<SesionRecibida>;
  /** HU-002 · 200 con `{ user }` y SIN token: el canje no inicia sesión (S7). */
  verificarCorreo(token: string): Promise<{ user: UsuarioFamiliar & { emailVerified: boolean } }>;
  /** HU-002 · reenvío: 202 `{ accepted: true }` o el 429 con su ventana (S8). */
  reenviarVerificacion(correo: string): Promise<void>;
  /** HU-003/HU-006 · el arranque pregunta al servidor si la sesión sirve (S2). */
  revisarSesion(): Promise<UsuarioFamiliar>;
  /**
   * HU-004 · `POST /api/auth/forgot-password`: SIEMPRE `202 { accepted: true }`,
   * exista o no el correo (S1/S7). El 400 de formato no consume cupo.
   */
  pedirEnlaceClave(correo: string): Promise<void>;
  /**
   * HU-004 · `POST /api/auth/reset-password`: `200 { reset: true }` o UN
   * mismo 400 para enlace reusado, vencido o desconocido (S2/S6). No
   * inicia sesión: tras cambiar la clave el login se vuelve a pedir.
   */
  fijarNuevaClave(token: string, clave: string): Promise<void>;
}
