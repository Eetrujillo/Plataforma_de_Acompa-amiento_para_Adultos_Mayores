/**
 * Puerto HTTP del centro de alertas en el binario FAMILIAR (P22 · T2: HU-024
 * lectura y HU-026 «Atendida»). Las pantallas hablan con este puerto; el
 * adaptador vive en `sosApi.ts` y los dobles de los tests no tocan axios.
 *
 * La forma de la alerta es LA MISMA del canal
 * (`compartido/realtime/puertoRealtime.ts`): el sobre del evento es el del
 * HTTP, con un solo mapeo de serialización en el servidor.
 */
import type { AlertaSos } from '../../../compartido/realtime/puertoRealtime';

/**
 * `{ alert: null }` es «sin emergencia»: un estado NORMAL, no un error —
 * el servidor lo contesta con `200` tanto al leer como al atender cuando ya
 * no había nada abierto (S2).
 */
export interface SobreDeAlerta {
  alert: AlertaSos | null;
}

export interface PuertoSos {
  /** GET …/sos: LA alerta abierta del perfil, o `null` sin emergencia. */
  leerAbierta(seniorId: string): Promise<SobreDeAlerta>;
  /**
   * POST …/sos/attend: la ruta NO define ni un campo — quién atiende sale
   * de la sesión y cuándo del reloj del servidor —, así que el cuerpo no
   * viaja: mandar uno es `400 INVALID_BODY` (S4).
   */
  atender(seniorId: string): Promise<SobreDeAlerta>;
}
