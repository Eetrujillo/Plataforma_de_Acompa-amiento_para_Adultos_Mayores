import { renderHook, act } from '@testing-library/react-native';
import { clienteMemoria } from '../../../auth/__tests__/soporte';
import { crearActividades } from '../../datos/actividadesApi';
import type { Actividad } from '../../datos/puertoActividades';
import {
  useFormularioActividad,
  type PuertosFormularioActividad,
} from '../useFormularioActividad';

/**
 * El formulario de P17 (crear + editar) contra el contrato: la validación
 * LOCAL usa la MISMA regla del backend (título 1..60 en puntos de código,
 * `localDateTime` como pared sin zona, la serie con EXACTAMENTE un fin) y
 * manda el cuerpo EXACTO; un 400 del contrato muestra SU mensaje junto a SU
 * campo sin guardar nada (RG-2), la fecha pasada es 201 con el aviso —el
 * formulario lo muestra, no lo esconde— y nace PENDING_APPROVAL (el
 * formulario lo dice). El PATCH es parcial: un campo que no se tocó no
 * viaja, y un cuerpo sin cambios no se envía.
 */

const SENIOR = '507f1f77bcf86cd799439011';
const ACTIVIDAD_ID = '6710f2a41b2c3d4e5f607182';

function actividadConsignada(): Actividad {
  return {
    id: ACTIVIDAD_ID,
    seniorId: SENIOR,
    title: 'Caminata matutina',
    // 08:30 de pared en Bogotá: el formulario prefierte fecha y hora de pared.
    scheduledAt: '2026-03-14T13:30:00.000Z',
    timezone: 'America/Bogota',
    status: 'APPROVED',
    createdBy: '507f1f77bcf86cd799439012',
    createdAt: '2026-11-05T20:41:00.000Z',
    updatedAt: '2026-11-05T20:41:00.000Z',
  };
}

let memoria: ReturnType<typeof clienteMemoria>;
let alGuardado: jest.Mock;
let alSesionVencida: jest.Mock;
let actividades: ReturnType<typeof crearActividades>;

beforeEach(() => {
  memoria = clienteMemoria();
  memoria.usarSesion({ token: 'jwt-cuidador' });
  alGuardado = jest.fn();
  alSesionVencida = jest.fn();
  actividades = crearActividades(memoria.cliente);
});

function montarCrear() {
  return renderHook(() =>
    useFormularioActividad({
      modo: 'crear',
      seniorId: SENIOR,
      crear: actividades.crear.bind(actividades),
      alGuardado,
      alSesionVencida,
    } satisfies PuertosFormularioActividad),
  );
}

function montarEditar(actividad: Actividad) {
  return renderHook(() =>
    useFormularioActividad({
      modo: 'editar',
      seniorId: SENIOR,
      actividad,
      editar: actividades.editar.bind(actividades),
      alGuardado,
      alSesionVencida,
    } satisfies PuertosFormularioActividad),
  );
}

function pedidos(): unknown[] {
  return memoria.pedidos;
}

