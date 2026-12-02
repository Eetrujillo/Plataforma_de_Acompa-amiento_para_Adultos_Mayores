import { crearAlmacenEnMemoria, CLAVES } from '../../../compartido/almacen/almacen';
import type { RespuestaRutina } from '../dominio/Actividad';
import { actividadRutina } from './fabricas';
import {
  guardarRutina,
  leerCumplidasLocales,
  leerRutinaGuardada,
} from '../datos/almacenRutina';

/** S6 / SN-13: abrir del almacen local y revalidar después, sin tumbarse. */

describe('almacenRutina · cache local de la rutina (S6, SN-13)', () => {
  const rutina: RespuestaRutina = {
    date: '2024-03-15',
    activities: [
      actividadRutina({ id: 'a-1', scheduledAt: '2024-03-15T08:00:00.000Z' }),
      actividadRutina({ id: 'a-2', scheduledAt: '2024-03-15T15:00:00.000Z' }),
    ],
  };

  it('guarda y vuelve a leer el sobre completo, con su date', () => {
    const almacen = crearAlmacenEnMemoria();

    guardarRutina(almacen, rutina);
    const leida = leerRutinaGuardada(almacen);

    expect(leida).toEqual(rutina);
    expect(leida?.date).toBe('2024-03-15');
    expect(leida?.activities.map(a => a.id)).toEqual(['a-1', 'a-2']);
  });

  it('sin nada guardado responde null (arranque en pantalla de carga)', () => {
    const almacen = crearAlmacenEnMemoria();

    expect(leerRutinaGuardada(almacen)).toBeNull();
  });

  describe('un valor corrupto no tumba la app: se trata como vacío', () => {
    it('texto que no es JSON', () => {
      const almacen = crearAlmacenEnMemoria({ [CLAVES.rutinaDelDia]: 'no soy json {(' });

      expect(leerRutinaGuardada(almacen)).toBeNull();
    });

    it('JSON válido que no tiene la forma del sobre', () => {
      const almacen = crearAlmacenEnMemoria({
        [CLAVES.rutinaDelDia]: JSON.stringify({ date: 42, activities: 'no' }),
      });

      expect(leerRutinaGuardada(almacen)).toBeNull();
    });

    it('JSON que falta el date', () => {
      const almacen = crearAlmacenEnMemoria({
        [CLAVES.rutinaDelDia]: JSON.stringify({ activities: [] }),
      });

      expect(leerRutinaGuardada(almacen)).toBeNull();
    });
  });

  describe('marcas locales de cumplimiento (R4-1)', () => {
    it('va y vuelve: sólo los ids que se marcaron, como conjunto', () => {
      const almacen = crearAlmacenEnMemoria();

      almacen.escribir(
        CLAVES.cumplidasLocales,
        JSON.stringify(['a-1', 'a-2']),
      );

      const cumplidas = leerCumplidasLocales(almacen);
      expect([...cumplidas].sort()).toEqual(['a-1', 'a-2']);
    });

    it('sin marcas guardadas responde un conjunto vacío', () => {
      const almacen = crearAlmacenEnMemoria();

      expect(leerCumplidasLocales(almacen).size).toBe(0);
    });

    it('las marcas corruptas se descartan, no tumban', () => {
      const almacen = crearAlmacenEnMemoria({ [CLAVES.cumplidasLocales]: '{(' });
      expect(leerCumplidasLocales(almacen).size).toBe(0);

      const conBasura = crearAlmacenEnMemoria({
        [CLAVES.cumplidasLocales]: JSON.stringify(['a-1', 7, { id: 'x' }, 'a-2']),
      });
      const filtradas = leerCumplidasLocales(conBasura);
      expect([...filtradas].sort()).toEqual(['a-1', 'a-2']);
    });
  });
});
