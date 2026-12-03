import {
  fichaDelCuerpo,
  FichaFueraDeContrato,
  type FichaMedica,
} from '../../dominio/fichaMedica';

/**
 * P15 S1/S2: la proyección son EXACTAMENTE cinco campos y el cliente los pasa
 * tal como llegan — no omite alergias «por prudencia» ni inventa lo que el
 * contrato no manda. P15 S7 puede darse: una ficha a la que el contrato no trae contacto.
 * RN-2/S5: una respuesta fuera del contrato se rechaza, no se interpreta.
 */

const PROYECCION_COMPLETA = {
  bloodType: 'O+',
  allergies: ['penicilina'],
  conditions: ['hipertensión'],
  medications: ['losartán'],
  emergencyContact: { fullName: 'Ana Pérez', phone: '+573001234567' },
};

function cuerpo(parcial: Record<string, unknown> = {}): unknown {
  return { ...PROYECCION_COMPLETA, ...parcial };
}

describe('fichas del sobre · la proyección pasa tal como viene', () => {
  it('los cinco campos llegan completos y EXACTAMENTE esos cinco quedan', () => {
    const ficha = fichaDelCuerpo(cuerpo());

    // Ni inventa ni agrega: la ficha aloja cinco.
    expect(Object.keys(ficha).sort()).toEqual([
      'allergies',
      'bloodType',
      'conditions',
      'emergencyContact',
      'medications',
    ]);
    const caja: FichaMedica = ficha;
    expect(caja).toEqual(PROYECCION_COMPLETA);
  });

  it('los arreglos vacíos pasan igual: vaciar no es omitir el campo', () => {
    const ficha = fichaDelCuerpo(
      cuerpo({ allergies: [], conditions: [], medications: [] }),
    );

    expect(ficha.allergies).toEqual([]);
    expect(ficha.conditions).toEqual([]);
    expect(ficha.medications).toEqual([]);
    expect(ficha.emergencyContact).toEqual(PROYECCION_COMPLETA.emergencyContact);
  });

  it('sin contacto el cuerpo también es ficha: vale para P13 (S7)', () => {
    const ficha = fichaDelCuerpo(
      cuerpo({ emergencyContact: null }),
    );
    expect(ficha.emergencyContact).toBeNull();
  });

  it('el contacto con su fullName y su número interno sin cambios (S8)', () => {
    const ficha = fichaDelCuerpo(
      cuerpo({ emergencyContact: { fullName: 'Ana María Pérez', phone: '+57 300-123-4567' } }),
    );

    expect(ficha.emergencyContact).toEqual({
      fullName: 'Ana María Pérez',
      phone: '+57 300-123-4567',
    });
  });

  it('cuerpo inexistente, no objeto o 42: rechaza, no interpreta', () => {
    expect(() => fichaDelCuerpo(undefined)).toThrow(FichaFueraDeContrato);
    expect(() => fichaDelCuerpo(null)).toThrow(FichaFueraDeContrato);
    expect(() => fichaDelCuerpo('la ficha')).toThrow(FichaFueraDeContrato);
  });

  it('campo del contrato ausente o del tipo equivocado: rechaza (S5)', () => {
    expect(() => fichaDelCuerpo(cuerpo({ bloodType: undefined }))).toThrow(
      FichaFueraDeContrato,
    );
    expect(() => fichaDelCuerpo(cuerpo({ bloodType: 3 }))).toThrow(FichaFueraDeContrato);
    expect(() => fichaDelCuerpo(cuerpo({ allergies: 'penicilina' }))).toThrow(
      FichaFueraDeContrato,
    );
    expect(() => fichaDelCuerpo(cuerpo({ medications: ['losartán', 42] }))).toThrow(
      FichaFueraDeContrato,
    );
    expect(() => fichaDelCuerpo(cuerpo({ conditions: null }))).toThrow(
      FichaFueraDeContrato,
    );
  });

  it('un contacto malformado no es «sin contacto»: es una respuesta del contrato rota', () => {
    expect(() => fichaDelCuerpo(cuerpo({ emergencyContact: { fullName: 42 } }))).toThrow(
      FichaFueraDeContrato,
    );
    expect(() => fichaDelCuerpo(cuerpo({ emergencyContact: 'Ana Pérez' }))).toThrow(
      FichaFueraDeContrato,
    );
  });

  it('un contacto EN BLANCO no abre un intent muerto «Llamar a «tel:»: rechaza (S7)', () => {
    expect(() =>
      fichaDelCuerpo(cuerpo({ emergencyContact: { fullName: '', phone: '' } })),
    ).toThrow(FichaFueraDeContrato);
    // También con sólo blancos: en pantalla ninguna lada valida, y el marcador
    // del sistema tampoco.
    expect(() =>
      fichaDelCuerpo(cuerpo({ emergencyContact: { fullName: 'Ana', phone: '   ' } })),
    ).toThrow(FichaFueraDeContrato);
  });
});
