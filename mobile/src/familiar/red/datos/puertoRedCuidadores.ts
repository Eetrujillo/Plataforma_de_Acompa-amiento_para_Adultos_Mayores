/**
 * Puerto de la red de CUIDADORES del rol Cuidador (T3, specs S3/S4/S6 del
 * `odd/tasks/rol-cuidador.md`). Contratos congelados: `docs/pairing-api.md`
 * § «El QR personal del familiar» y § «El Espacio Cuidador», y
 * `docs/seniors-api.md` § «Asignaciones de cuidadores». Las pantallas hablan
 * con este puerto; el adaptador HTTP vive en `redCuidadoresApi.ts` y los
 * dobles de los tests no tocan axios.
 *
 * OJO con el nombre: esta red es la de cuidadores vinculados a UNA cuenta
 * (T1) y sus asignaciones cuidador×adulto mayor (T2). NO es la red de
 * familiares de un perfil de `perfiles/datos/` — otro concepto con otro
 * puerto (`PuertoRed`), que no se toca acá.
 *
 * Cada operación devuelve un resultado discriminado (`ResultadoRed<T>`):
 * éxito con los datos del contrato, o un `FalloRed` tipado por `error.code`
 * (RG-2). NINGUNA operación lanza por un error del servidor.
 */
import type {
  AsignacionCuidador,
  AsignacionEnEspacioCuidador,
  CredencialQrRed,
  CuidadorVinculado,
  FamiliarVinculado,
  ResultadoRed,
} from '../dominio/redCuidadores';

export type {
  AsignacionCuidador,
  AsignacionEnEspacioCuidador,
  CredencialQrRed,
  CuidadorVinculado,
  FamiliarVinculado,
  FalloRed,
  ResultadoRed,
} from '../dominio/redCuidadores';

export interface PuertoRedCuidadores {
  /**
   * S3: POST /api/network/qr — emitir y REgenerar es el MISMO POST y no
   * acepta ningún campo del cuerpo (el QR es de la CUENTA del familiar).
   * El token no viaja en la respuesta: la única copia en claro está dentro
   * de `qrCodeDataUrl`.
   */
  emitirQrPropio(): Promise<ResultadoRed<CredencialQrRed>>;

  /** S3: GET /api/network/caregivers — la lista del familiar (Lista de Cuidadores Vinculados). */
  listarCuidadoresVinculados(): Promise<ResultadoRed<CuidadorVinculado[]>>;

  /** S3: GET /api/network/familiars — la lista del cuidador (su red T1). */
  listarFamiliarsVinculados(): Promise<ResultadoRed<FamiliarVinculado[]>>;

  /**
   * S3: POST /api/network/redeem — el cuidador canjea el QR con SU sesión.
   * El cuerpo es exactamente `{ token, acceptedTerms }`: la bandera del
   * consentimiento la decide la pantalla ANTES de llamar (Ley 1581 §4) y la
   * evidencia la arma el servidor. La validación del sobre del QR vive en
   * `dominio/redCuidadores.ts` y va ANTES de esta llamada.
   */
  canjearQrDelFamiliar(
    token: string,
    opciones: { acceptedTerms: boolean },
  ): Promise<ResultadoRed<FamiliarVinculado>>;

  /** S9: DELETE /api/network/caregivers/:caregiverId — desactivar, nunca borrar. */
  desvincularCuidador(caregiverId: string): Promise<ResultadoRed<void>>;

  /** S4: GET /api/network/assignments — el Espacio Cuidador del cuidador de la sesión. */
  listarEspacioCuidador(): Promise<ResultadoRed<AsignacionEnEspacioCuidador[]>>;

  /** S4: GET /api/seniors/:id/assignments — la lectura de administración del familiar. */
  listarAsignacionesDelPerfil(seniorId: string): Promise<ResultadoRed<AsignacionCuidador[]>>;

  /** S4: POST /api/seniors/:id/assignments — la asignación es explícita y por perfil. */
  asignarCuidador(
    seniorId: string,
    caregiverId: string,
  ): Promise<ResultadoRed<AsignacionCuidador>>;

  /**
   * S6: PUT /api/seniors/:id/assignments/:caregiverId — el interruptor de
   * confianza es por (cuidador × adulto mayor), no una etiqueta global.
   */
  cambiarConfianza(
    seniorId: string,
    caregiverId: string,
    trusted: boolean,
  ): Promise<ResultadoRed<AsignacionCuidador>>;

  /** S5: DELETE /api/seniors/:id/assignments/:caregiverId — desasignar (204 idempotente). */
  desasignarCuidador(seniorId: string, caregiverId: string): Promise<ResultadoRed<void>>;
}
