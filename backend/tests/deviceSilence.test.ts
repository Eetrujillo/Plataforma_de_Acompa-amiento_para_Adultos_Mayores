/**
 * HU-028/T2 — el detector de silencio `NotifySilentDevices` (S2, D4, S3).
 *
 * Caso de uso con PGUERTOS y reloj inyectados (mismo criterio del resto del
 * repo): el corte es por el `lastSeenAt` del perfil, INCLUSIVO en el umbral,
 * y una marca `silenceNotifiedAt` en el MISMO documento evita repetir el
 * aviso (D4); la escritura del latido que recupera limpia esa marca (S3) y
 * el ciclo arranca de nuevo si vuelve a callar.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { NotifySilentDevices } from '../src/modules/device/application/NotifySilentDevices.ts';
import {
  DEVICE_SILENCE_ALERT_MINUTES,
  silenceThresholdMs,
} from '../src/modules/device/domain/deviceSilence.ts';
import { InMemoryDeviceHeartbeats } from './support/deviceFakes.ts';
import type { DisconnectionNotice } from '../src/modules/device/application/DevicePushNotifierPort.ts';
import type { DevicePushNotifierPort } from '../src/modules/device/application/DevicePushNotifierPort.ts';
import type { DeviceDisconnectionEvent } from '../src/modules/device/application/DeviceRealtimeNotifierPort.ts';
import type { DeviceRealtimeNotifierPort } from '../src/modules/device/application/DeviceRealtimeNotifierPort.ts';

const NOW = new Date('2026-01-01T12:00:00.000Z');
const THRESHOLD_MS = silenceThresholdMs(DEVICE_SILENCE_ALERT_MINUTES);

/** Un reloj fijo para el caso de uso. */
function fixedClock(now: Date = NOW): { now(): Date } {
  return { now: () => now };
}

class RecordingPush implements DevicePushNotifierPort {
  readonly notices: DisconnectionNotice[] = [];
  async notify(notice: DisconnectionNotice): Promise<void> {
    this.notices.push(notice);
  }
}

class RecordingRealtime implements DeviceRealtimeNotifierPort {
  readonly events: DeviceDisconnectionEvent[] = [];
  async publishDisconnection(event: DeviceDisconnectionEvent): Promise<void> {
    this.events.push(event);
  }
}

interface Fixture {
  heartbeats: InMemoryDeviceHeartbeats;
  push: RecordingPush;
  realtime: RecordingRealtime;
  useCase: NotifySilentDevices;
}

function fixture(clock: { now(): Date } = fixedClock()): Fixture {
  const heartbeats = new InMemoryDeviceHeartbeats();
  const push = new RecordingPush();
  const realtime = new RecordingRealtime();
  const useCase = new NotifySilentDevices({
    heartbeats,
    push,
    realtime,
    clock,
  });
  return { heartbeats, push, realtime, useCase };
}

function linkedHeartbeat(
  heartbeats: InMemoryDeviceHeartbeats,
  seniorId: string,
  lastSeenAt: Date | null,
  silenceNotifiedAt: Date | null = null,
): void {
  heartbeats.linked.add(seniorId);
  heartbeats.seed(seniorId, lastSeenAt, silenceNotifiedAt);
}

// ─── S2/D5 — el umbral es explícito e inclusivo, no un evento perdido ────────

test('S2/D5: un silencio de EXACTAMENTE el umbral entra en la lista (borde inclusivo)', async () => {
  const { heartbeats, useCase } = fixture();
  const boundary = new Date(NOW.getTime() - THRESHOLD_MS);
  linkedHeartbeat(heartbeats, 'aaaaaaaaaaaaaaaaaaaaaaaa', boundary);

  const result = await useCase.execute();
  assert.deepEqual(
    result.devices.map((device) => device.seniorId),
    ['aaaaaaaaaaaaaaaaaaaaaaaa'],
    'el borde del umbral es inclusivo',
  );
});

test('S2: un silencio un minuto menor que el umbral NO entra', async () => {
  const { heartbeats, useCase } = fixture();
  const almost = new Date(NOW.getTime() - THRESHOLD_MS + 60_000);
  linkedHeartbeat(heartbeats, 'aaaaaaaaaaaaaaaaaaaaaaaa', almost);

  const result = await useCase.execute();
  assert.equal(result.notified, 0);
  assert.equal(result.devices.length, 0);
});

test('S2: un perfil sin latido (lastSeenAt null) y uno PENDING no son silencios', async () => {
  const { heartbeats, useCase } = fixture();
  // Nunca reportó: no hay nada que prometiera latir.
  linkedHeartbeat(heartbeats, 'bbbbbbbbbbbbbbbbbbbbbbbb', null);
  // Vinculado con latido reciente: vivo.
  linkedHeartbeat(heartbeats, 'cccccccccccccccccccccccc', new Date(NOW.getTime() - 60_000));
  // Silencioso pero NO vinculado: el doble lo deja fuera por no ser LINKED.
  heartbeats.seed('dddddddddddddddddddddddd', new Date(NOW.getTime() - 3 * THRESHOLD_MS), null);

  const result = await useCase.execute();
  assert.equal(result.notified, 0);
});

