/**
 * Ampliação do item no chão com o mouse em cima (`DropsLayer`): o item cresce até um tamanho
 * legível na tela, para ver o que é, em qualquer zoom.
 */

/** Lado que o item ampliado ocupa na tela, em px. */
export const DROP_HOVER_SCREEN_PX = 180;
/** Ampliação mínima (item já grande na tela ainda cresce um pouco, para mostrar o destaque). */
export const DROP_HOVER_MIN_SCALE = 1.5;

/** Fator de escala do item com `screenPx` de lado na tela: até `DROP_HOVER_SCREEN_PX`, no mínimo `DROP_HOVER_MIN_SCALE`. */
export function hoverScale(screenPx: number): number {
  if (!(screenPx > 0)) return DROP_HOVER_MIN_SCALE;
  return Math.max(DROP_HOVER_MIN_SCALE, DROP_HOVER_SCREEN_PX / screenPx);
}
