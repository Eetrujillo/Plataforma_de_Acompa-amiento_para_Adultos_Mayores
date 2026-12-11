/**
 * HU-009 (D7-D8) y HU-012 (T3) — adaptadores Mongoose del slice pairing, sobre
 * el MISMO documento `User` del adulto mayor que el resto de la plataforma. El
 * escritor del vínculo es UNO SOLO y ahora tiene tres métodos, no tres
 * adaptadores:
 *
 * - `markLinkedWithConsent` (HU-009/D7): la transición `PENDING → LINKED` con
 *   la evidencia de la Ley 1581 en LA MISMA escritura condicional (D4). El
 *   filtro `linkStatus: 'PENDING'` es lo que evita el doble vínculo aunque dos
 *   canjes ganen carreras distintas; un documento legacy sin el campo no
 *   matchea (falla cerrado — el lector del canje ya lo cuenta como vinculado).
 * - `unlinkDevice` (HU-012/S2/S12/S13): la transición de vuelta, `LINKED →
 *   PENDING`, con la subida de `sessionVersion` en la MISMA escritura.
 * - `adoptDevice` (S2 de la revinculación): la adopción del teléfono nuevo
 *   sobre un perfil YA `LINKED` — sube `sessionVersion` en la MISMA escritura
 *   y deja el vínculo como está. Es el tercer lugar de la plataforma que
 *   escribe `sessionVersion` de un perfil senior (con el reset de contraseña),
 *   y los tres viven en adaptadores que ya escribían `linkStatus`: dos objetos
 *   que escriban el mismo campo conviven mal sin que nadie lo note (§7 de
 *   `profiles-hexagonal`).
 *
 * `createMongoosePairingLockout` sigue siendo la RACHA y el BLOQUEO (D8),
 * espejando el pipeline atómico de `registerFailedLogin` (HU-003): cada llamada
 * cuenta exactamente un fallo, un bloqueo ya vencido reinicia la racha y la
 * MISMA operación fija `lockedUntil` al llegar al umbral.
 *   Un bloqueo YA activo conserva su vencimiento: un fallo más allá del umbral
 *   (la carrera de un pedido que ya estaba en vuelo) cuenta en la racha pero no
 *   corre la fecha. Si la corriera, reintentar extendería el bloqueo de quince
 *   minutos sin límite y el adulto mayor no podría canjear ni con un QR nuevo
 *   hasta dejar de reintentar (advisory `R4-lock-extension-per-attempt`).
 *
 * La separación de fábricas es del advisory `R4-2`: emitir el QR sólo necesita
 * reiniciar la racha, no el escritor del vínculo.
 */
import { UserModel } from '../../../shared/models/User.ts';
import type { RegisterFailedLoginConfig } from '../../auth/application/Login.ts';
import type { LockoutState, NextLockoutState } from '../../auth/domain/loginLockout.ts';
import type {
  RedeemSeniorWriterPort,
  SeniorAdoptionWrite,
  SeniorConsentWrite,
} from '../application/RedeemSeniorWriterPort.ts';
import type { PairingLockoutPort } from '../application/PairingLockoutPort.ts';
import type {
  SeniorDevicePort,
  UnlinkDeviceOutcome,
} from '../application/SeniorDevicePort.ts';

/** Proyección de la racha del canje (HU-009/D8). */
interface RedeemLockoutProjection {
  redeemFailedAttempts?: number | null;
  redeemLockedUntil?: Date | null;
}

interface PersistedLockedDoc extends RedeemLockoutProjection {
  redeemFailedAttempts: number;
  redeemLockedUntil: Date | null;
}

/**
 * D7/S2: el escritor del vínculo del perfil, con las dos transiciones de
 * `linkStatus`, la adopción del teléfono nuevo y el `sessionVersion` de las
 * dos escrituras (desvinculación y adopción). Devuelve los dos puertos porque
 * es UN solo objeto: `pairing/index.ts` y `server.ts` pasan esta misma
 * instancia como escritor del canje y como puerto del dispositivo.
 */