describe('crear · P17a (HU-013 + HU-014)', () => {
  it('nace escribiendo con repetición ONCE y ningún campo puesto', () => {
    const { result } = montarCrear();

    expect(result.current.estado).toEqual({ tipo: 'escribiendo' });
    expect(result.current.formulario).toEqual({
      titulo: '',
      fecha: '',
      hora: '',
      repeticion: 'once',
      dias: [],
      fechaFin: '',
      tope: '',
    });
  });

  it('sin título no manda nada: la validación local usa la MISMA regla (1..60 en puntos de código)', async () => {
    const { result } = montarCrear();
    act(() => {
      result.current.alCambiarFecha('2026-03-14');
      result.current.alCambiarHora('08:30');
    });

    await act(async () => {
      await result.current.enviar();
    });

    expect(result.current.estado).toMatchObject({ tipo: 'error', campo: 'title' });
    expect(pedidos()).toHaveLength(0);
  });

  it('un título colapsado cuenta en PUNTOS DE CÓDIGO: un emoji no es dos caracteres', async () => {
    const { result } = montarCrear();
    act(() => {
      result.current.alCambiarTitulo('😀'.repeat(61));
      result.current.alCambiarFecha('2026-03-14');
      result.current.alCambiarHora('08:30');
    });

    await act(async () => {
      await result.current.enviar();
    });

    expect(result.current.estado).toMatchObject({ tipo: 'error', campo: 'title' });
    expect(pedidos()).toHaveLength(0);
  });

  it('una fecha/hora fuera de la forma del contrato no manda nada (RG-5: pared sin zona)', async () => {
    const { result } = montarCrear();
    act(() => {
      result.current.alCambiarTitulo('Caminata matutina');
      result.current.alCambiarFecha('2026-2-30');
      result.current.alCambiarHora('25:30');
    });

    await act(async () => {
      await result.current.enviar();
    });

    expect(result.current.estado).toMatchObject({ tipo: 'error', campo: 'localDateTime' });
    expect(pedidos()).toHaveLength(0);
  });

  it('la serie no viaja sin fin, ni con los dos: la MISMA regla del contrato', async () => {
    const { result } = montarCrear();
    act(() => {
      result.current.alCambiarTitulo('Fisioterapia diaria');
      result.current.alCambiarFecha('2026-03-14');
      result.current.alCambiarHora('08:30');
      result.current.alElegirRepeticion('daily');
      // Sin fin y con tope: los dos intentos fallan ANTES de enviar.
    });

    await act(async () => {
      await result.current.enviar();
    });
    expect(result.current.estado).toMatchObject({ tipo: 'error', campo: 'repeat' });
    expect(pedidos()).toHaveLength(0);

    act(() => {
      result.current.alCambiarTope('10');
      result.current.alCambiarFechaFin('2026-03-20');
    });
    await act(async () => {
      await result.current.enviar();
    });
    expect(result.current.estado).toMatchObject({ tipo: 'error', campo: 'repeat' });
    expect(pedidos()).toHaveLength(0);
  });

  it('WEEKLY sin días elegidos tampoco viaja', async () => {
    const { result } = montarCrear();
    act(() => {
      result.current.alCambiarTitulo('Gimnasio');
      result.current.alCambiarFecha('2026-03-14');
      result.current.alCambiarHora('08:30');
      result.current.alElegirRepeticion('weekly');
      result.current.alCambiarTope('8');
    });

    await act(async () => {
      await result.current.enviar();
    });

    expect(result.current.estado).toMatchObject({ tipo: 'error', campo: 'repeat' });
    expect(pedidos()).toHaveLength(0);
  });

  it('una sola vez manda SOLO { title, localDateTime }: pared sin zona, sin repeat', async () => {
    memoria.responder(`POST /api/seniors/${SENIOR}/activities`, 201, {
      activity: {
        id: '6710f2a41b2c3d4e5f607182',
        seniorId: SENIOR,
        title: 'Caminata matutina',
        scheduledAt: '2026-03-14T13:30:00.000Z',
        timezone: 'America/Bogota',
        status: 'PENDING_APPROVAL',
        createdBy: '507f1f77bcf86cd799439012',
        createdAt: '2026-11-05T20:41:00.000Z',
        updatedAt: '2026-11-05T20:41:00.000Z',
      },
      warnings: [],
    });
    const { result } = montarCrear();
    act(() => {
      result.current.alCambiarTitulo('  Caminata   matutina  ');
      result.current.alCambiarFecha('2026-03-14');
      result.current.alCambiarHora('08:30');
    });

    await act(async () => {
      await result.current.enviar();
    });

    expect(memoria.pedidos[0]).toMatchObject({
      metodo: 'POST',
      url: `/api/seniors/${SENIOR}/activities`,
      cuerpo: { title: 'Caminata matutina', localDateTime: '2026-03-14T08:30' },
    });
    expect(result.current.estado.tipo).toBe('exito');
    expect(alGuardado).toHaveBeenCalledTimes(1);
  });

  it('el tope elegido viaja en repeat: EXACTAMENTE uno, tal como el dominio lo normalizó', async () => {
    memoria.responder(`POST /api/seniors/${SENIOR}/activities`, 201, {
      activity: { id: 'x' },
      occurrences: [{ id: 'x' }],
      warnings: [],
    });
    const { result } = montarCrear();
    act(() => {
      result.current.alCambiarTitulo('Fisioterapia diaria');
      result.current.alCambiarFecha('2026-03-14');
      result.current.alCambiarHora('08:30');
      result.current.alElegirRepeticion('daily');
      result.current.alCambiarTope('10');
    });

    await act(async () => {
      await result.current.enviar();
    });

    expect(memoria.pedidos[0]).toMatchObject({
      cuerpo: {
        title: 'Fisioterapia diaria',
        localDateTime: '2026-03-14T08:30',
        repeat: { type: 'DAILY', maxOccurrences: 10 },
      },
    });
    expect(result.current.estado.tipo).toBe('exito');
  });

  it('WEEKLY manda días ISO y el fin elegido; los días se marcan y se desmarcan', async () => {
    memoria.responder(`POST /api/seniors/${SENIOR}/activities`, 201, {
      activity: { id: 'x' },
      occurrences: [{ id: 'x' }],
      warnings: [],
    });
    const { result } = montarCrear();
    act(() => {
      result.current.alCambiarTitulo('Gimnasio');
      result.current.alCambiarFecha('2026-03-14');
      result.current.alCambiarHora('08:30');
      result.current.alElegirRepeticion('weekly');
      result.current.alTocarDia(1);
    });
    // Desmarcar también existe: el mismo control sin estados escondidos.
    act(() => {
      result.current.alTocarDia(3);
      result.current.alTocarDia(3);
      result.current.alCambiarFechaFin('2026-03-31');
    });

    await act(async () => {
      await result.current.enviar();
    });

    expect(memoria.pedidos[0]).toMatchObject({
      cuerpo: {
        repeat: { type: 'WEEKLY', daysOfWeek: [1], endsAt: '2026-03-31' },
      },
    });
  });

  it('201 con SCHEDULED_IN_PAST es ÉXITO y el sobre trae el aviso, que NO se esconde', async () => {
    memoria.responder(`POST /api/seniors/${SENIOR}/activities`, 201, {
      activity: {
        id: 'x',
        status: 'PENDING_APPROVAL',
        scheduledAt: '2025-01-02T13:30:00.000Z',
      },
      warnings: [{ code: 'SCHEDULED_IN_PAST', message: 'La fecha y hora agendadas ya pasaron' }],
    });
    const { result } = montarCrear();
    act(() => {
      result.current.alCambiarTitulo('La que se me olvidó registrar');
      result.current.alCambiarFecha('2025-01-02');
      result.current.alCambiarHora('08:30');
    });

    await act(async () => {
      await result.current.enviar();
    });

    expect(result.current.estado).toEqual({
      tipo: 'exito',
      sobre: {
        activity: { id: 'x', status: 'PENDING_APPROVAL', scheduledAt: '2025-01-02T13:30:00.000Z' },
        warnings: [{ code: 'SCHEDULED_IN_PAST', message: 'La fecha y hora agendadas ya pasaron' }],
      },
    });
    expect(alGuardado).toHaveBeenCalledTimes(1);
  });

  it('un 400 del contrato sube con SU mensaje y SU campo, y no escribe nada (RG-2)', async () => {
    memoria.responder(`POST /api/seniors/${SENIOR}/activities`, 400, {
      error: {
        code: 'INVALID_REPEAT',
        message: 'La repetición no es válida: revisá el tipo, los días de la semana y el fin de la serie',
        details: { field: 'repeat' },
      },
    });
    const { result } = montarCrear();
    act(() => {
      result.current.alCambiarTitulo('El doble fin');
      result.current.alCambiarFecha('2026-03-14');
      result.current.alCambiarHora('08:30');
      result.current.alElegirRepeticion('daily');
      result.current.alCambiarTope('5');
    });

    await act(async () => {
      await result.current.enviar();
    });

    expect(result.current.estado).toEqual({
      tipo: 'error',
      mensaje: 'La repetición no es válida: revisá el tipo, los días de la semana y el fin de la serie',
      campo: 'repeat',
    });
  });

  it('un 401 avisa al navegador y no deja nada (S12)', async () => {
    memoria.usarSesion({ token: 'jwt-que-dejaba-de-valer' });
    memoria.responder(`POST /api/seniors/${SENIOR}/activities`, 401, {
      error: { code: 'UNAUTHORIZED', message: 'La sesión no es válida' },
    });
    const { result } = montarCrear();
    act(() => {
      result.current.alCambiarTitulo('Caminata');
      result.current.alCambiarFecha('2026-03-14');
      result.current.alCambiarHora('08:30');
    });

    await act(async () => {
      await result.current.enviar();
    });

    expect(result.current.estado).toEqual({ tipo: 'sesionVencida' });
    expect(alSesionVencida).toHaveBeenCalledTimes(1);
  });

  it('sin conexión no se disfraza de error del contrato (RG-4)', async () => {
    memoria.cortar(`POST /api/seniors/${SENIOR}/activities`);
    const { result } = montarCrear();
    act(() => {
      result.current.alCambiarTitulo('Caminata');
      result.current.alCambiarFecha('2026-03-14');
      result.current.alCambiarHora('08:30');
    });

    await act(async () => {
      await result.current.enviar();
    });

    expect(result.current.estado).toEqual({ tipo: 'error', mensaje: 'sin conexión', campo: null });
  });
});

