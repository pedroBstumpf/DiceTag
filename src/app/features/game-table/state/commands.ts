import { TableState } from '../../../core/models/table-session.model';
import { addChallenge, removeChallenge, updateChallenge } from './challenges';
import { addChatMessage, clearChat } from './chat';
import { addEntry, assignEntry, removeEntry, setSoundMaster, setSoundPlaying, stopAllSounds, updateEntry } from './entries';
import { addWall, removeWall, setDoorOpen, setExplored, setFog, setFogMemory, setMapSize, updateWall } from './fog';
import { addStroke, eraseStrokes, restoreStrokes } from './drawings';
import { addDrop, moveDrop, removeDrop, setDropOrder, setDropQuantity, updateDrop } from './drops';
import { addFixedFx, clearFixedFx, removeFixedFx } from './fixed-fx';
import { patchGuild, setGuildMembers } from './guilds';
import { pickUpDocument } from './documents';
import { dropFromInventory, pickUpDrop, transferItem } from './inventory';
import { setDropLayer, setTokenLayer } from './layers';
import { addLevel, removeLevel, renameLevel, setLevelImage, setPlayerLevel } from './levels';
import { addTableItem, setLoreReveal, updateTableItem } from './lore';
import { addNote, removeNote, updateNote } from './notes';
import {
  addScene,
  addSceneFolder,
  moveSceneToFolder,
  removeScene,
  removeSceneFolder,
  renameSceneFolder,
  setActiveScene,
  updateScene,
} from './scenes';
import { setQuickbar } from './quickbar';
import { addSceneTag, removeSceneTag, updateSceneTag } from './scene-tags';
import { patchSheet } from './sheets';
import { addSkill, removeSkill, updateSkill } from './skills';
import { addSoundFolder, moveSoundFolder, moveSoundToFolder, removeSoundFolder, renameSoundFolder } from './sound-folders';
import { addSoundZone, removeSoundZone, updateSoundZone } from './sound-zones';
import { setStreamer } from './streamer';
import {
  moveToken,
  moveTokens,
  placeToken,
  removeToken,
  setTokenLock,
  setTokenOrder,
  setTokenPublic,
  setTokenTransform,
  updatePlacement,
} from './tokens';

/**
 * Catálogo de comandos da mesa: toda alteração do `TableState` é um destes nomes + um payload.
 *
 * Cada comando é uma função pura `(estado, payload) → novo estado`, e o payload é serializável
 * (ids, horários e sorteios já vêm prontos de quem dispara). Isso permite:
 * - testar cada mutação sem Angular (specs em `state/`);
 * - no multiplayer, enviar o comando (`{ type, payload }`) ao servidor em vez da mesa inteira,
 *   e o servidor aplicar a MESMA função para chegar ao mesmo estado.
 */
export const TABLE_COMMANDS = {
  // Cenas e pastas
  addScene,
  updateScene,
  setActiveScene,
  removeScene,
  addSceneFolder,
  renameSceneFolder,
  removeSceneFolder,
  moveSceneToFolder,
  // Camadas do mapa
  addLevel,
  renameLevel,
  setLevelImage,
  removeLevel,
  setPlayerLevel,
  // Arquivos da mesa
  addEntry,
  updateEntry,
  removeEntry,
  // Dono do personagem / quem controla o NPC (só o mestre; null = ninguém)
  assignEntry,
  // Ficha por campo (personagem, NPC da mesa, cópia do token de NPC)
  patchSheet,
  // Ficha de guilda (por campo) e quem faz parte dela (só o mestre)
  patchGuild,
  setGuildMembers,
  setSoundMaster,
  setSoundPlaying,
  stopAllSounds,
  // Pastas da aba Sons (só o mestre)
  addSoundFolder,
  renameSoundFolder,
  moveSoundFolder,
  removeSoundFolder,
  moveSoundToFolder,
  // Tokens
  placeToken,
  updatePlacement,
  moveToken,
  moveTokens,
  removeToken,
  setTokenPublic,
  // Ordem de desenho, trava e transformação (espelhos e giro)
  setTokenOrder,
  setTokenLock,
  setTokenTransform,
  // Camada (Mapa, Tokens, Mestre): só o mestre muda
  setTokenLayer,
  // Itens largados no mapa
  addDrop,
  moveDrop,
  setDropQuantity,
  updateDrop,
  setDropOrder,
  removeDrop,
  setDropLayer,
  // Itens que mudam de lugar (um comando só: nunca valem pela metade)
  transferItem,
  dropFromInventory,
  pickUpDrop,
  pickUpDocument,
  // Névoa e paredes
  setFog,
  setFogMemory,
  setExplored,
  setMapSize,
  addWall,
  updateWall,
  setDoorOpen,
  removeWall,
  // Som ambiente (áreas no mapa, só o mestre)
  addSoundZone,
  updateSoundZone,
  removeSoundZone,
  // Desenhos e anotações
  addStroke,
  eraseStrokes,
  restoreStrokes,
  addNote,
  updateNote,
  removeNote,
  // Efeitos especiais fixos no mapa
  addFixedFx,
  removeFixedFx,
  clearFixedFx,
  // Barras de Desafio (presas à tela, só o mestre)
  addChallenge,
  updateChallenge,
  removeChallenge,
  // Rótulos de Cena (condições que entram nas rolagens, só o mestre)
  addSceneTag,
  updateSceneTag,
  removeSceneTag,
  // Chat
  addChatMessage,
  clearChat,
  // Lore da mesa (pastas reveladas) e itens criados na mesa
  setLoreReveal,
  addTableItem,
  updateTableItem,
  // Modo Streamer (configuração da visão de transmissão, só o mestre)
  setStreamer,
  // Lista de Habilidades da mesa (só o mestre)
  addSkill,
  updateSkill,
  removeSkill,
  // Quickbars de cada conta (a barra inteira; o servidor carimba a conta)
  setQuickbar,
} as const;

/** Nome de um comando da mesa. */
export type TableCommandType = keyof typeof TABLE_COMMANDS;

/** Payload do comando `K`. */
export type TableCommandPayload<K extends TableCommandType> = Parameters<(typeof TABLE_COMMANDS)[K]>[1] & object;

/** Um comando da mesa, pronto para aplicar (ou, no futuro, enviar ao servidor). */
export type TableCommand = { [K in TableCommandType]: { type: K; payload: TableCommandPayload<K> } }[TableCommandType];

/** Aplica um comando ao estado. Comando desconhecido (ex.: de uma versão mais nova) = estado igual. */
export function applyCommand(state: TableState, command: TableCommand): TableState {
  const reducer = TABLE_COMMANDS[command.type] as ((s: TableState, p: unknown) => TableState) | undefined;
  return reducer ? reducer(state, command.payload) : state;
}
