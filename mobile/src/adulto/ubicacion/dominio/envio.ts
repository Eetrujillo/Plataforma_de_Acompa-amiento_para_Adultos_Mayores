/**
 * P23 · T2 (S5): el envío periódico del punto. El intervalo es UNA constante
 * nombrada — nunca un número suelto — y la cadencia la maneja el CLIENTE
 * (D3 del contrato: el servidor no programa envíos ni sabe qué cadencia
 * usó el teléfono).
 *
 * Son 10 minutos porque el dueño del producto lo definió así (antes eran
 * 30): el seguimiento tenía que ser más fresco sin depender de la app
 * abierta. No se baja más sin medir porque cada envío enciende el GPS y
 * gasta batería — la batería es el tope real de esta cadencia.
 */
export const INTERVALO_ENVIO_UBICACION_MS = 10 * 60 * 1000;

/**
 * Los estados visibles del envío (S5, S3). `frase` sale del sobre del
 * contrato por `code` (RG-2); cuando el corte lo decidió la pantalla
 * (revocar), la frase es la del producto, no una inventada del sobre.
 */
export type EstadoEnvio =
  | { tipo: 'consultando' }
  | { tipo: 'sinPermiso' }
  | { tipo: 'sinMedicion' }
  | { tipo: 'activo' }
  | { tipo: 'sinConsentimiento'; frase: string | null }
  | { tipo: 'falla'; frase: string };
