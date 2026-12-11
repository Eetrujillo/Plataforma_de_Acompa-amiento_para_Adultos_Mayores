import { useCallback, useRef, useState } from 'react';
import { ErrorDelContrato, ErrorSinConexion } from '../../../compartido/http/errores';
import type { DatosAltaPerfil, GrupoSanguineo, PerfilSenior } from '../datos/puertoPerfiles';
import { MAX_ITEMS_DE_LISTA, MAX_LARGO_DE_ITEM } from '../datos/puertoPerfiles';
import { campoDeAlta, type CampoDeAlta } from '../dominio/campoDeAlta';
import { ZONA_POR_DEFECTO, type ZonaDePerfiles } from '../dominio/zonas';

/**
 * Gancho del alta del perfil del adulto mayor (P6, T3). El alta es SÓLO
 * creación (S9): el contrato no tiene PUT/PATCH y acá no se simula edición
 * con un segundo POST. El cuerpo viaja tal como se eligió (S5, S8): la zona
 * es la de la lista cerrada, con Bogotá por defecto, y el grupo sanguíneo el
 * de la enumeración del contrato. Un 400 del contrato muestra SU mensaje
 * junto a SU campo y NO guarda nada (S6, S8); un 401 avisa al navegador (S12).
 */
export type EstadoAlta =
  | { tipo: 'escribiendo' }
  | { tipo: 'enviando' }
  | { tipo: 'exito'; perfil: PerfilSenior }
  | { tipo: 'error'; mensaje: string; campo: CampoDeAlta | null }
  | { tipo: 'sesionVencida' };

export interface FormularioAlta {
  fullName: string;
  zona: ZonaDePerfiles;
  grupo: GrupoSanguineo | null;
  alergias: string[];
  condiciones: string[];
  medicaciones: string[];
  borradorAlergia: string;
  borradorCondicion: string;
  borradorMedicacion: string;
  contacto: { fullName: string; phone: string };
}

export interface PuertosAltaPerfil {
  crear(datos: DatosAltaPerfil): Promise<PerfilSenior>;
  /** S5: avisar el 201; el navegador vuelve al panel y lo RECARGA —sin agregar a mano—. */
  alCreadoElPerfil(perfil: PerfilSenior): void | Promise<void>;
  /** S12: el navegador limpia la bóveda del cuidador y vuelve al login. */
  alSesionVencida(): void | Promise<void>;
}

