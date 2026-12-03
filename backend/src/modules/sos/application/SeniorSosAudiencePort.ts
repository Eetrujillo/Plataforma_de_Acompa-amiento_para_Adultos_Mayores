/**
 * HU-026/T3 — puerto de la audiencia de una alerta (S5).
 *
 * La audiencia la calcula el SERVIDOR al publicar, de los vínculos `ACTIVE` de
 * `seniorlinks` (C5/L5): la implementación la ofrece el slice seniors (que es
 * quien gobierna los vínculos) sobre su propio repositorio. El cliente no
 * elige nada: no hay protocolo de suscripción que alguien pueda falsificar.
 */
export interface SeniorSosAudiencePort {
  /**
   * S5: ids de usuario que pueden ver la alerta de ese perfil — el propio
   * adulto mayor y todos sus familiares con vínculo `ACTIVE`.
   */
  listAudience(seniorId: string): Promise<string[]>;
}
