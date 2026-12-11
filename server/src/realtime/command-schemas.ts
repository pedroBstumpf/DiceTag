import { z } from 'zod';
import {
  CHALLENGE_MAX_LEVEL,
  CHALLENGE_MIN_LEVEL,
  CHALLENGE_MIN_WIDTH,
  FX_KINDS,
  GOAL_STEPS,
  GUILD_RANK_MAX_MEMBERS,
  GUILD_RESEARCH_COUNT,
  MAX_SCENE_TAGS,
  MAX_TOKEN_SIZE,
  MIN_TOKEN_SIZE,
  QUICKBAR_COUNT,
  QUICKBAR_SLOTS,
  SCENE_TAG_MAX_LEVEL,
  SCENE_TAG_MIN_LEVEL,
  SCENE_TAG_NAME_MAX,
  SHEET_MAX_LEVEL,
  SHEET_MAX_THEME_TAGS,
  SHEET_STORY_POINTS,
  SHEET_STUDY_COUNT,
  SHEET_THEME_COUNT,
  SKILL_NAME_MAX,
  SKILL_TEXT_MAX,
  STATUS_BARS,
  STREAMER_MAX_HOLD,
  STREAMER_MIN_HOLD,
  type GUILD_LISTS,
  type SHEET_LISTS,
  type CharacterSheet,
  type GuildSheet,
  type TableCommandType,
} from '../domain';
import { idSchema as id } from '../lib/ids';
import { cleanRichText } from '../security/rich-text';

/**
 * Formato aceito do payload de cada comando da mesa (o mesmo que o front-end monta em
 * `TableSessionService.dispatch`). Todo objeto é `strictObject` (campo desconhecido = comando
 * recusado), todo texto e toda lista têm tamanho máximo e todo número tem faixa — inclusive a
 * ficha, com os limites das regras do jogo (tags de 1 a 6, defeitos de -1 a -6…).
 *
 * `satisfies Record<TableCommandType, …>`: se o front-end ganhar um comando novo sem esquema
 * aqui, o servidor nem compila — nenhum comando passa sem validação. O mesmo vale para um campo
 * novo na ficha (`SHEET_SCHEMA_IS_COMPLETE`).
 */

// --- Peças -------------------------------------------------------------------

