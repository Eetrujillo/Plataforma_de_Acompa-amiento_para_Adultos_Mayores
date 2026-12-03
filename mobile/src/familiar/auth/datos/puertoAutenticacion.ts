import type { UsuarioFamiliar } from '../../../compartido/sesion/sesionFamiliar';

/**
 * Puerto de autenticación del cuidador (T2). Los contratos congelados son
 * `docs/auth-api.md`: register, login, verify-email, resend-verification y
 * `me`. Las pantallas hablan con este puerto; el adaptador de HTTP vive en
 * `autenticacionApi.ts` y los dobles de los tests no tocan axios.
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
}
