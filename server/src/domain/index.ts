/**
 * Regras de domínio COMPARTILHADAS com o front-end: as mesmas funções puras que o navegador usa
 * (comandos da mesa, permissões, rolagem, paredes), importadas direto de `src/app`.
 *
 * Por que importar em vez de copiar: o servidor aplica exatamente a mesma função que o cliente
 * (SPEC.md §1), então os dois chegam ao mesmo estado, e uma correção vale para os dois lados.
 * Esses arquivos não dependem de Angular (regra do projeto: `state/` e `utils/` são puros).
 *
 * Só este arquivo conhece os caminhos do front-end: se a estrutura mudar, ajuste aqui.
 */

import { rollDice as rollDiceShared, type Random, type TagLevels } from '../../../src/app/features/game-table/utils/dice';
import type { RollConfig } from '../../../src/app/core/models/table-session.model';

export { TABLE_COMMANDS, applyCommand, type TableCommand, type TableCommandType } from '../../../src/app/features/game-table/state/commands';
export { EMPTY_STATE, normalizeState } from '../../../src/app/features/game-table/state/table-state';
export {
  canEdit,
  canEditStatusMax,
  canEditTableItem,
  canRemoveFixedFx,
  canSeeLoreItem,
  controlsNpc,
  isGuildMember,
  ownsCharacter,
  sheetAccess,
  sheetEditNoticeVisible,
  wallsBlockMovement,
  type Viewer,
} from '../../../src/app/features/game-table/state/permissions';
export { findPlacement, levelOf, tokenSheetPlacement } from '../../../src/app/features/game-table/state/helpers';
export { clampLevelIn } from '../../../src/app/features/game-table/state/levels';
export { findDrop, isDocumentDrop } from '../../../src/app/features/game-table/state/drops';
export { canHoldDocument } from '../../../src/app/features/game-table/state/documents';
export { layerOf, withLayer } from '../../../src/app/features/game-table/state/layers';
export { updatePresented, type Presentation, type PresentationChange } from '../../../src/app/features/game-table/state/presentation';
export { inventoryHolder } from '../../../src/app/features/game-table/state/inventory';
export { worldItemRefs } from '../../../src/app/features/game-table/state/lore';
export { applyFieldPatch, applySheetPatch, sheetPatchOf, type SheetPatch } from '../../../src/app/features/game-table/state/sheets';
export { guildPatchOf, type GuildPatch } from '../../../src/app/features/game-table/state/guilds';
export {
  GUILD_LISTS,
  SHEET_LISTS,
  applyListPatch,
  splitListFields,
  type ListPatch,
} from '../../../src/app/core/utils/sheet-lists';
export { skillSlotsChangeAllowed } from '../../../src/app/features/game-table/state/skills';
export { addedRefs, canPinToQuickbar, ownQuickbars } from '../../../src/app/features/game-table/state/quickbar';
export { MAX_SKILLS, SKILL_NAME_MAX, SKILL_TEXT_MAX, type Skill } from '../../../src/app/core/models/skill.model';
export {
  GUILD_RANK_MAX_MEMBERS,
  GUILD_RESEARCH_COUNT,
  GUILD_STATUS_BARS,
  guildAsSheet,
  normalizeGuild,
  withGuildBars,
  type GuildRank,
  type GuildSheet,
} from '../../../src/app/core/models/guild.model';
export { equippedTagLevels, quantityOf, type ItemSources } from '../../../src/app/features/game-table/utils/inventory';
export { isTokenLocked, resolveToken, type ResolvedToken } from '../../../src/app/features/game-table/state/tokens';
export {
  chatVisibleTo,
  isPointVisible,
  sameVisionSources,
  visibleChat,
  visibleDoorsFor,
  visibleDropsFor,
  visibleNotesFor,
  visibleStrokesFor,
  visibleTokensFor,
  visionPolygonsOf,
  visionSourcesOf,
  type FogView,
  type VisionSource,
} from '../../../src/app/features/game-table/state/player-view';
export { baseTagId, levelUpText, manaCost, studyGain, trainStudy, type TagLevels } from '../../../src/app/features/game-table/utils/dice';
export { studyEventsText, trainSheetStudies } from '../../../src/app/features/game-table/utils/studies';
export { movePathBlocked } from '../../../src/app/features/game-table/utils/walls';
export { doorSeen, wallsToSegments, type Segment } from '../../../src/app/features/game-table/utils/visibility';
export { decodeMask, nextExplored, type ExploredMask } from '../../../src/app/features/game-table/utils/fog-memory';
export { applyRace, type RaceChoice } from '../../../src/app/features/game-table/utils/race';
export {
  MAX_VOICE_ID,
  VOICE_MAX_OPUS_BYTES,
  encodeClientFrame,
  encodeRelayFrame,
  parseClientFrame,
  parseRelayFrame,
  type ClientVoiceFrame,
} from '../../../src/app/features/game-table/utils/voice-frame';
export type { Point } from '../../../src/app/core/models/geometry.model';

