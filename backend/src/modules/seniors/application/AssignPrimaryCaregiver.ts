/**
 * HU-011 / T4 — asignar el cuidador principal entre los familiares vinculados
 * (S10/S20/S21).
 *
 * Es una **etiqueta, no un privilegio** (`profiles-hexagonal §2`, HU-005
 * S1/S2): el vínculo indicado pasa a `OWNER` y el principal anterior vuelve a
 * `FAMILY`, sin tocar `status` ni revocar a nadie. Son dos escrituras del
 * repositorio —promover al objetivo, después degradar UN principal ajeno—, no
 * una transacción: una interrupción entre las dos deja un principal de más, que
 * es un estado seguro porque ninguno de los dos puede revocarse y el perfil
 * nunca queda sin vínculo activo (S9 de HU-012). Los N familiares siguen
 * teniendo permisos equivalentes; convertir el principal en un rol con más
 * permisos reabriría una HU cerrada.
 *
 * Un `caregiverId` mal formado o sin vínculo `ACTIVE` con el perfil responde
 * `404 NOT_FOUND`, y un familiar sin vínculo con el perfil recibe el mismo
 * `404 SENIOR_NOT_FOUND` de siempre: nunca se confirma que una cuenta exista.
 *
 * HU-017/S5/S15 — el orden de las dos escrituras es deliberado: primero la
 * etiqueta, después la reapertura de las actividades. Si el vínculo es el que
 * autoriza a decidir, reabrir antes dejaría un instante en el que el de confianza
 * nuevo todavía no lo es y las ocurrencias ya esperan su decisión. La
 * consecuencia se asume: no hay transacción entre las dos, así que una
 * interrupción en el medio deja el vínculo nuevo con actividades viejas
 * decididas —un estado seguro, que no pierde evidencia y que se corrige con otra
 * reasignación—. Es el mismo criterio de escrituras en fases que ya tiene el
 * slice (S20/S21 no son una transacción tampoco).
 *
 * El reset NO toca lo retirado ni lo de días anteriores y no borra nada: el
 * slice `activities` decide qué reabrir. Sólo el camino exitoso lo dispara, así
 * que un `404` no escribe una sola ocurrencia, y el reloj se lee una vez, al
 * final.
 *
 * HU-017/S15 — la reapertura acompaña un **cambio** de cuidador de confianza, no
 * un pedido idempotente. `PUT …/primary-caregiver` con el que YA es el `OWNER`
 * responde `200 { primaryCaregiverId }` sin reabrir nada: la etiqueta no se
 * movió, así que el registro de S4 sigue siendo válido y borrarlo destruiría la
 * evidencia de quién aprobó y cuándo por un reintento del cliente. La
 * consecuencia se asume: la reapertura dejó de ser «toda asignación exitosa» y
 * pasa a ser «toda asignación exitosa que de verdad cambia la designación»; si
 * un cliente necesita reabrir las decisiones sin cambiar de cuidador, no tiene
 * ruta para pedirlo, y no la gana por accidente.
 *
 * El rol anterior se lee ANTES de promover porque la promoción ESCRIBE
 * `OWNER` en ese mismo vínculo: leído después, `findActiveCaregiverRole`
 * devolvería siempre `'OWNER'` y ninguna reasignación volvería a reabrir nada.
 * Es una lectura del par (el objetivo), así que un objetivo sin vínculo
 * `ACTIVE` —el `404 NOT_FOUND` del slice— la ve como `null` y no dispara
 * ninguna reapertura: el `404` sigue sin escribir una sola ocurrencia.
 */
import { AppError } from '../../../shared/errors/AppError.ts';
import { isObjectIdHex } from '../domain/seniorLink.ts';
import type { ActivityApprovalResetPort } from './ActivityApprovalResetPort.ts';
import type { SeniorRepositoryPort } from './SeniorRepositoryPort.ts';
import { loadAccessibleSenior } from './loadAccessibleSenior.ts';
import { CAREGIVER_NOT_LINKED_MESSAGE } from './invitationMessages.ts';

export interface AssignPrimaryCaregiverCommand {
  readonly seniorId: string;
  /** Quien pide el cambio, de la sesión: tiene que estar vinculado (S11). */
  readonly caregiverId: string;
  /** El familiar que pasa a ser principal, del cuerpo del pedido. */
  readonly targetCaregiverId: string;
}

export interface AssignPrimaryCaregiverResult {
  readonly primaryCaregiverId: string;
}

export class AssignPrimaryCaregiver {
  private readonly seniorRepository: SeniorRepositoryPort;
  private readonly activityApprovals: ActivityApprovalResetPort;
  private readonly clock: { now(): Date };

  constructor(deps: {
    seniorRepository: SeniorRepositoryPort;
    /**
     * HU-017/S15: la reapertura de las decisiones del perfil. Obligatorio: una
     * composición que lo olvide dejaría la designación nueva con las actividades
     * viejas decididas, y el olvido tiene que romper el arranque.
     */
    activityApprovals: ActivityApprovalResetPort;
    /** Reloj del servidor, leído UNA sola vez y sólo si la asignación prosperó. */
    clock: { now(): Date };
  }) {
    this.seniorRepository = deps.seniorRepository;
    this.activityApprovals = deps.activityApprovals;
    this.clock = deps.clock;
  }

  async execute(
    command: AssignPrimaryCaregiverCommand,
  ): Promise<AssignPrimaryCaregiverResult> {
    // S11: sin vínculo con el perfil no se asigna: el 404 del slice, no un 403.
    const senior = await loadAccessibleSenior(
      this.seniorRepository,
      command.seniorId,
      command.caregiverId,
    );

    // S20: un id que no tiene forma de ObjectId no llega al driver (sería un
    // 500 del cast) y el contrato promete 404 para ese caso.
    if (!isObjectIdHex(command.targetCaregiverId)) {
      throw new AppError(404, 'NOT_FOUND', CAREGIVER_NOT_LINKED_MESSAGE);
    }

    // S15: el rol que tenía el objetivo antes de promover (ver el porqué del
    // orden en el docstring). `null` y `FAMILY` son el mismo caso: la etiqueta se
    // mueve hacia este familiar y la decisión se reabre.
    const previousRole = await this.seniorRepository.findActiveCaregiverRole(
      senior.id,
      command.targetCaregiverId,
    );

    const assigned = await this.seniorRepository.assignPrimaryCaregiver(
      senior.id,
      command.targetCaregiverId,
    );
    if (assigned === null) {
      throw new AppError(404, 'NOT_FOUND', CAREGIVER_NOT_LINKED_MESSAGE);
    }

    // S15: el reintento no reabre. La etiqueta ya era la de este familiar, así
    // que el registro de S4 describe al de confianza que sigue siéndolo.
    if (previousRole === 'OWNER') {
      return { primaryCaregiverId: assigned };
    }

    // S15: primero la etiqueta, después la reapertura (ver el porqué arriba). El
    // reloj se lee acá y no antes: un `404` no lo gasta ni escribe una sola
    // ocurrencia. La lectura del rol previo es la única que sí ocurre antes de
    // promover, y es una lectura del par, no una escritura.
    await this.activityApprovals.resetApprovalsToPending({
      seniorId: senior.id,
      now: this.clock.now(),
    });
    return { primaryCaregiverId: assigned };
  }
}
