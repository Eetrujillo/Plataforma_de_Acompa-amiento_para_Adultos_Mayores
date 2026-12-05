import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  INVITATION_TOKEN_PATTERN,
  INVITATION_TOKEN_TTL_MINUTES,
  evaluateInvitationUsability,
  generateInvitationToken,
  hashInvitationToken,
  isInvitationTokenWellFormed,
  isPendingInvitation,
} from '../src/modules/seniors/domain/caregiverInvitation.ts';
import { CaregiverInvitationModel } from '../src/shared/models/CaregiverInvitation.ts';

const NOW = new Date('2026-11-05T20:00:00.000Z');

interface InvitationOverrides {
  readonly email?: string;
  readonly expiresAt?: Date;
  readonly usedAt?: Date | null;
  readonly revokedAt?: Date | null;
}

/** Una invitación pendiente y vigente, con reloj fijo: el caso base de HU-011. */
function pendingInvitation(overrides: InvitationOverrides = {}) {
  return {
    email: 'ana@example.com',
    expiresAt: new Date(NOW.getTime() + 72 * 60 * 60 * 1000),
    usedAt: null,
    revokedAt: null,
    ...overrides,
  };
}

test('S2: el token tiene 32 bytes en base64url y no se repite', () => {
  const tokens = new Set<string>();
  for (let i = 0; i < 200; i += 1) {
    const token = generateInvitationToken();
    assert.equal(token.length, 43);
    assert.match(token, INVITATION_TOKEN_PATTERN);
    tokens.add(token);
  }
  // 200 tokens de 256 bits no colisionan: si colisionan, no son aleatorios.
  assert.equal(tokens.size, 200);
});

test('S2: la vigencia por defecto es de 72 horas', () => {
  assert.equal(INVITATION_TOKEN_TTL_MINUTES, 4320);
});

test('S18: la forma del token se rechaza antes de hashear', () => {
  const valid = generateInvitationToken();
  assert.equal(isInvitationTokenWellFormed(valid), true);

  assert.equal(isInvitationTokenWellFormed(valid.slice(0, 42)), false);
  assert.equal(isInvitationTokenWellFormed(`${valid}A`), false);
  assert.equal(isInvitationTokenWellFormed(` ${valid}`), false);
  assert.equal(isInvitationTokenWellFormed(valid.replace(/^./, '+')), false);
  assert.equal(isInvitationTokenWellFormed(valid.replace(/^./, '/')), false);
  assert.equal(isInvitationTokenWellFormed(''), false);
  assert.equal(isInvitationTokenWellFormed(null), false);
  assert.equal(isInvitationTokenWellFormed(undefined), false);
  assert.equal(isInvitationTokenWellFormed(42), false);
});

test('S2: en la base queda sólo sha256(token)', () => {
  const token = generateInvitationToken();
  const hash = hashInvitationToken(token);

  assert.match(hash, /^[0-9a-f]{64}$/);
  assert.equal(hash, hashInvitationToken(token));
  assert.notEqual(hash, hashInvitationToken(generateInvitationToken()));
  // El token en claro no sobrevive al hash en ninguna forma trivial.
  assert.equal(hash.includes(token), false);
});

test('S5/S6: una invitación pendiente del mismo correo es usable', () => {
  assert.equal(evaluateInvitationUsability(pendingInvitation(), 'ana@example.com', NOW), 'USABLE');
  // El correo de la sesión se compara normalizado, no crudo.
  assert.equal(evaluateInvitationUsability(pendingInvitation(), '  ANA@Example.COM ', NOW), 'USABLE');
});

test('S6: usada, vencida, revocada y ajena responden lo mismo', () => {
  const causes = {
    usada: pendingInvitation({ usedAt: NOW }),
    revocada: pendingInvitation({ revokedAt: NOW }),
    vencida: pendingInvitation({ expiresAt: NOW }),
    ajena: pendingInvitation({ email: 'ana@example.com' }),
  };

  // El veredicto es uno solo a propósito: si el dominio distinguiera el motivo,
  // el controlador podría filtrarlo sin que ningún test lo note.
  assert.equal(evaluateInvitationUsability(causes.usada, 'ana@example.com', NOW), 'NOT_USABLE');
  assert.equal(evaluateInvitationUsability(causes.revocada, 'ana@example.com', NOW), 'NOT_USABLE');
  assert.equal(evaluateInvitationUsability(causes.vencida, 'ana@example.com', NOW), 'NOT_USABLE');
  assert.equal(evaluateInvitationUsability(causes.ajena, 'otro@example.com', NOW), 'NOT_USABLE');
});

test('S6: el vencimiento cierra en el instante exacto', () => {
  const oneSecondLeft = pendingInvitation({ expiresAt: new Date(NOW.getTime() + 1000) });
  assert.equal(evaluateInvitationUsability(oneSecondLeft, 'ana@example.com', NOW), 'USABLE');

  const exactlyNow = pendingInvitation({ expiresAt: NOW });
  assert.equal(evaluateInvitationUsability(exactlyNow, 'ana@example.com', NOW), 'NOT_USABLE');
});

test('S15: pendiente es no usada, no revocada y vigente', () => {
  assert.equal(isPendingInvitation(pendingInvitation(), NOW), true);
  assert.equal(isPendingInvitation(pendingInvitation({ usedAt: NOW }), NOW), false);
  assert.equal(isPendingInvitation(pendingInvitation({ revokedAt: NOW }), NOW), false);
  assert.equal(isPendingInvitation(pendingInvitation({ expiresAt: NOW }), NOW), false);
});

test('S2: el modelo guarda la huella, nunca el token, y la hace única', () => {
  const paths = CaregiverInvitationModel.schema.paths;
  for (const field of [
    'seniorId',
    'invitedBy',
    'email',
    'tokenHash',
    'expiresAt',
    'usedAt',
    'revokedAt',
  ]) {
    assert.ok(Object.hasOwn(paths, field), `falta el campo ${field}`);
  }
  assert.equal(Object.hasOwn(paths, 'token'), false);
  assert.equal(CaregiverInvitationModel.collection.name, 'caregiverinvitations');

  const unique = CaregiverInvitationModel.schema
    .indexes()
    .filter(([spec, options]) => Object.hasOwn(spec, 'tokenHash') && options?.unique === true);
  assert.equal(unique.length, 1);
});