/** Coordenada do mapa (px). Limite largo, só para barrar valores absurdos. */
const coord = z.number().min(-1e6).max(1e6);
const point = z.strictObject({ x: coord, y: coord });
/** Cores sempre em hexadecimal (paletas e seletor de cor do front-end). */
const color = z.string().regex(/^#[0-9a-fA-F]{3,8}$/, 'cor inválida');
const level = z.int().min(0).max(10);
const text = (max: number) => z.string().max(max);
const size = z.number().min(MIN_TOKEN_SIZE).max(MAX_TOKEN_SIZE);
const timestamp = z.number().int().min(0).max(8.64e15);
const accountId = z.string().max(64);
export const fxKindSchema = z.enum(FX_KINDS.map((f) => f.id) as [string, ...string[]]);

export const tagSchema = z.strictObject({ id, text: text(100), color, level: z.int().min(-99).max(99).optional() });
export const barSchema = z.strictObject({
  id,
  label: text(60),
  value: z.number().min(-1e6).max(1e6),
  max: z.number().min(0).max(1e6),
  color,
});
const vision = z.strictObject({ enabled: z.boolean(), range: z.number().min(0).max(10_000) });
const tokenSettings = z.strictObject({
  blobId: id.optional(),
  size,
  vision,
  speed: z.number().min(0.1).max(100).optional(),
  bars: z.array(barSchema).max(20),
  tags: z.array(tagSchema).max(50),
});

const inventoryEntry = z.strictObject({
  id,
  itemId: id,
  table: z.boolean().optional(),
  name: text(200).optional(),
  tags: z.array(tagSchema).max(50).optional(),
  description: text(20_000).optional(),
  blobId: id.optional(),
  price: z.number().min(0).max(1e9).optional(),
  quantity: z.int().min(0).max(1e6).optional(),
  equipped: z.boolean().optional(),
});

// --- Ficha ---------------------------------------------------------------------

const sheetLevel = z.int().min(1).max(SHEET_MAX_LEVEL);
const goalSteps = z.int().min(0).max(GOAL_STEPS);
// Aspecto: até dois espaços de Habilidade da mesa (null = vazio; a regra do jogador fica em `playerSheetChange`)
const themeTag = z.strictObject({ id, text: text(100), level: sheetLevel, magic: z.boolean().optional(), skills: z.array(id.nullable()).max(2).optional() });
const flaw = z.strictObject({ id, text: text(100), level: z.int().min(-SHEET_MAX_LEVEL).max(-1), magic: z.boolean().optional() });
const theme = z.strictObject({
  id,
  name: text(100),
  tags: z.array(themeTag).max(SHEET_MAX_THEME_TAGS),
  flaws: z.array(flaw).max(SHEET_MAX_THEME_TAGS).optional(),
  goal: text(1000).optional(),
  goalProgress: goalSteps.optional(),
  goalAbandon: goalSteps.optional(),
});
/** Relação (personagem, NPC e guilda): positiva (1 a 6) ou negativa (-1 a -6). */
const relation = z.strictObject({
  id,
  name: text(100),
  level: z.int().min(-SHEET_MAX_LEVEL).max(SHEET_MAX_LEVEL).refine((n) => n !== 0, 'nível 0'),
  description: text(4000),
});
/** Texto rico (HTML do editor): chega limpo ao comando (só as tags e os atributos do editor). */
const richText = (max: number) => z.string().max(max).transform(cleanRichText);
const notePage = z.strictObject({ id, title: text(100), content: richText(200_000) });
/** Estudo/Treino; `tagId` = Aspecto ou Defeito que ele treina (ausente = estudo livre). */
const study = z.strictObject({ id, text: text(200), sa: z.int().min(0).max(1e6), sn: z.int().min(0).max(1e6), tagId: id.optional() });
const statusMods = z.partialRecord(z.enum(STATUS_BARS.map((s) => s.id) as [string, ...string[]]), z.int().min(-1000).max(1000));
const appliedRace = z.strictObject({ labels: z.array(text(100)).max(50), mods: statusMods });
const raceRef = z.strictObject({ id });

const appliedRaces = z.strictObject({ race: appliedRace.optional(), subrace: appliedRace.optional() });
/** Tamanho e Idade da ficha: o número da opção, de 1 a 6 (SHEET_SIZES, SHEET_AGES). */
const sheetScale = z.int().min(1).max(6);
const sheetFields = {
  race: text(100),
  subrace: text(100),
  raceRef: raceRef.optional(),
  subraceRef: raceRef.optional(),
  appliedRaces: appliedRaces.optional(),
  size: sheetScale.optional(),
  age: sheetScale.optional(),
  labels: z.array(text(100)).max(50),
  relations: z.array(relation).max(100),
  themes: z.array(theme).max(SHEET_THEME_COUNT),
  inventory: z.array(inventoryEntry).max(500),
  notes: z.array(notePage).max(100),
  // Número, não inteiro: o preço de um item (abaixo) pode ter centavos e sai dos Eiros na compra
  eiros: z.number().min(0).max(1e9),
  studies: z.array(study).max(SHEET_STUDY_COUNT),
  /** Pontos de Estória preenchidos: inteiro de 0 a SHEET_STORY_POINTS. */
  storyPoints: z.int().min(0).max(SHEET_STORY_POINTS).optional(),
};

/** Esquema de cada campo da ficha: confere a lista inteira depois de juntar a diferença por item. */
export const SHEET_FIELD_SCHEMAS: Readonly<Record<string, z.ZodType>> = sheetFields;

/** Ficha (personagem, NPC e cópia de token de NPC). Campos ausentes recebem o padrão em `normalizeSheet`. */
export const sheetSchema = z.strictObject(sheetFields).partial();

/** Campos alterados de uma ficha (`patchSheet`); `null` apaga os campos opcionais (raça escolhida, tamanho, idade). */
export const sheetPatchSchema = z
  .strictObject({
    ...sheetFields,
    raceRef: raceRef.nullable(),
    subraceRef: raceRef.nullable(),
    appliedRaces: appliedRaces.nullable(),
    size: sheetScale.nullable(),
    age: sheetScale.nullable(),
  })
  .partial();

/** Ficha como chega do cliente (já validada; fichas antigas podem não ter todos os campos). */
export type SheetInput = z.infer<typeof sheetSchema>;

/** Mesmas chaves nos dois tipos? */
type SameKeys<A, B> = [Exclude<keyof A, keyof B> | Exclude<keyof B, keyof A>] extends [never] ? true : false;
/** Só compila se o esquema tiver exatamente os campos de `CharacterSheet` (campo novo no front = servidor não compila). */
export const SHEET_SCHEMA_IS_COMPLETE: SameKeys<z.infer<typeof sheetSchema>, CharacterSheet> = true;

// --- Guilda ---------------------------------------------------------------------

/** Aspecto (1 a 6) e defeito (-1 a -6) da guilda: guardados como losangos, valem o dobro. */
const guildAspect = z.strictObject({ id, text: text(100), level: sheetLevel });
const guildFlaw = z.strictObject({ id, text: text(100), level: z.int().min(-SHEET_MAX_LEVEL).max(-1) });
const guildTheme = z.strictObject({
  id,
  name: text(100),
  tags: z.array(guildAspect).max(30),
  flaw: guildFlaw,
  goal: text(1000),
  goalProgress: goalSteps,
  goalAbandon: goalSteps,
});
const guildMember = z.strictObject({ id, entryId: id.optional(), blobId: id.optional(), name: text(100).optional() });
const guildRank = z.strictObject({ id, title: text(100), members: z.array(guildMember).max(GUILD_RANK_MAX_MEMBERS) });
const guildFields = {
  blobId: id.optional(),
  relations: z.array(relation).max(100),
  bars: z.array(barSchema).max(20),
  tags: z.array(tagSchema).max(50),
  themes: z.array(guildTheme).max(SHEET_THEME_COUNT),
  researches: z.array(study).max(GUILD_RESEARCH_COUNT),
  inventory: z.array(inventoryEntry).max(500),
  eiros: z.number().min(0).max(1e9),
  notes: z.array(notePage).max(100),
  hierarchy: z.array(guildRank).max(100),
};

/** Ficha de guilda. Campos ausentes recebem o padrão em `normalizeGuild`. */
export const guildSchema = z.strictObject(guildFields).partial();
/** Esquema de cada campo da guilda (conferência depois de juntar a diferença por item). */
export const GUILD_FIELD_SCHEMAS: Readonly<Record<string, z.ZodType>> = guildFields;
/** Campos alterados da guilda (`patchGuild`); `null` apaga a imagem. */
export const guildPatchSchema = z.strictObject({ ...guildFields, blobId: id.nullable() }).partial();
/** Só compila se o esquema tiver exatamente os campos de `GuildSheet`. */
export const GUILD_SCHEMA_IS_COMPLETE: SameKeys<z.infer<typeof guildSchema>, GuildSheet> = true;

// --- Listas da ficha por item (`core/utils/sheet-lists.ts`) -------------------------

/** Itens por operação numa diferença (o maior campo, o inventário, tem até 500). */
const MAX_LIST_OPS = 500;

/** Campos alterados de um item: os do item, sem o id, todos opcionais; `null` apaga o campo. */
function itemSetSchema(item: z.ZodObject) {
  const fields = Object.entries(item.shape).filter(([key]) => key !== 'id');
  return z.strictObject(Object.fromEntries(fields.map(([key, schema]) => [key, (schema as z.ZodType).nullable().optional()])));
}

/**
 * Diferença de uma lista com ids: removidos, alterados (campos e sublistas por item), novos e a
 * ordem final. Os itens novos e os campos já passam pelo esquema do item; a lista que resulta de
 * juntar a diferença à atual é conferida de novo, inteira, nas regras (`sheet-lists.ts`).
 */
function listPatchSchema<T extends z.ZodObject, N extends Record<string, z.ZodType> = Record<never, z.ZodType>>(item: T, nested: N = {} as N) {
  const edit = z.strictObject({ id, set: itemSetSchema(item).optional(), lists: z.strictObject(nested).partial().optional() });
  return z.strictObject({
    remove: z.array(id).max(MAX_LIST_OPS).optional(),
    edit: z.array(edit).max(MAX_LIST_OPS).optional(),
    add: z.array(item).max(MAX_LIST_OPS).optional(),
    order: z.array(id).max(MAX_LIST_OPS).optional(),
  });
}

/** Listas por item da ficha (`patchSheet.lists`): as mesmas de `SHEET_LISTS`. */
const sheetListsSchema = z
  .strictObject({
    relations: listPatchSchema(relation),
    themes: listPatchSchema(theme, { tags: listPatchSchema(themeTag), flaws: listPatchSchema(flaw) }),
    studies: listPatchSchema(study),
    inventory: listPatchSchema(inventoryEntry),
    notes: listPatchSchema(notePage),
  })
  .partial();
/** Listas por item da guilda (`patchGuild.lists`): as mesmas de `GUILD_LISTS`. */
const guildListsSchema = z
  .strictObject({
    relations: listPatchSchema(relation),
    themes: listPatchSchema(guildTheme, { tags: listPatchSchema(guildAspect) }),
    researches: listPatchSchema(study),
    inventory: listPatchSchema(inventoryEntry),
    notes: listPatchSchema(notePage),
    hierarchy: listPatchSchema(guildRank, { members: listPatchSchema(guildMember) }),
  })
  .partial();
/** Só compilam se os esquemas tiverem exatamente as listas por item do front-end. */
export const SHEET_LISTS_ARE_COMPLETE: SameKeys<z.infer<typeof sheetListsSchema>, typeof SHEET_LISTS> = true;
export const GUILD_LISTS_ARE_COMPLETE: SameKeys<z.infer<typeof guildListsSchema>, typeof GUILD_LISTS> = true;

/** Giro da imagem do token: graus inteiros de 0 a 359. */
const rotation = z.int().min(0).max(359);
/** Posição numa lista da cena (ordem de desenho). */
const listIndex = z.int().min(0).max(10_000);

/** Camada gravada num objeto do mapa (Tokens = sem o campo) e a camada pedida num comando. */
const storedLayer = z.enum(['map', 'gm']);
const sceneLayer = z.enum(['map', 'tokens', 'gm']);

const placementFields = {
  x: coord,
  y: coord,
  level: level.optional(),
  layer: storedLayer.optional(),
  size: size.optional(),
  bars: z.array(barSchema).max(20).optional(),
  tags: z.array(tagSchema).max(50).optional(),
  vision: vision.optional(),
  sheet: sheetSchema.optional(),
  name: text(100).optional(),
  sheetPublic: z.boolean().optional(),
  inventoryPublic: z.boolean().optional(),
  locked: z.boolean().optional(),
  flipX: z.boolean().optional(),
  flipY: z.boolean().optional(),
  rotation: rotation.optional(),
};
const placement = z.strictObject({ id, entryId: id, ...placementFields });

/** Lado máximo da memória da névoa, em células (`MAX_CELLS_PER_SIDE` de `utils/fog-memory.ts`). */
const MAX_EXPLORED_CELLS = 600;
const explored = z
  .strictObject({
    cell: z.number().positive().max(10_000),
    cols: z.int().min(1).max(MAX_EXPLORED_CELLS),
    rows: z.int().min(1).max(MAX_EXPLORED_CELLS),
    data: z.string().max(60_000).regex(/^[A-Za-z0-9+/=]*$/),
  })
  // Base64 de um bit por célula: nada além do que a máscara ocupa
  .refine((e) => e.data.length <= 4 * Math.ceil(Math.ceil((e.cols * e.rows) / 8) / 3), 'máscara maior que o tamanho declarado');

const wall = z.discriminatedUnion('kind', [
  z.strictObject({ id, level: level.optional(), kind: z.literal('line'), points: z.array(point).min(2).max(2000) }),
  z.strictObject({ id, level: level.optional(), kind: z.literal('circle'), cx: coord, cy: coord, r: z.number().positive().max(1e6) }),
  z.strictObject({ id, level: level.optional(), kind: z.literal('door'), points: z.array(point).length(2), open: z.boolean() }),
]);

/** Área de som ambiente: círculo (px do mapa) ligado a um som da mesa. */
const soundZone = z.strictObject({ id, cx: coord, cy: coord, r: z.number().positive().max(1e6), entryId: id, level: level.optional() });

const stroke = z.strictObject({
  id,
  points: z.array(point).min(1).max(5000),
  color,
  width: z.number().positive().max(500),
  opacity: z.number().min(0).max(1),
  level: level.optional(),
  layer: storedLayer.optional(),
});

const noteFields = { x: coord, y: coord, title: text(200), text: text(20_000), color, gmOnly: z.boolean() };
const note = z.strictObject({ id, ...noteFields });

const drop = z.strictObject({
  id,
  // Documento da Lore no chão (ausente = item)
  kind: z.literal('document').optional(),
  x: coord,
  y: coord,
  level: level.optional(),
  layer: storedLayer.optional(),
  size: size.optional(),
  color: color.optional(),
  item: inventoryEntry,
});

const fixedFx = z.strictObject({
  id,
  kind: fxKindSchema,
  color,
  from: point,
  to: point,
  seed: z.number().min(0).max(2 ** 53),
  scale: z.number().positive().max(1000),
  level: level.optional(),
  ownerUserId: accountId.optional(),
});

/** Barra de Desafio: posição e largura em fração da tela; avanço até o nível (o comando também limita). */
const challengeFields = {
  title: text(100),
  level: z.int().min(CHALLENGE_MIN_LEVEL).max(CHALLENGE_MAX_LEVEL),
  progress: z.int().min(0).max(CHALLENGE_MAX_LEVEL),
  characterIds: z.array(id).max(100),
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  width: z.number().min(CHALLENGE_MIN_WIDTH).max(1),
};
const challenge = z.strictObject({ id, ...challengeFields });

/** Rótulo de Cena: nome e nível de 1 a 12 (o valor somado ou subtraído nas rolagens). */
const sceneTagFields = {
  name: z.string().min(1).max(SCENE_TAG_NAME_MAX),
  level: z.int().min(SCENE_TAG_MIN_LEVEL).max(SCENE_TAG_MAX_LEVEL),
};
const sceneTag = z.strictObject({ id, ...sceneTagFields });

/** Habilidade da mesa: nome de uma palavra (sem espaços) e os textos dos dois níveis. */
const skillText = z.strictObject({ effect: text(SKILL_TEXT_MAX), counter: text(SKILL_TEXT_MAX) });
const skillFields = { name: z.string().min(1).max(SKILL_NAME_MAX).regex(/^\S+$/, 'nome com espaço'), level1: skillText, level2: skillText };
const skill = z.strictObject({ id, ...skillFields });

const mapLevel = z.strictObject({ id, name: text(100), blobId: id.optional() });
const folder = z.strictObject({ id, name: text(100) });
const soundFolder = z.strictObject({ id, name: text(100), parentId: id.optional() });

export const rollConfig = z.strictObject({
  // 4d12: só a guilda (conferido em `performRoll`)
  dice: z.enum(['2d12', '3d6', '4d12']),
  modifier: z.int().min(-99).max(99),
  attributes: z.array(text(200)).max(100).optional(),
  addItems: z.boolean().optional(),
  // Custo de Espírito com Aspecto mágico (limitado ao modificador total em `performRoll`)
  spirit: z.int().min(0).max(99).optional(),
  // Obsoleto (ignorado): o antigo Poder por tag mágica, aceito só para ações salvas antigas
  powers: z.record(text(200), z.int().min(0).max(99)).optional(),
});
const fxStyle = z.strictObject({ kind: fxKindSchema, color });

const entryFields = {
  name: text(100),
  createdAt: timestamp,
  blobId: id.optional(),
  volume: z.number().min(0).max(1).optional(),
  loop: z.boolean().optional(),
  folderId: id.optional(),
  role: z.enum(['gm', 'player']).optional(),
  icon: text(60).optional(),
  ownerEntryId: id.optional(),
  roll: rollConfig.optional(),
  effect: fxStyle.optional(),
  ownerUserId: accountId.optional(),
  worldNpcId: id.optional(),
  controllerUserId: accountId.optional(),
  token: tokenSettings.optional(),
  sheet: sheetSchema.optional(),
  guild: guildSchema.optional(),
  memberUserIds: z.array(accountId).max(100).optional(),
};
export const entrySchema = z.strictObject({ id, kind: z.enum(['character', 'npc', 'guild', 'sound', 'automation']), ...entryFields });

/**
 * Mensagem do chat vinda do cliente: só texto (rolagens são feitas pelo servidor). `to` = privada
 * para essa conta; `toName` é ignorado (o servidor carimba o nome de quem recebe).
 */
const chatMessage = z.strictObject({
  id,
  at: timestamp,
  userId: accountId,
  author: text(100),
  role: z.enum(['gm', 'player']),
  text: z.string().min(1).max(4000),
  to: accountId.optional(),
  toName: text(100).optional(),
});

const tableItemFields = { name: text(200), tags: z.array(tagSchema).max(50).optional(), description: text(20_000).optional(), blobId: id.optional() };
const tableItem = z.strictObject({ id, ...tableItemFields, ownerUserId: accountId.optional(), createdAt: timestamp });

/** Lado do mapa em px (imagens de até 20.000 px; a máscara da névoa limita as células). */
const mapSide = z.int().min(1).max(20_000);

const scene = z.strictObject({
  id,
  name: text(100),
  blobId: id.optional(),
  gridSize: z.number().min(5).max(1000),
  showGrid: z.boolean(),
  tokens: z.array(placement).max(500).optional(),
  fog: z.strictObject({ enabled: z.boolean(), memory: z.boolean().optional() }).optional(),
  explored: explored.optional(),
  mapSize: z.strictObject({ w: mapSide, h: mapSide }).optional(),
  walls: z.array(wall).max(5000).optional(),
  drawings: z.array(stroke).max(3000).optional(),
  notes: z.array(note).max(500).optional(),
  folderId: id.optional(),
  isometric: z.boolean().optional(),
  levels: z.array(mapLevel).max(10).optional(),
  playerLevel: level.optional(),
  drops: z.array(drop).max(500).optional(),
  effects: z.array(fixedFx).max(100).optional(),
  challenges: z.array(challenge).max(20).optional(),
  soundZones: z.array(soundZone).max(200).optional(),
  sceneTags: z.array(sceneTag).max(MAX_SCENE_TAGS).optional(),
});

const move = z.strictObject({ placementId: id, x: coord, y: coord });
/** Id de uma ficha: o da entrada ou o do token de NPC (`npc:<id>`). */
const sheetRef = z.string().max(80).regex(/^(npc:)?[A-Za-z0-9_-]{1,64}$/);

/** Espaço da Quickbar: referência a um objeto da mesa (ou um efeito). */
const quickbarRef = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('entry'), id }),
  z.strictObject({ kind: z.literal('lore'), id }),
  z.strictObject({ kind: z.literal('tableItem'), id }),
  z.strictObject({ kind: z.literal('inventory'), sheetId: sheetRef, inventoryId: id }),
  z.strictObject({ kind: z.literal('fx'), fx: fxStyle }),
]);
const levelIndex = z.int().min(0).max(10);

