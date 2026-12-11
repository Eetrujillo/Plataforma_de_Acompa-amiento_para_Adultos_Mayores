/**
 * T1/S3 — reglas puras del token del QR personal del familiar (skill
 * `pairing-generator` §1-§2, aplicadas al vínculo cuidador↔familiar).
 * Sin E/S: generación, forma, hash, payload del QR y estados del canje.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

import {
  NETWORK_QR_TTL_MINUTES,
  NETWORK_QR_TOKEN_PATTERN,
  generateNetworkQrToken,
  hashNetworkQrToken,
  isNetworkQrTokenWellFormed,
  buildNetworkQrPayload,
  evaluateNetworkQrTokenState,
} from '../src/modules/network/domain/networkToken.ts';

test('el TTL por defecto es 24 horas (1440 minutos)', () => {
  assert.equal(NETWORK_QR_TTL_MINUTES, 1440);
});

test('el token son 32 bytes en base64url sin relleno: 43 caracteres', () => {
  for (let i = 0; i < 50; i += 1) {
    const token = generateNetworkQrToken();
    assert.equal(token.length, 43);
    assert.match(token, NETWORK_QR_TOKEN_PATTERN);
    // 43 caracteres base64url = 32 bytes + 2 bits de relleno.
    assert.equal(Buffer.from(token, 'base64url').length, 32);
  }
});

test('dos tokens generados nunca coinciden', () => {
  const seen = new Set<string>();
  for (let i = 0; i < 20; i += 1) seen.add(generateNetworkQrToken());
  assert.equal(seen.size, 20);
});

test('la forma se rechaza ANTES de hashear: cualquier otra cosa es inválida', () => {
  const invalid: unknown[] = [
    undefined,
    null,
    42,
    {},
    [],
    '',
    'a'.repeat(42),
    'a'.repeat(44),
    'a'.repeat(43) + '=',
    'a+b'.repeat(14) + 'a', // `+` no es base64url
    'a/b'.repeat(14) + 'a', // `/` no es base64url
  ];
  for (const candidate of invalid) {
    assert.equal(isNetworkQrTokenWellFormed(candidate), false, String(candidate));
  }
  assert.equal(isNetworkQrTokenWellFormed('a'.repeat(43)), true);
  assert.equal(isNetworkQrTokenWellFormed('-_'.repeat(21) + 'a'), true);
});

test('a la base llega sólo sha256(token) en hex', () => {
  const token = 'a'.repeat(43);
  const hash = hashNetworkQrToken(token);
  assert.equal(hash, createHash('sha256').update(token).digest('hex'));
  assert.equal(hash.length, 64);
  assert.doesNotMatch(hash, /[^0-9a-f]/);
  assert.notEqual(hash, token);
});

test('el payload del QR es un sobre con type y token, nada más', () => {
  const token = 'a'.repeat(43);
  const payload = JSON.parse(buildNetworkQrPayload(token)) as Record<string, unknown>;
  assert.deepEqual(Object.keys(payload).sort(), ['token', 'type']);
  assert.equal(payload['type'], 'caregiver-network');
  assert.equal(payload['token'], token);
  // El sobre del QR del adulto mayor es OTRO tipo: la app móvil puede
  // rechazar un QR ajeno antes de usar el valor (L11).
  assert.notEqual(payload['type'], 'senior-pairing');
});

const VIGENTE = new Date('2026-06-01T00:00:00.000Z');

function stateInput(overrides: {
  expiresAt?: Date;
  usedAt?: Date | null;
  invalidatedAt?: Date | null;
}): { expiresAt: Date; usedAt: Date | null; invalidatedAt: Date | null } {
  return {
    expiresAt: overrides.expiresAt ?? new Date(VIGENTE.getTime() + 60 * 60_000),
    usedAt: overrides.usedAt ?? null,
    invalidatedAt: overrides.invalidatedAt ?? null,
  };
}

test('los cuatro estados del canje: usado manda, después reemplazado, después vencido', () => {
  assert.equal(evaluateNetworkQrTokenState(stateInput({}), VIGENTE), 'REDEEMABLE');
  assert.equal(
    evaluateNetworkQrTokenState(
      stateInput({ usedAt: VIGENTE, invalidatedAt: VIGENTE }),
      VIGENTE,
    ),
    'USED',
  );
  assert.equal(
    evaluateNetworkQrTokenState(stateInput({ invalidatedAt: VIGENTE }), VIGENTE),
    'INVALIDATED',
  );
  assert.equal(
    evaluateNetworkQrTokenState(
      stateInput({ expiresAt: new Date(VIGENTE.getTime() - 1) }),
      VIGENTE,
    ),
    'EXPIRED',
  );
  // El vencimiento cierra en el instante exacto, como el filtro `expiresAt > now`.
  assert.equal(
    evaluateNetworkQrTokenState(stateInput({ expiresAt: VIGENTE }), VIGENTE),
    'EXPIRED',
  );
});