export function useAltaPerfil(puertos: PuertosAltaPerfil): {
  estado: EstadoAlta;
  formulario: FormularioAlta;
  cambiarNombre(valor: string): void;
  cambiarContactoNombre(valor: string): void;
  cambiarContactoTelefono(valor: string): void;
  cambiarBorrador(lista: 'alergia' | 'condicion' | 'medicacion', valor: string): void;
  elegirZona(zona: ZonaDePerfiles): void;
  elegirGrupo(grupo: GrupoSanguineo): void;
  agregar(lista: 'alergias' | 'condiciones' | 'medicaciones'): void;
  quitar(lista: 'alergias' | 'condiciones' | 'medicaciones', indice: number): void;
  enviar(): void;
} {
  const [estado, setEstado] = useState<EstadoAlta>({ tipo: 'escribiendo' });
  const [formulario, setFormulario] = useState<FormularioAlta>({
    fullName: '',
    // S8: el perfil nace con Bogotá y la zona se ELIGE explícitamente de la
    // lista cerrada; una elegida nunca se reescribe por su cuenta.
    zona: ZONA_POR_DEFECTO,
    grupo: null,
    alergias: [],
    condiciones: [],
    medicaciones: [],
    borradorAlergia: '',
    borradorCondicion: '',
    borradorMedicacion: '',
    contacto: { fullName: '', phone: '' },
  });
  const enVuelo = useRef(false);

  const cambiarNombre = useCallback((valor: string): void => {
    setFormulario(prev => ({ ...prev, fullName: valor }));
  }, []);

  const cambiarContactoNombre = useCallback((valor: string): void => {
    setFormulario(prev => ({
      ...prev,
      contacto: { ...prev.contacto, fullName: valor },
    }));
  }, []);

  const cambiarContactoTelefono = useCallback((valor: string): void => {
    setFormulario(prev => ({
      ...prev,
      contacto: { ...prev.contacto, phone: valor },
    }));
  }, []);

  const cambiarBorrador = useCallback(
    (lista: 'alergia' | 'condicion' | 'medicacion', valor: string): void => {
      setFormulario(prev => {
        if (lista === 'alergia') {
          return { ...prev, borradorAlergia: valor };
        }
        if (lista === 'condicion') {
          return { ...prev, borradorCondicion: valor };
        }
        return { ...prev, borradorMedicacion: valor };
      });
    },
    [],
  );

  const elegirZona = useCallback((zona: ZonaDePerfiles): void => {
    // S8: el valor del formulario ES la elección de la lista cerrada.
    setFormulario(prev => ({ ...prev, zona }));
  }, []);

  const elegirGrupo = useCallback((grupo: GrupoSanguineo): void => {
    // S6: el grupo nace de la enumeración cerrada del contrato.
    setFormulario(prev => ({ ...prev, grupo }));
  }, []);

  /**
   * S6: los topes del contrato valen también en el cliente — máximo 20
   * ítems de un máximo de 80 caracteres, sin ítems vacíos. Un ítem fuera de
   * esos límites no entra (la pantalla deja el botón deshabilitado): la
   * decisión final sigue siendo del servidor.
   */
  const agregar = useCallback((lista: 'alergias' | 'condiciones' | 'medicaciones'): void => {
    setFormulario(prev => {
      const borrador =
        lista === 'alergias'
          ? prev.borradorAlergia
          : lista === 'condiciones'
            ? prev.borradorCondicion
            : prev.borradorMedicacion;
      const item = borrador.trim();
      const actuales = prev[lista];
      if (item === '' || item.length > MAX_LARGO_DE_ITEM || actuales.length >= MAX_ITEMS_DE_LISTA) {
        return prev as FormularioAlta;
      }
      const enCasa =
        lista === 'alergias'
          ? { borradorAlergia: '' }
          : lista === 'condiciones'
            ? { borradorCondicion: '' }
            : { borradorMedicacion: '' };
      return { ...prev, [lista]: [...actuales, item], ...enCasa } as FormularioAlta;
    });
  }, []);

  const quitar = useCallback(
    (lista: 'alergias' | 'condiciones' | 'medicaciones', indice: number): void => {
      setFormulario(prev => ({ ...prev, [lista]: prev[lista].filter((_, i) => i !== indice) }));
    },
    [],
  );

  const enviar = useCallback(async (): Promise<void> => {
    if (enVuelo.current) {
      return;
    }
    // RFN del alta: mientras vuela, el segundo toque queda fuera.
    enVuelo.current = true;
    setEstado({ tipo: 'enviando' });
    // S6: sin grupo elegido el campo no viaja; no se inventa un valor del enum.
    const datos: DatosAltaPerfil = {
      fullName: formulario.fullName,
      // S8: tal cual se eligió, sin reescrituras.
      timezone: formulario.zona,
      allergies: formulario.alergias,
      conditions: formulario.condiciones,
      medications: formulario.medicaciones,
      emergencyContact: formulario.contacto,
    };
    if (formulario.grupo !== null) {
      datos.bloodType = formulario.grupo;
    }
    try {
      const perfil = await puertos.crear(datos);
      enVuelo.current = false;
      setEstado({ tipo: 'exito', perfil });
      // S5: el navegador decide el regreso; el panel recarga contra el
      // servidor. El alta no lista ni agrega nada a mano.
      puertos.alCreadoElPerfil(perfil);
      return;
    } catch (error) {
      enVuelo.current = false;
      if (error instanceof ErrorDelContrato) {
        if (error.estado === 401) {
          // S12: nada guardado, el navegador cierra la sesión.
          setEstado({ tipo: 'sesionVencida' });
          puertos.alSesionVencida();
          return;
        }
        // RG-2 / S6: SU mensaje, junto al campo que el contrato señala.
        setEstado({
          tipo: 'error',
          mensaje: error.message,
          campo: campoDeAlta({ codigo: error.codigo, campo: error.campo }),
        });
        return;
      }
      setEstado({
        tipo: 'error',
        mensaje: error instanceof ErrorSinConexion ? error.message : 'sin conexión',
        campo: null,
      });
    }
    // El formulario entra por los puertos; se reconstruye en cada tipeo y
    // en cada cambio de puerto, así el cuerpo del envío siempre es el actual.
  }, [formulario, puertos]);

  return {
    estado,
    formulario,
    cambiarNombre,
    cambiarContactoNombre,
    cambiarContactoTelefono,
    cambiarBorrador,
    elegirZona,
    elegirGrupo,
    agregar,
    quitar,
    enviar,
  };
}