// --- Payload de cada comando ---------------------------------------------------

export const COMMAND_SCHEMAS = {
  // Cenas e pastas
  addScene: z.strictObject({ scene }),
  updateScene: z.strictObject({
    sceneId: id,
    patch: z.strictObject({ name: text(100), blobId: id, gridSize: z.number().min(5).max(1000), showGrid: z.boolean(), isometric: z.boolean() }).partial(),
  }),
  setActiveScene: z.strictObject({ sceneId: id }),
  removeScene: z.strictObject({ sceneId: id }),
  addSceneFolder: z.strictObject({ folder }),
  renameSceneFolder: z.strictObject({ folderId: id, name: text(100) }),
  removeSceneFolder: z.strictObject({ folderId: id }),
  moveSceneToFolder: z.strictObject({ sceneId: id, folderId: id.nullable() }),
  // Camadas
  addLevel: z.strictObject({ sceneId: id, level: mapLevel }),
  renameLevel: z.strictObject({ sceneId: id, index: levelIndex, name: text(100) }),
  setLevelImage: z.strictObject({ sceneId: id, index: levelIndex, blobId: id.optional() }),
  removeLevel: z.strictObject({ sceneId: id, index: levelIndex }),
  setPlayerLevel: z.strictObject({ sceneId: id, level: levelIndex }),
  // Arquivos da mesa
  addEntry: z.strictObject({ entry: entrySchema }),
  updateEntry: z.strictObject({ entryId: id, patch: z.strictObject(entryFields).partial() }),
  assignEntry: z.strictObject({ entryId: id, userId: accountId.nullable() }),
  removeEntry: z.strictObject({ entryId: id }),
  // `bars`: só o servidor define (raça que muda o máximo); a regra ignora o que o jogador mandar
  patchSheet: z.strictObject({ sheetId: sheetRef, patch: sheetPatchSchema, lists: sheetListsSchema.optional(), bars: z.array(barSchema).max(20).optional() }),
  patchGuild: z.strictObject({ entryId: id, patch: guildPatchSchema, lists: guildListsSchema.optional() }),
  setGuildMembers: z.strictObject({ entryId: id, userIds: z.array(accountId).max(100) }),
  setSoundMaster: z.strictObject({ volume: z.number().min(0).max(1) }),
  // offset: ponto da faixa (ms) ao avançar ou voltar; até 24 h
  setSoundPlaying: z.strictObject({ entryId: id, playing: z.boolean(), startedAt: timestamp, offset: z.int().min(0).max(86_400_000).optional() }),
  stopAllSounds: z.strictObject({}),
  // Pastas da aba Sons
  addSoundFolder: z.strictObject({ folder: soundFolder }),
  renameSoundFolder: z.strictObject({ folderId: id, name: text(100) }),
  moveSoundFolder: z.strictObject({ folderId: id, parentId: id.nullable() }),
  removeSoundFolder: z.strictObject({ folderId: id }),
  moveSoundToFolder: z.strictObject({ entryId: id, folderId: id.nullable() }),
  // Tokens
  placeToken: z.strictObject({ sceneId: id, placement }),
  updatePlacement: z.strictObject({ placementId: id, patch: z.strictObject(placementFields).partial() }),
  moveToken: move,
  moveTokens: z.strictObject({ moves: z.array(move).min(1).max(200) }),
  removeToken: z.strictObject({ placementId: id }),
  setTokenPublic: z.strictObject({ placementId: id, part: z.enum(['sheet', 'inventory']), value: z.boolean() }),
  setTokenOrder: z.strictObject({ placementId: id, index: listIndex }),
  setTokenLock: z.strictObject({ placementId: id, locked: z.boolean() }),
  setTokenTransform: z.strictObject({ placementId: id, flipX: z.boolean(), flipY: z.boolean(), rotation }),
  setTokenLayer: z.strictObject({ placementId: id, layer: sceneLayer }),
  // Itens no mapa
  addDrop: z.strictObject({ sceneId: id, drop }),
  moveDrop: z.strictObject({ dropId: id, x: coord, y: coord }),
  setDropQuantity: z.strictObject({ dropId: id, quantity: z.int().min(1).max(1e6) }),
  updateDrop: z.strictObject({ dropId: id, patch: z.strictObject({ size, color }).partial() }),
  setDropOrder: z.strictObject({ dropId: id, index: listIndex }),
  removeDrop: z.strictObject({ dropId: id }),
  setDropLayer: z.strictObject({ dropId: id, layer: sceneLayer }),
  // Itens que mudam de lugar
  transferItem: z.strictObject({ fromId: sheetRef, inventoryId: id, toId: sheetRef, newEntryId: id, cost: z.number().min(0).max(1e9).optional(), blobId: id.optional() }),
  dropFromInventory: z.strictObject({ sceneId: id, sheetId: sheetRef, inventoryId: id, dropId: id, itemEntryId: id, x: coord, y: coord, level: level.optional(), layer: storedLayer.optional(), blobId: id.optional() }),
  pickUpDrop: z.strictObject({ dropId: id, sheetId: sheetRef, newEntryId: id }),
  // Documento pego do chão: a página pronta (texto rico limpo pelo `notePage`) vai para as Anotações do personagem
  pickUpDocument: z.strictObject({ dropId: id, sheetId: id, page: notePage }),
  // Névoa e paredes
  setFog: z.strictObject({ sceneId: id, enabled: z.boolean() }),
  setFogMemory: z.strictObject({ sceneId: id, memory: z.boolean() }),
  setExplored: z.strictObject({ sceneId: id, explored: explored.optional() }),
  setMapSize: z.strictObject({ sceneId: id, w: mapSide, h: mapSide }),
  addWall: z.strictObject({ sceneId: id, wall }),
  updateWall: z.strictObject({ sceneId: id, wall }),
  setDoorOpen: z.strictObject({ sceneId: id, doorId: id, open: z.boolean() }),
  removeWall: z.strictObject({ sceneId: id, wallId: id }),
  // Som ambiente
  addSoundZone: z.strictObject({ sceneId: id, zone: soundZone }),
  updateSoundZone: z.strictObject({ sceneId: id, zone: soundZone }),
  removeSoundZone: z.strictObject({ sceneId: id, zoneId: id }),
  // Desenhos e anotações
  addStroke: z.strictObject({ sceneId: id, stroke }),
  eraseStrokes: z.strictObject({ sceneId: id, strokeIds: z.array(id).max(5000) }),
  restoreStrokes: z.strictObject({ sceneId: id, removed: z.array(z.strictObject({ stroke, index: z.int().min(0).max(100_000) })).max(5000) }),
  addNote: z.strictObject({ sceneId: id, note }),
  updateNote: z.strictObject({ sceneId: id, noteId: id, patch: z.strictObject(noteFields).partial() }),
  removeNote: z.strictObject({ sceneId: id, noteId: id }),
  // Efeitos fixos
  addFixedFx: z.strictObject({ sceneId: id, fx: fixedFx }),
  removeFixedFx: z.strictObject({ sceneId: id, fxId: id }),
  clearFixedFx: z.strictObject({ sceneId: id, fxIds: z.array(id).max(1000).optional() }),
  // Barras de Desafio
  addChallenge: z.strictObject({ sceneId: id, challenge }),
  updateChallenge: z.strictObject({ sceneId: id, challengeId: id, patch: z.strictObject(challengeFields).partial() }),
  removeChallenge: z.strictObject({ sceneId: id, challengeId: id }),
  // Rótulos de Cena
  addSceneTag: z.strictObject({ sceneId: id, tag: sceneTag }),
  updateSceneTag: z.strictObject({ sceneId: id, tagId: id, patch: z.strictObject(sceneTagFields).partial() }),
  removeSceneTag: z.strictObject({ sceneId: id, tagId: id }),
  // Chat
  addChatMessage: z.strictObject({ message: chatMessage }),
  clearChat: z.strictObject({}),
  // Lore e itens da mesa
  setLoreReveal: z.strictObject({ folderId: id, revealed: z.boolean() }),
  addTableItem: z.strictObject({ item: tableItem }),
  updateTableItem: z.strictObject({ itemId: id, patch: z.strictObject(tableItemFields).partial() }),
  // Modo Streamer: configuração inteira (valor final)
  setStreamer: z.strictObject({
    settings: z.strictObject({
      camera: z.enum(['auto', 'follow', 'fixed']),
      followTokenId: id.optional(),
      events: z.strictObject({
        rolls: z.boolean(),
        moves: z.boolean(),
        drops: z.boolean(),
        down: z.boolean(),
        fx: z.boolean(),
        pings: z.boolean(),
      }),
      showRolls: z.boolean(),
      holdSeconds: z.int().min(STREAMER_MIN_HOLD).max(STREAMER_MAX_HOLD),
    }),
  }),
  // Lista de Habilidades da mesa
  addSkill: z.strictObject({ skill }),
  updateSkill: z.strictObject({ skillId: id, patch: z.strictObject(skillFields).partial() }),
  removeSkill: z.strictObject({ skillId: id }),
  // Quickbar da conta: a barra inteira (a conta é carimbada pelo servidor)
  setQuickbar: z.strictObject({
    userId: accountId,
    bar: z.int().min(0).max(QUICKBAR_COUNT - 1),
    slots: z.array(quickbarRef.nullable()).max(QUICKBAR_SLOTS),
  }),
} satisfies Record<TableCommandType, z.ZodType>;

/** Payload do comando `K` já validado. */
export type ValidPayload<K extends TableCommandType> = z.infer<(typeof COMMAND_SCHEMAS)[K]>;

export const COMMAND_TYPES = Object.keys(COMMAND_SCHEMAS) as [TableCommandType, ...TableCommandType[]];