export {
  AUTOMATION_ICONS,
  CHALLENGE_MAX_LEVEL,
  CHALLENGE_MIN_LEVEL,
  CHALLENGE_MIN_WIDTH,
  MAX_SCENE_TAGS,
  SCENE_TAG_MAX_LEVEL,
  SCENE_TAG_MIN_LEVEL,
  SCENE_TAG_NAME_MAX,
  DICE_KINDS,
  FX_KINDS,
  GOAL_STEPS,
  MANA_BAR,
  MAX_CHAT_MESSAGES,
  MAX_NOTE_PAGES,
  MAX_TOKEN_SIZE,
  MIN_TOKEN_SIZE,
  NPC_TOKEN_SHEET,
  QUICKBAR_COUNT,
  QUICKBAR_SLOTS,
  SHEET_MAX_LEVEL,
  SHEET_MAX_THEME_TAGS,
  SHEET_STORY_POINTS,
  SHEET_STUDY_COUNT,
  SHEET_THEME_COUNT,
  STATUS_BARS,
  STREAMER_DEFAULTS,
  STREAMER_MAX_HOLD,
  STREAMER_MIN_HOLD,
  defaultToken,
  hasSheet,
  isDown,
  normalizeSheet,
  withStatusBars,
  type CharacterSheet,
  type CharacterStudy,
  type InventoryEntry,
  type Quickbar,
  type QuickbarRef,
  type ChatMessage,
  type DoorWall,
  type ExploredData,
  type RollConfig,
  type RollResult,
  type Scene,
  type TableEntry,
  type TableRole,
  type TableState,
  type TokenBar,
  type TokenPlacement,
  type TokenSettings,
  type Wall,
} from '../../../src/app/core/models/table-session.model';
export { MAX_WORLDS } from '../../../src/app/core/models/world.model';
export { RICH_TEXT_IMAGE_ATTR, collectBlobIds } from '../../../src/app/core/utils/blob-refs';
export { TABLE_ACCENTS } from '../../../src/app/core/models/game-table.model';
export { npcSheetOf, npcTokenOf, raceTraitsOf, type WorldItem } from '../../../src/app/core/models/world-item.model';

// --- Adaptações do servidor ------------------------------------------------------

/**
 * `rollDice` do front com o sorteio OBRIGATÓRIO: no front ele usa `Math.random` quando ninguém
 * passa o gerador, e no servidor toda rolagem precisa do gerador criptográfico
 * (BACKEND_SECURITY.md §4.4). Sem gerador, lança em vez de cair no padrão.
 */
export function rollDice(roll: RollConfig, random: Random, levels?: TagLevels): ReturnType<typeof rollDiceShared> {
  if (typeof random !== 'function') throw new Error('rolagem no servidor sem gerador de números aleatórios');
  return rollDiceShared(roll, random, levels);
}