// ─── S4/D1 — el aviso sale exactamente una vez por perfil ────────────────────

test('S4/D1: el caso de uso entrega realtime y push por cada perfil y devuelve el conteo', async () => {
  const { heartbeats, push, realtime, useCase } = fixture();
  const silentFor = new Date(NOW.getTime() - 2 * THRESHOLD_MS);
  linkedHeartbeat(heartbeats, 'eeeeeeeeeeeeeeeeeeeeeeee', silentFor);
  linkedHeartbeat(heartbeats, 'ffffffffffffffffffffffff', silentFor);

  const result = await useCase.execute();
  assert.equal(result.notified, 2);
  assert.deepEqual(
    result.devices.map((device) => device.seniorId).sort(),
    ['eeeeeeeeeeeeeeeeeeeeeeee', 'ffffffffffffffffffffffff'].sort(),
  );
  assert.equal(realtime.events.length, 2, 'un evento realtime por perfil');
  assert.equal(push.notices.length, 2, 'un aviso push por perfil');
  assert.equal(realtime.events[0]?.lastSeenAt.toISOString(), silentFor.toISOString());
  assert.equal(push.notices[0]?.seniorId, realtime.events[0]?.seniorId);
});

test('D4: el aviso ya cifrado no vuelve a la segunda pasada', async () => {
  const { heartbeats, useCase } = fixture();
  const silentFor = new Date(NOW.getTime() - 2 * THRESHOLD_MS);
  linkedHeartbeat(heartbeats, 'aaaaaaaaaaaaaaaaaaaaaaaa', silentFor);

  const first = await useCase.execute();
  assert.equal(first.notified, 1);
  // La escritura de la marca quedó en el mimo documento, con el reloj del caso de uso.
  assert.equal(heartbeats.states.get('aaaaaaaaaaaaaaaaaaaaaaaa')?.silenceNotifiedAt?.toISOString(), NOW.toISOString());

  const second = await useCase.execute();
  assert.equal(second.notified, 0, 'el silencio que sigue duro NO avisa de nuevo');
});

// ─── S3/D3 — la recuperación cancela y el ciclo reinicia ─────────────────────

test('S3: el latido que recupera limpia la marca y el siguiente silencio vuelve a avisar', async () => {
  const { heartbeats, useCase } = fixture();
  const silentFor = new Date(NOW.getTime() - 2 * THRESHOLD_MS);
  linkedHeartbeat(heartbeats, 'aaaaaaaaaaaaaaaaaaaaaaaa', silentFor);

  assert.equal((await useCase.execute()).notified, 1);
  // El dispositivo vuelve a la vida: la escritura del latido (S1/S3) limpia
  // la marca — la hace el MISMO recordDeviceActivity del adaptador.
  await heartbeats.recordDeviceActivity('aaaaaaaaaaaaaaaaaaaaaaaa', new Date(NOW.getTime() - 2_000));
  assert.equal(heartbeats.states.get('aaaaaaaaaaaaaaaaaaaaaaaa')?.silenceNotifiedAt, null);

  assert.equal((await useCase.execute()).notified, 0, 'vivo, no está en silencio');

  // Y si vuelve a callar el tiempo del umbral, el ciclo avisa otra vez.
  heartbeats.seed(
    'aaaaaaaaaaaaaaaaaaaaaaaa',
    new Date(NOW.getTime() - THRESHOLD_MS),
    null,
  );
  assert.equal((await useCase.execute()).notified, 1, 'un silencio nuevo es un aviso nuevo');
});

// ─── S4/D-pu — el canal console imprime el sobre con el prefijo de la guía ──

import { createConsolePushNotifier } from '../src/modules/device/infrastructure/ConsolePushNotifier.ts';
import type { AuthLogger } from '../src/modules/auth/index.ts';

test('S4/D-pu: el canal console imprime el aviso con el prefijo [push] de la guía', async () => {
  const lines: string[] = [];
  const logger: AuthLogger = {
    info: (message: string) => lines.push(message),
    warn: (message: string) => lines.push(`WARN:${message}`),
  };
  const push = createConsolePushNotifier(logger);
  await push.notify({
    seniorId: '507f1f77bcf86cd799439011',
    lastSeenAt: new Date('2026-01-01T10:00:00.000Z'),
    silentForMinutes: 45,
  });
  assert.equal(lines.length, 1);
  const line = lines[0] ?? '';
  assert.ok(line.startsWith('push:'), `la línea empieza con el prefijo [push]: ${line}`);
  assert.ok(line.includes('seniorId=507f1f77bcf86cd799439011'), line);
  assert.ok(line.includes('silentForMinutes=45'), line);
  assert.ok(line.includes('lastSeenAt=2026-01-01T10:00:00.000Z'), line);
});
