import { test } from 'node:test';
import assert from 'node:assert/strict';
import { UnlinkNetworkCaregiver } from '../src/modules/network/application/UnlinkNetworkCaregiver.ts';
import {
  InMemoryCaregiverNetworkRepository,
  InMemorySeniorAssignmentRepository,
} from './support/networkFakes.ts';
import type { PendingActivityReassignmentPort } from '../src/modules/network/application/PendingActivityReassignmentPort.ts';

const AHORA = new Date('2026-03-01T12:00:00.000Z');
const FAMILIAR = 'fam-1';
const CUIDADOR = 'car-1';

/** Doble del puerto S5: graba cada reasignación o revienta una vez (la interrupción). */
function puertoDeTransicion(opciones: { reventarEn?: string } = {}) {
  const llamadas: { seniorId: string; from: string; to: string }[] = [];
  const puerto: PendingActivityReassignmentPort = {
    async reassignPendingAuthor(seniorId, fromCaregiverId, toFamiliarId) {
      llamadas.push({ seniorId, from: fromCaregiverId, to: toFamiliarId });
      if (opciones.reventarEn === seniorId) {
        throw new Error('interrupción simulada entre la baja y la transición');
      }
      return llamadas.length;
    },
  };
  return { puerto, llamadas };
}

function sembrar(): {
  red: InMemoryCaregiverNetworkRepository;
  asignaciones: InMemorySeniorAssignmentRepository;
} {
  const red = new InMemoryCaregiverNetworkRepository(() => undefined);
  const asignaciones = new InMemorySeniorAssignmentRepository(() => undefined);
  return { red, asignaciones };
}

test('R4-RETRY-GAP: el reintento de una desvinculación interrumpida completa la transición S5', async () => {
  const { red, asignaciones } = sembrar();
  await red.link({ familiarId: FAMILIAR, caregiverId: CUIDADOR, linkedAt: AHORA });
  asignaciones.seed({ seniorId: 'senior-1', caregiverId: CUIDADOR, assignedBy: FAMILIAR, assignedAt: AHORA });
  asignaciones.seed({ seniorId: 'senior-2', caregiverId: CUIDADOR, assignedBy: FAMILIAR, assignedAt: AHORA });

  // Primera desvinculación: la baja se escribe pero la transición revienta a
  // mitad (la interrupción del hallazgo R4-RETRY-GAP).
  const interrumpido = new UnlinkNetworkCaregiver({
    networkRepository: red,
    assignments: asignaciones,
    pendingActivities: puertoDeTransicion({ reventarEn: 'senior-1' }).puerto,
    clock: () => AHORA,
  });
  await assert.rejects(() => interrumpido.execute({ familiarId: FAMILIAR, caregiverId: CUIDADOR }));

  // Estado tras la interrupción: vínculo y asignaciones ya REMOVED, la
  // transición sin correr. El reintento con el 204 no puede saltársela.
  const { puerto: reintento, llamadas } = puertoDeTransicion();
  const caso = new UnlinkNetworkCaregiver({
    networkRepository: red,
    assignments: asignaciones,
    pendingActivities: reintento,
    clock: () => AHORA,
  });
  await caso.execute({ familiarId: FAMILIAR, caregiverId: CUIDADOR });
  assert.deepEqual(
    llamadas.map((llamada) => llamada.seniorId).sort(),
    ['senior-1', 'senior-2'],
  );
  assert.ok(llamadas.every((llamada) => llamada.from === CUIDADOR && llamada.to === FAMILIAR));
});

test('R4-RETRY-GAP: desvincular dos veces sigue siendo idempotente y completa la transición', async () => {
  const { red, asignaciones } = sembrar();
  await red.link({ familiarId: FAMILIAR, caregiverId: CUIDADOR, linkedAt: AHORA });
  asignaciones.seed({ seniorId: 'senior-1', caregiverId: CUIDADOR, assignedBy: FAMILIAR, assignedAt: AHORA });

  const { puerto, llamadas } = puertoDeTransicion();
  const caso = new UnlinkNetworkCaregiver({
    networkRepository: red,
    assignments: asignaciones,
    pendingActivities: puerto,
    clock: () => AHORA,
  });
  await caso.execute({ familiarId: FAMILIAR, caregiverId: CUIDADOR });
  await caso.execute({ familiarId: FAMILIAR, caregiverId: CUIDADOR });
  assert.deepEqual(llamadas.map((llamada) => llamada.seniorId), ['senior-1', 'senior-1']);
});

test('R4-RETRY-GAP: un par que nunca estuvo vinculado sigue respondiendo el 404 uniforme', async () => {
  const { red, asignaciones } = sembrar();
  const { puerto, llamadas } = puertoDeTransicion();
  const caso = new UnlinkNetworkCaregiver({
    networkRepository: red,
    assignments: asignaciones,
    pendingActivities: puerto,
    clock: () => AHORA,
  });
  await assert.rejects(
    () => caso.execute({ familiarId: FAMILIAR, caregiverId: CUIDADOR }),
    (error: { statusCode?: number }) => error.statusCode === 404,
  );
  assert.equal(llamadas.length, 0);
});
