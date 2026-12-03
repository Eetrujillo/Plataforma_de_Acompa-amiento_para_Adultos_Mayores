import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../../../shared/errors/AppError.ts';
import { evidenceIp } from '../../../shared/domain/evidenceIp.ts';
import { INVALID_SESSION_MESSAGE } from '../../../shared/middlewares/authMiddleware.ts';
import { AcceptCaregiverInvitation } from '../application/AcceptCaregiverInvitation.ts';
import { AssignPrimaryCaregiver } from '../application/AssignPrimaryCaregiver.ts';
import { CreateSeniorProfile } from '../application/CreateSeniorProfile.ts';
import { GetSeniorMedicalRecord } from '../application/GetSeniorMedicalRecord.ts';
import { GetSeniorProfile } from '../application/GetSeniorProfile.ts';
import { InviteCaregiver } from '../application/InviteCaregiver.ts';
import { ListCaregiverInvitations } from '../application/ListCaregiverInvitations.ts';
import { ListSeniorCaregivers } from '../application/ListSeniorCaregivers.ts';
import { ListSeniorProfiles } from '../application/ListSeniorProfiles.ts';
import { RevokeCaregiverInvitation } from '../application/RevokeCaregiverInvitation.ts';
import { RevokeCaregiverLink } from '../application/RevokeCaregiverLink.ts';
import { UnlinkSeniorDevice } from '../application/UnlinkSeniorDevice.ts';
import { toPublicSenior } from '../domain/seniorProfile.ts';

export interface SeniorsUseCases {
  createSeniorProfile: CreateSeniorProfile;
  listSeniorProfiles: ListSeniorProfiles;
  getSeniorProfile: GetSeniorProfile;
  getSeniorMedicalRecord: GetSeniorMedicalRecord;
  listSeniorCaregivers: ListSeniorCaregivers;
  // HU-011: la red de cuidadores por invitación (S13-S20).
  inviteCaregiver: InviteCaregiver;
  listCaregiverInvitations: ListCaregiverInvitations;
  revokeCaregiverInvitation: RevokeCaregiverInvitation;
  assignPrimaryCaregiver: AssignPrimaryCaregiver;
  acceptCaregiverInvitation: AcceptCaregiverInvitation;
  // HU-012: desvincular a un familiar (S7-S10, S14).
  revokeCaregiverLink: RevokeCaregiverLink;
  // HU-012/T3: desvincular el dispositivo del adulto mayor (S2, S6, S8, S12-S13).
  unlinkSeniorDevice: UnlinkSeniorDevice;
}

/** Mensaje de INVALID_BODY; `details.field` marca el campo que falló la forma. */
const INVALID_BODY_MESSAGE = 'El cuerpo del pedido no tiene el formato esperado';

function bodyObject(body: unknown): Record<string, unknown> {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw new AppError(400, 'INVALID_BODY', INVALID_BODY_MESSAGE);
  }
  return body as Record<string, unknown>;
}

function invalidBody(field: string): AppError {
  return new AppError(400, 'INVALID_BODY', INVALID_BODY_MESSAGE, { field });
}

/** Lista de texto: ausente es `[]`; presente, array de strings o INVALID_BODY. */
function textList(raw: Record<string, unknown>, field: string): string[] {
  const value = raw[field];
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) {
    throw invalidBody(field);
  }
  return value as string[];
}

/**
 * El actor de la SESIÓN: id y rol, las dos cosas que una ruta multi-rol necesita
 * pasarle al caso de uso. El `401` del sin-sesión vive UNA sola vez, acá — los
 * helpers de rol único delegan en él (R3-F6).
 */
function sessionActor(req: Request): { id: string; role: string } {
  const user = req.sessionUser;
  if (user === undefined) {
    throw new AppError(401, 'UNAUTHORIZED', INVALID_SESSION_MESSAGE);
  }
  return { id: user.id, role: user.role };
}

function sessionCaregiverId(req: Request): string {
  // S14: el caregiverId sale de la sesión, nunca del cuerpo del pedido.
  return sessionActor(req).id;
}

/** S17: la aceptación usa la cuenta de la SESIÓN, incluido su correo. */
function sessionEmail(req: Request): string {
  const user = req.sessionUser;
  if (user === undefined) {
    throw new AppError(401, 'UNAUTHORIZED', INVALID_SESSION_MESSAGE);
  }
  return user.email;
}

/**
 * Arma el comando del alta desde el cuerpo crudo. Acá sólo se decide la FORMA
 * (tipos, arrays, contactos); las reglas de negocio (nombre corto, zona
 * IANA, enumeración de grupo sanguíneo, límites de las listas) son del caso
 * de uso, que responde con un código por campo (S16/S18).
 */