export function createMongooseRedeemSeniorWriter(): RedeemSeniorWriterPort & SeniorDevicePort {
  return {
    async markLinkedWithConsent(write: SeniorConsentWrite): Promise<boolean> {
      const stored = await UserModel.findOneAndUpdate(
        { _id: write.seniorId, linkStatus: 'PENDING' },
        {
          $set: {
            linkStatus: 'LINKED',
            acceptedTermsAt: write.acceptedTermsAt,
            termsVersion: write.termsVersion,
            // Sin IP válida el campo no se escribe: queda null (evidencia
            // parcial, nunca falsa) — la misma regla de la Ley 1581 del registro.
            ...(write.ipAddress === undefined ? {} : { ipAddress: write.ipAddress }),
          },
        },
        { new: true, projection: '_id' },
      ).lean<unknown>();
      return stored !== null;
    },

    /**
     * HU-012/S2/S12/S13: desvincular es UNA escritura condicional, nunca dos.
     *
     * - El filtro `linkStatus: { $ne: 'PENDING' }` matchea el `LINKED` del
     *   rewrite y también el documento legacy SIN el campo (`$ne` incluye a los
     *   ausentes), que es el mismo criterio con el que el lector del slice lo
     *   cuenta como ya vinculado (D12).
     * - El update es un pipeline con `$add`/`$ifNull` y no un `$inc` porque
     *   `sessionVersion` nace en `null` (el alta no lo escribe) y `$inc` sobre
     *   un `null` falla en el servidor: con `$ifNull` el `null` se lee como 0,
     *   la misma lectura que hace HU-004 en `resetPassword` y que el guard de
     *   sesión hace con el claim `sv`. En un pipeline un string que empieza con
     *   `$` sería una ruta de campo; `'PENDING'` no empieza con `$`, así que el
     *   literal entra tal cual.
     * - `null` del driver = no matcheó: el perfil ya estaba desvinculado (o no
     *   existe) y no se escribió nada — el `204` idempotente de S8.
     */
    async unlinkDevice(seniorId: string): Promise<UnlinkDeviceOutcome> {
      const stored = await UserModel.findOneAndUpdate(
        { _id: seniorId, linkStatus: { $ne: 'PENDING' } },
        [
          {
            $set: {
              linkStatus: 'PENDING',
              sessionVersion: { $add: [{ $ifNull: ['$sessionVersion', 0] }, 1] },
            },
          },
        ],
        { new: true, projection: '_id' },
      ).lean<unknown>();
      return stored === null ? 'NOT_LINKED' : 'UNLINKED';
    },

    /**
     * S2: la adopción del teléfono nuevo sobre un perfil YA `LINKED`. UNA
     * escritura condicional, la misma forma del pipeline de `unlinkDevice`:
     *
     * - El filtro `linkStatus: 'LINKED'` es el espejo del guard del caso de
     *   uso (el lector trajo un perfil LINKED): si la desvinculación ganó la
     *   carrera entre la lectura y la escritura, no matchea y no se escribe
     *   nada — el token ya quedó quemado y el familiar emite otro QR.
     * - El update es el mismo pipeline con `$add`/`$ifNull` de la
     *   desvinculación y NO toca `linkStatus`: el perfil sigue vinculado, sólo
     *   sube la versión — el JWT del teléfono viejo muere en ese acto y el
     *   canje respondió el JWT nuevo con el `sv` predicho.
     * - `null` del driver = no matcheó: `false`, sin efectos.
     */
    async adoptDevice(write: SeniorAdoptionWrite): Promise<boolean> {
      const stored = await UserModel.findOneAndUpdate(
        { _id: write.seniorId, linkStatus: 'LINKED' },
        [
          {
            $set: {
              sessionVersion: { $add: [{ $ifNull: ['$sessionVersion', 0] }, 1] },
            },
          },
        ],
        { new: true, projection: '_id' },
      ).lean<unknown>();
      return stored !== null;
    },
  };
}

/** D8: la racha y el bloqueo del canje por perfil. */
export function createMongoosePairingLockout(): PairingLockoutPort {
  return {
    async redeemLockoutState(seniorId: string): Promise<LockoutState | null> {
      const doc = await UserModel.findById(seniorId)
        .select('redeemFailedAttempts redeemLockedUntil')
        .lean<RedeemLockoutProjection | null>();
      if (doc === null) return null;
      return {
        failedLoginAttempts: doc.redeemFailedAttempts ?? null,
        lockedUntil: doc.redeemLockedUntil ?? null,
      };
    },

    /**
     * D8: incremento atómico e incondicional (update pipeline) sobre el
     * documento del adulto mayor — la misma forma de HU-003 con los campos
     * `redeemFailedAttempts` / `redeemLockedUntil`. Devuelve el estado que
     * quedó guardado; `null` cuando el perfil ya no existe.
     */
    async registerRedeemFailure(
      seniorId: string,
      config: RegisterFailedLoginConfig,
    ): Promise<NextLockoutState | null> {
      const pipeline = [
        {
          $set: {
            __streak: {
              $cond: [
                {
                  $and: [
                    { $ne: ['$redeemLockedUntil', null] },
                    { $lt: ['$redeemLockedUntil', config.now] },
                  ],
                },
                0,
                { $ifNull: ['$redeemFailedAttempts', 0] },
              ],
            },
          },
        },
        {
          $set: {
            redeemFailedAttempts: { $add: ['$__streak', 1] },
            redeemLockedUntil: {
              $cond: [
                { $gte: [{ $add: ['$__streak', 1] }, config.maxAttempts] },
                {
                  // Bloqueo ya activo → se conserva la fecha del umbral; sólo
                  // se arma una fecha nueva cuando el umbral se alcanza ahora.
                  $cond: [
                    {
                      $and: [
                        { $ne: ['$redeemLockedUntil', null] },
                        { $gt: ['$redeemLockedUntil', config.now] },
                      ],
                    },
                    '$redeemLockedUntil',
                    { $add: [config.now, config.lockMs] },
                  ],
                },
                null,
              ],
            },
          },
        },
        { $unset: '__streak' },
      ];
      const doc = await UserModel.findOneAndUpdate({ _id: seniorId }, pipeline, {
        new: true,
        projection: 'redeemFailedAttempts redeemLockedUntil',
      }).lean<PersistedLockedDoc>();
      if (doc === null) return null;
      return {
        failedLoginAttempts: doc.redeemFailedAttempts,
        lockedUntil: doc.redeemLockedUntil ?? null,
      };
    },

    /** S7/D14.1: el canje exitoso y la emisión de un QR nuevo dejan la racha en 0
     * y `lockedUntil` en null — la emisión es el escape documentado del bloqueo. */
    async clearRedeemFailures(seniorId: string): Promise<void> {
      await UserModel.updateOne(
        { _id: seniorId },
        { $set: { redeemFailedAttempts: 0, redeemLockedUntil: null } },
      );
    },
  };
}
