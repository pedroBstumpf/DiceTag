/**
 * Mundos: cada um é um Worldbuild separado do dono, guardado no servidor (os itens, pastas, NPCs e
 * raças de um cenário). Cada mesa se passa num mundo (`GameTable.worldId`) e a aba Lore dela mostra
 * os itens dele. O servidor também usa este limite (`server/src/domain`).
 */

/** Limite inicial de mundos por dono. */
export const MAX_WORLDS = 2;