function buildCreateCommand(req: Request): {
  caregiverId: string;
  fullName: string;
  timezone: string | null;
  bloodType: string;
  allergies: string[];
  conditions: string[];
  medications: string[];
  emergencyContact: { fullName: string; phone: string };
} {
  const raw = bodyObject(req.body);
  // S18: el nombre que falta o no es texto lo marca el caso de uso como
  // INVALID_NAME — por eso llega vacío y no como INVALID_BODY.
  const rawFullName = raw['fullName'];
  const timezone = raw['timezone'];
  if (typeof timezone !== 'string' && timezone !== null && timezone !== undefined) {
    throw invalidBody('timezone');
  }
  const bloodType = raw['bloodType'];
  if (typeof bloodType !== 'string') throw invalidBody('bloodType');
  const emergencyContact = raw['emergencyContact'];
  if (
    emergencyContact === null ||
    typeof emergencyContact !== 'object' ||
    Array.isArray(emergencyContact) ||
    typeof (emergencyContact as Record<string, unknown>)['fullName'] !== 'string' ||
    typeof (emergencyContact as Record<string, unknown>)['phone'] !== 'string'
  ) {
    throw invalidBody('emergencyContact');
  }
  const contact = emergencyContact as { fullName: string; phone: string };
  return {
    caregiverId: sessionCaregiverId(req),
    // S18: falta o no es texto → '' → INVALID_NAME del caso de uso.
    fullName: typeof rawFullName === 'string' ? rawFullName : '',
    // S17: ausente o `null` es "sin zona": el caso de uso cae a Bogotá.
    timezone: typeof timezone === 'string' ? timezone : null,
    bloodType,
    allergies: textList(raw, 'allergies'),
    conditions: textList(raw, 'conditions'),
    medications: textList(raw, 'medications'),
    emergencyContact: { fullName: contact.fullName, phone: contact.phone },
  };
}

function seniorIdOf(req: Request): string {
  // El router declara ':id'; si viniera vacío, es un id malformado y responde
  // el mismo 404 de siempre (S19) — no delata la forma del pedido.
  return typeof req.params['id'] === 'string' ? req.params['id'] : '';
}

function invitationIdOf(req: Request): string {
  // S16: un `invitationId` malformado es el mismo 404 que una desconocida.
  return typeof req.params['invitationId'] === 'string' ? req.params['invitationId'] : '';
}

function caregiverIdParam(req: Request): string {
  // S8 de HU-012: un `caregiverId` malformado es el mismo 404 que un vínculo
  // inexistente; el caso de uso lo aplica después de autorizar el perfil.
  return typeof req.params['caregiverId'] === 'string' ? req.params['caregiverId'] : '';
}