describe('editar · P17b (HU-015)', () => {
  it('prefierefers título y fecha/hora DE PARED del snapshot de la actividad, repetición sin cambiar', () => {
    const { result } = montarEditar(actividadConsignada());

    expect(result.current.formulario).toEqual({
      titulo: 'Caminata matutina',
      fecha: '2026-03-14',
      hora: '08:30',
      repeticion: 'sin-cambio',
      dias: [],
      fechaFin: '',
      tope: '',
    });
  });

  it('un PATCH sin cambios no se envía: mejor bloquear local que un 400 garantizado', async () => {
    const { result } = montarEditar(actividadConsignada());

    await act(async () => {
      await result.current.enviar();
    });

    expect(result.current.estado).toMatchObject({ tipo: 'error', mensaje: 'Todavía no hay nada que editar', campo: null });
    expect(pedidos()).toHaveLength(0);
  });

  it('manda SÓLO lo que cambió: título y localDateTime, la regla de la serie queda intacta', async () => {
    memoria.responder(`PATCH /api/seniors/${SENIOR}/activities/${ACTIVIDAD_ID}`, 200, {
      activity: { id: ACTIVIDAD_ID },
      occurrences: [{ id: ACTIVIDAD_ID }],
      warnings: [],
    });
    const { result } = montarEditar(actividadConsignada());
    act(() => {
      result.current.alCambiarTitulo('Caminata con bastón');
      result.current.alCambiarHora('09:00');
    });

    await act(async () => {
      await result.current.enviar();
    });

    expect(memoria.pedidos[0]).toMatchObject({
      metodo: 'PATCH',
      url: `/api/seniors/${SENIOR}/activities/${ACTIVIDAD_ID}`,
      cuerpo: { title: 'Caminata con bastón', localDateTime: '2026-03-14T09:00' },
    });
    expect(result.current.estado.tipo).toBe('exito');
    expect(alGuardado).toHaveBeenCalledTimes(1);
  });

  it('ONCE elegido manda { repeat: { type: ONCE } } con la MISMA hora de pared', async () => {
    memoria.responder(`PATCH /api/seniors/${SENIOR}/activities/${ACTIVIDAD_ID}`, 200, {
      activity: { id: ACTIVIDAD_ID },
      occurrences: [{ id: ACTIVIDAD_ID }],
      warnings: [],
    });
    const { result } = montarEditar(actividadConsignada());
    act(() => {
      result.current.alElegirRepeticion('once');
    });

    await act(async () => {
      await result.current.enviar();
    });

    expect(memoria.pedidos[0]).toMatchObject({
      cuerpo: { repeat: { type: 'ONCE' } },
    });
  });

  it('una serie nueva sin fin no viaja: la MISMA regla en el parche', async () => {
    const { result } = montarEditar(actividadConsignada());
    act(() => {
      result.current.alElegirRepeticion('weekly');
      result.current.alTocarDia(2);
    });

    await act(async () => {
      await result.current.enviar();
    });

    expect(result.current.estado).toMatchObject({ tipo: 'error', campo: 'repeat' });
    expect(pedidos()).toHaveLength(0);
  });

  it('el 409 ACTIVITY_EDIT_CLOSED sube con SU mensaje (RG-2: la serie ya es toda historia)', async () => {
    memoria.responder(`PATCH /api/seniors/${SENIOR}/activities/${ACTIVIDAD_ID}`, 409, {
      error: {
        code: 'ACTIVITY_EDIT_CLOSED',
        message: 'La actividad no tiene ocurrencias de hoy en adelante que se puedan editar',
      },
    });
    const { result } = montarEditar(actividadConsignada());
    act(() => {
      result.current.alCambiarTitulo('Cambiar lo pasado');
    });

    await act(async () => {
      await result.current.enviar();
    });

    expect(result.current.estado).toEqual({
      tipo: 'error',
      mensaje: 'La actividad no tiene ocurrencias de hoy en adelante que se puedan editar',
      campo: null,
    });
  });

  it('un 401 de la edición avisa al navegador (S12)', async () => {
    memoria.usarSesion({ token: 'jwt-que-dejaba-de-valer' });
    memoria.responder(`PATCH /api/seniors/${SENIOR}/activities/${ACTIVIDAD_ID}`, 401, {
      error: { code: 'UNAUTHORIZED', message: 'La sesión no es válida' },
    });
    const { result } = montarEditar(actividadConsignada());
    act(() => {
      result.current.alCambiarTitulo('Caminata editable');
    });

    await act(async () => {
      await result.current.enviar();
    });

    expect(result.current.estado).toEqual({ tipo: 'sesionVencida' });
    expect(alSesionVencida).toHaveBeenCalledTimes(1);
  });
});