/** Controlador HTTP del slice seniors (HU-005/HU-007). */
export function createSeniorController(useCases: SeniorsUseCases) {
  return {
    // Express 4 no propaga los rechazos de handlers async: se capturan y se
    // delegan al errorHandler explícitamente.
    async create(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const command = buildCreateCommand(req);
        const senior = await useCases.createSeniorProfile.execute(command);
        // S22: la respuesta del alta es exactamente la proyección pública —
        // sin ficha médica, sin correos sintéticos ni consentimiento.
        res.status(201).json(toPublicSenior(senior));
      } catch (error: unknown) {
        next(error);
      }
    },

    async list(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        // S14: la lista se acota por la sesión; el cuerpo no participa.
        const seniors = await useCases.listSeniorProfiles.execute({
          caregiverId: sessionCaregiverId(req),
        });
        // S21: sin perfiles es 200 con `{seniors: []}`, no un 404.
        res.status(200).json({ seniors: seniors.map(toPublicSenior) });
      } catch (error: unknown) {
        next(error);
      }
    },

    async get(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const senior = await useCases.getSeniorProfile.execute({
          seniorId: seniorIdOf(req),
          caregiverId: sessionCaregiverId(req),
        });
        res.status(200).json(senior);
      } catch (error: unknown) {
        next(error);
      }
    },

    /**
     * R3/S2: la ficha médica se lee con sesión de los DOS roles — el guard
     * compuesto de la rutina y la decisión (`requireActivityActor`) admite
     * `CAREGIVER` y `SENIOR`. La autorización fina —el propio adulto mayor lee
     * su perfil, el familiar vinculado lee por vínculo— la resuelve el CASO DE
     * USO, que responde el mismo `404 SENIOR_NOT_FOUND` de siempre (S3): el
     * controlador sólo pasa el actor de la sesión, id y rol, nunca del cuerpo.
     */
    async medical(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const user = sessionActor(req);
        const record = await useCases.getSeniorMedicalRecord.execute({
          seniorId: seniorIdOf(req),
          actorId: user.id,
          actorRole: user.role,
        });
        res.status(200).json(record);
      } catch (error: unknown) {
        next(error);
      }
    },

    async caregivers(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const caregivers = await useCases.listSeniorCaregivers.execute({
          seniorId: seniorIdOf(req),
          caregiverId: sessionCaregiverId(req),
        });
        // S4: los N familiares del perfil, con rol informativo, sólo para
        // quien tiene vínculo.
        res.status(200).json({ caregivers });
      } catch (error: unknown) {
        next(error);
      }
    },

    // ─── HU-011: red de cuidadores por invitación ───────────────────────────

    /**
     * S13/S14: `202` con `{ expiresAt }`, idéntico exista o no una cuenta con
     * ese correo. El correo crudo entra al caso de uso, que responde
     * `400 INVALID_EMAIL` ANTES de tocar nada; la IP sale del pedido (`req.ip`,
     * la misma resolución que el canje del QR), nunca de un header.
     */
    async invite(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const raw = bodyObject(req.body);
        const issued = await useCases.inviteCaregiver.execute({
          seniorId: seniorIdOf(req),
          caregiverId: sessionCaregiverId(req),
          email: raw['email'],
          ipAddress: evidenceIp(req.ip),
        });
        // El `202` no lleva nada más: ni el token (S4) ni el estado de la cuenta.
        res.status(202).json({ expiresAt: issued.expiresAt.toISOString() });
      } catch (error: unknown) {
        next(error);
      }
    },

    /** S15: sólo las pendientes, en el orden del puerto; vacía es `[]`. */
    async listInvitations(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const result = await useCases.listCaregiverInvitations.execute({
          seniorId: seniorIdOf(req),
          caregiverId: sessionCaregiverId(req),
        });
        res.status(200).json({
          invitations: result.invitations.map((invitation) => ({
            id: invitation.id,
            email: invitation.email,
            invitedBy: invitation.invitedBy,
            createdAt: invitation.createdAt.toISOString(),
            expiresAt: invitation.expiresAt.toISOString(),
          })),
        });
      } catch (error: unknown) {
        next(error);
      }
    },

    /** S16: fija `revokedAt` y responde `204` sin cuerpo. */
    async revokeInvitation(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        await useCases.revokeCaregiverInvitation.execute({
          seniorId: seniorIdOf(req),
          caregiverId: sessionCaregiverId(req),
          invitationId: invitationIdOf(req),
        });
        res.status(204).end();
      } catch (error: unknown) {
        next(error);
      }
    },

    /** S20: `{ primaryCaregiverId }`; es etiqueta, no privilegio (S21). */
    async assignPrimary(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const raw = bodyObject(req.body);
        const rawCaregiverId = raw['caregiverId'];
        const result = await useCases.assignPrimaryCaregiver.execute({
          seniorId: seniorIdOf(req),
          caregiverId: sessionCaregiverId(req),
          // S20: un `caregiverId` mal formado no es un 400: el contrato promete
          // el mismo 404 que un vínculo inexistente, y el caso de uso lo aplica.
          targetCaregiverId: typeof rawCaregiverId === 'string' ? rawCaregiverId : '',
        });
        res.status(200).json({ primaryCaregiverId: result.primaryCaregiverId });
      } catch (error: unknown) {
        next(error);
      }
    },

    /**
     * HU-012/S7: `204` sin cuerpo. Revocar es desactivar: el vínculo queda
     * `REVOKED` con su rol, su invitador y su fecha, y el perfil no cambia.
     * Reintentar sobre lo ya revocado es otro `204` sin efectos nuevos (S8), y
     * el vínculo del principal no se revoca en el acto: es `409 CURRENT_OWNER`
     * (S9), porque la etiqueta se transfiere primero.
     */
    async revokeCaregiver(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        await useCases.revokeCaregiverLink.execute({
          seniorId: seniorIdOf(req),
          caregiverId: sessionCaregiverId(req),
          targetCaregiverId: caregiverIdParam(req),
        });
        res.status(204).end();
      } catch (error: unknown) {
        next(error);
      }
    },

    /**
     * HU-012/T3: `204` sin cuerpo. Desvincula el dispositivo del perfil: el
     * JWT que el teléfono obtuvo en el canje deja de valer (sube el
     * `sessionVersion`) y `linkStatus` vuelve a `PENDING`, así que el panel
     * puede emitir un QR nuevo. Reintentar sobre un perfil ya desvinculado es
     * otro `204` sin efectos nuevos (S8).
     */
    async unlinkDevice(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        await useCases.unlinkSeniorDevice.execute({
          seniorId: seniorIdOf(req),
          caregiverId: sessionCaregiverId(req),
        });
        res.status(204).end();
      } catch (error: unknown) {
        next(error);
      }
    },

    /**
     * S17/S19: acepta la invitación con la CUENTA DE LA SESIÓN. Esta ruta no
     * cuelga de `/api/seniors` porque el invitado todavía no está vinculado: el
     * `seniorId` sale del token, no del cliente.
     */
    async acceptInvitation(req: Request, res: Response, next: NextFunction): Promise<void> {
      try {
        const raw = bodyObject(req.body);
        const result = await useCases.acceptCaregiverInvitation.execute({
          token: raw['token'],
          sessionCaregiverId: sessionCaregiverId(req),
          sessionEmail: sessionEmail(req),
        });
        // S19: proyección pública (nunca la ficha médica) y el vínculo creado.
        // `result.senior` YA viene por `toPublicSenior` del caso de uso.
        res.status(201).json({
          senior: {
            ...result.senior,
            createdAt: result.senior.createdAt.toISOString(),
          },
          link: {
            seniorId: result.link.seniorId,
            caregiverId: result.link.caregiverId,
            role: result.link.role,
            invitedBy: result.link.invitedBy,
            createdAt: result.link.createdAt.toISOString(),
          },
        });
      } catch (error: unknown) {
        next(error);
      }
    },
  };
}
