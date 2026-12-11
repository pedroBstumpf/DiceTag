import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { Point } from '../../../core/models/geometry.model';
import { GuildMember, GuildSheet, guildAsSheet, guildBlobIds, guildFieldsOf, normalizeGuild, withGuildBars } from '../../../core/models/guild.model';
import { WorldItem, npcSheetOf, npcTokenOf } from '../../../core/models/world-item.model';
import { WorldbuildService } from '../../worldbuild/services/worldbuild.service';
import {
  SoundPlay, FxKind, BRUSH_COLORS,
  BRUSH_WIDTHS,
  CHALLENGE_DEFAULT_LEVEL,
  CHALLENGE_DEFAULT_WIDTH,
  ChallengeBar,
  ChatMessage,
  DEFAULT_FX,
  DEFAULT_ROLL,
  DiceKind,
  DEFAULT_SOUND_VOLUME,
  DoorWall,
  DroppedItem,
  FixedFx,
  FxStyle,
  ItemDragData,
  MANA_BAR,
  MAX_MAP_LEVELS,
  RollConfig,
  MapLevel,
  SceneFolder,
  SceneTag,
  SoundFolder,
  SoundZone,
  RollResult,
  MapNote,
  NOTE_COLORS,
  Scene,
  SCENE_LAYERS,
  SceneLayer,
  StoredLayer,
  Stroke,
  TABLE_ENTRY_META,
  TableEntry,
  TableEntryKind,
  TableRole,
  StreamerSettings,
  TableItem,
  TableState,
  TableTool,
  TokenBar,
  TokenPlacement,
  TokenSettings,
  TokenTag,
  Wall,
  CharacterSheet,
  InventoryEntry,
  normalizeSheet,
  defaultToken,
  NOTE_TITLE_MAX,
  NPC_TOKEN_SHEET,
  NotePage,
  QUICKBAR_COUNT,
  QUICKBAR_SLOTS,
  Quickbar,
  QuickbarRef,
  hasSheet,
  isDown,
  withStatusBars,
} from '../../../core/models/table-session.model';
import { replaceRichTextBlobIds, richTextBlobIds } from '../../../core/utils/blob-refs';
import { canPinToQuickbar, emptyQuickbars } from '../state/quickbar';
import { QuickbarItem, resolveQuickbarSlot } from '../utils/quickbar-slots';
import { MemoryFileStore } from '../../../core/services/file-store';
import { ServerApiService } from '../../../core/services/server-api.service';
import { ServerFileStore } from '../../../core/services/server-file-store';
import { newId } from '../../../core/utils/id';
import { EMPTY_SKILL_TEXT, Skill } from '../../../core/models/skill.model';
import { aspectSkills } from '../utils/skills';
import {
  TagLevels,
  baseTagId,
  formatRoll,
  keepValidItemTags,
  levelUpText,
  manaCost,
  rollDice,
  rollUsesTags,
  studyGain,
  trainStudy,
} from '../utils/dice';
import { inventoryRow, itemTagId, itemTagLevel, quantityOf } from '../utils/inventory';
import { linkedTagOf, studyEventsText, trainSheetStudies, trainedTagIds } from '../utils/studies';
import { TYPING_SHOW_MS, canNotifyTyping } from '../utils/typing';
import { SheetData, SheetStore } from '../../../core/services/sheet-store';
import { FxDrawing, buildFx, seededRandom } from '../utils/effects';
import { decodeMask, nextExplored } from '../utils/fog-memory';
import { Segment, doorSeen, wallsToSegments } from '../utils/visibility';
import { movePathBlocked } from '../utils/walls';
import { Listener, sameVolumes, zoneVolumes } from '../utils/sound-zones';
import {
  FogView,
  sameVisionSources,
  visibleDoorsFor,
  visibleDropsFor,
  visibleNotesFor,
  visibleStrokesFor,
  visibleTokensFor,
  visionPolygonsOf,
  visionSourcesOf,
} from '../state/player-view';
import { copyDrop as copyDroppedItem, findDrop, isDocumentDrop } from '../state/drops';
import { canHoldDocument } from '../state/documents';
import { inventoryHolder, unitNeedsImageCopy } from '../state/inventory';
import { worldItemRefs } from '../state/lore';
import { guildPatchOf } from '../state/guilds';
import { GUILD_LISTS, SHEET_LISTS, splitListFields } from '../../../core/utils/sheet-lists';
import { SheetTarget } from '../../../core/utils/sheet-history';
import { sheetPatchOf } from '../state/sheets';
import { EMPTY_UNDO, UndoEntry, UndoStacks, extendLastUndo, inverseOf, inverseOfAll, recordUndo, undoKey } from '../state/undo';
import { NO_SELECTION, TokenSelection, keepOnly, selectMany, selectOne, toggleInSelection, without } from '../utils/selection';
import { TableCommand, TableCommandPayload, TableCommandType, applyCommand } from '../state/commands';
import {
  PendingCommand,
  SyncState,
  ackCommand,
  burstKey,
  isSheetTyping,
  localCommand,
  mergeBurst,
  pendingMoveIds,
  rejectCommand,
  remoteCommand,
  replaceState,
  replayAfterReconnect,
  squashPending,
  startSync,
} from '../state/sync';
import { RoomIdentity, RoomMessage, RoomRoll, RoomEvent, RoomStatus, StreamerView, TableRoom, VoiceSpeaker } from './table-room';
import { normalizeStreamer } from '../state/streamer';
import { strokesToErase } from '../state/drawings';
import { findPlacement, levelOf, tokenSheetPlacement, uniqueName } from '../state/helpers';
import { byLayer, layerOf, withLayer } from '../state/layers';
import { clampLevelIn, levelCountOf } from '../state/levels';
import * as rules from '../state/permissions';
import { SheetAccess, Viewer } from '../state/permissions';
import { EMPTY_LORE, EMPTY_STATE, normalizeState } from '../state/table-state';
import { npcAutomationsOf, toStoredAutomation, withAutomation, withoutAutomation } from '../state/npc-automations';
import { ResolvedToken, TokenPatch, copyPlacement, isTokenLocked, resolveToken, splitTokenPatch, transformOf } from '../state/tokens';
import { Presentation, PresentedPart } from '../state/presentation';

// Tipos e auxiliares que os componentes já importam daqui (moram em state/)
export type { ResolvedToken, SheetAccess, TokenPatch };
export { levelOf, tokenSheetPlacement };

/** Barras da mesa que podem ser escondidas. */
export interface TablePanels {
  scenes: boolean;
  tools: boolean;
  side: boolean;
  actions: boolean;
}

/** Abas do painel lateral direito (Chat, Fichas, Lore, Sons, Ações). */
export type TablePanelTab = 'chat' | 'sheets' | 'lore' | 'sounds' | 'automations';

/**
 * Modo imersivo: o que está aberto pelos ícones das barras finas (só uma peça por barra).
 * `side` = a única aba do painel direito à mostra; `people` = quem está na mesa (e o microfone).
 */
export interface ImmersivePeek {
  scenes: boolean;
  side: TablePanelTab | null;
  actions: boolean;
  people: boolean;
}

/** Modo imersivo com tudo fechado (só os ícones). */
const NO_PEEK: ImmersivePeek = { scenes: false, side: null, actions: false, people: false };

/** Efeito especial em exibição no mapa (transitório, não é salvo). */
export interface FxInstance {
  id: string;
  /** Desenho pronto, montado uma vez no lançamento (utils/effects.ts). */
  drawing: FxDrawing;
}

/** Efeito "na mão" do usuário depois de usar uma ação com efeito. */
export interface ArmedFx extends FxStyle {
  /** Nome da ação que o armou (exibido no aviso do mapa). */
  action: string;
}

/** Resultado de usar uma ação (para o aviso na tela). */
export interface ActionUse {
  author: string;
  roll: RollResult;
  /** A ação tinha efeito especial (agora armado no mouse). */
  armed: boolean;
  /** Avisos dos Estudos e Treinos que completaram nesta rolagem (uma linha cada, os mesmos do chat). */
  levelUps: string[];
}

/** Rolagem recusada antes de rolar (ex.: falta Espírito para o Custo do Aspecto mágico). */
export interface RollRefused {
  refused: string;
}

/** Mesa online: a rolagem foi enviada ao servidor; o resultado chega no chat (e em `serverRoll`). */
export interface RollSent {
  sent: true;
  /** A ação tinha efeito especial (agora armado no mouse). */
  armed: boolean;
}

/** Mestre agindo como "o token selecionado" (muda a cada seleção). */
export const ACT_SELECTION = 'selection';

/** Tag de tema da ficha que uma ação pode usar no modificador. */
export interface SheetTagOption {
  id: string;
  text: string;
  /** Nível atual (1 a 6; defeitos de -1 a -6). */
  level: number;
  /** Nome do tema de origem (etiqueta de item: o nome do item). */
  theme: string;
  /** É um defeito (nível negativo). */
  flaw: boolean;
  /** Etiqueta de um item equipado (nível dela, sem nível = 1). */
  item?: boolean;
  /** Estudo ou treino: não muda o modificador (nível 0); só acumula SA ao rolar. */
  study?: boolean;
  /** Tag mágica: vale o Poder escolhido (1 até o nível) e gasta essa Mana (Espírito). */
  magic?: boolean;
}

/** Modo da ferramenta Névoa. */
export type WallMode = 'line' | 'circle' | 'door' | 'edit' | 'erase';

/** Configuração atual do pincel (sessão). */
export interface Brush {
  color: string;
  width: number;
  opacity: number;
  /** Borracha: arrastar remove os traços tocados. */
  eraser: boolean;
}

/** Omit que preserva cada membro de uma união (ex.: Wall sem o id). */
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

/** Intervalo mínimo entre envios de uma rajada (arrastar, WASD, memória da névoa) na mesa online. */
const BURST_MS = 100;
/** Lugar do aviso "digitando" do chat (os das fichas usam o id da ficha). */
const CHAT_TYPING = '#chat';
/** Digitação na ficha (mesa online): envia depois desta pausa sem teclas… */
const TYPING_PAUSE_MS = 800;
/** …ou, digitando sem parar, a cada este tempo (os outros não ficam muito tempo sem ver). */
const TYPING_MAX_MS = 3000;
const NO_TOKENS: TokenPlacement[] = [];
const NO_PLAYING: SoundPlay[] = [];
const NO_WALLS: Wall[] = [];
const NO_SOUND_ZONES: SoundZone[] = [];
const NO_TABLE_ITEMS: TableItem[] = [];
const NO_STROKES: Stroke[] = [];
const NO_NOTES: MapNote[] = [];
const NO_CHALLENGES: ChallengeBar[] = [];
const NO_SCENE_TAGS: SceneTag[] = [];
const NO_SKILLS: Skill[] = [];
/** Tempo que o lembrete das Habilidades (rolagem de uma Automação) fica na tela. */
export const SKILL_REMINDER_MS = 6000;
const NO_MESSAGES: ChatMessage[] = [];
const NO_RESOLVED: ResolvedToken[] = [];
const NO_FOLDERS: SceneFolder[] = [];
const NO_SOUND_FOLDERS: SoundFolder[] = [];
const NO_DROPS: DroppedItem[] = [];
const NO_FIXED_FX: FixedFx[] = [];

/** Personagem ou token de NPC que pode pegar um item do chão. */
export interface PickupCandidate {
  /** Id da ficha que recebe o item (personagem: id da entrada; token de NPC: "npc:<id do token>"). */
  sheetId: string;
  name: string;
  blobId?: string;
  /** Distância do token até o item, em quadrados (ausente = sem token na cena/camada). */
  distance?: number;
}

/** Camada do mapa como a interface a exibe (0 = térreo, com o mapa da cena). */
export interface LevelView {
  id: string;
  index: number;
  name: string;
  blobId?: string;
}

/** Mesmos itens, na mesma ordem (igualdade de listas filtradas: evita recálculos). */
function sameItems<T>(a: readonly T[], b: readonly T[]): boolean {
  return a.length === b.length && a.every((item, i) => item === b[i]);
}

/** Mesmos itens em cada camada (Mapa, Tokens, Mestre). */
function sameLayers<T>(a: Record<SceneLayer, T[]>, b: Record<SceneLayer, T[]>): boolean {
  return SCENE_LAYERS.every((layer) => sameItems(a[layer], b[layer]));
}

/**
 * Estado da mesa aberta: cenas, arquivos (fichas, sons, automações),
 * tokens, ferramenta ativa e papel do usuário (mestre ou jogador).
 *
 * Fornecido no componente da mesa — cada mesa aberta tem sua instância. O estado vem da sala do
 * servidor (`connect`), que o grava; sem sala (`openInMemory`, usado pelos testes) ele fica só na memória.
 *
 * É uma FACHADA: os componentes chamam os métodos daqui, e toda alteração do estado
 * vira um comando puro de `state/` aplicado por `dispatch`. Aqui ficam só o que não é
 * puro: ids e horários novos, arquivos (Blobs), o Worldbuild (NPCs do bestiário) e o
 * estado da sessão. As regras de permissão moram em `state/permissions.ts`.
 */
@Injectable()
export class TableSessionService extends SheetStore {
  private readonly api = inject(ServerApiService);
  /** Mundo da mesa: bestiário (fichas base dos NPCs-referência), itens e raças. */
  private readonly worldbuild = inject(WorldbuildService);

  // --- Estado da mesa --------------------------------------------------------
  private readonly state = signal<TableState>(EMPTY_STATE);
  private tableId = '';

  readonly loaded = signal(false);
  readonly scenes = computed(() => this.state().scenes);

  // --- Sala da mesa (servidor) ----------------------------------------------
  // O estado vem do servidor e cada comando vai para ele (reconciliação pura em state/sync.ts);
  // o papel vem da conta (dono = mestre). Sem sala, só a mesa na memória dos testes.
  private room: TableRoom | null = null;
  private sync: SyncState | null = null;
  /** Rajadas ainda não enviadas (por `burstKey`): vão juntas, só com o último valor, a cada `BURST_MS`. */
  private readonly bursts = new Map<string, { seqs: number[]; commands: TableCommand[] }>();
  private burstTimer?: ReturnType<typeof setTimeout>;
  /** Digitação na ficha: envio depois da pausa (`TYPING_PAUSE_MS`) e início da digitação ainda não enviada. */
  private typingTimer?: ReturnType<typeof setTimeout>;
  private typingSince?: number;
  /** Conta conectada e papel dela, segundo o servidor (null = ainda sem sala). */
  readonly online = signal<RoomIdentity | null>(null);
  /** Quem está na sala agora (mestre primeiro), segundo o servidor. */
  readonly presence = signal<readonly RoomIdentity[]>([]);
  /** Mesa online: conexões com o microfone ligado (número nos quadros de voz → conta). */
  readonly voices = signal<readonly VoiceSpeaker[]>([]);
  /**
   * Visão do Modo Streamer (`connect` com `streamer`): só olha. Sem sons nem voz, e nada é enviado
   * à sala além do pedido de estado (o servidor também recusa).
   */
  readonly spectator = signal(false);
  /** Visão do streamer: última vista que o mestre mandou mostrar (`at` distingue envios iguais). */
  readonly streamerView = signal<{ view: StreamerView | null; at: number } | null>(null);
  /**
   * Janela que o mestre está mostrando na transmissão (vem do servidor: o mestre vê o botão aceso
   * e a visão do streamer a exibe). null = nenhuma.
   */
  readonly showcase = signal<{ id: string; sheetId?: string } | null>(null);
  /**
   * Janelas que o mestre está mostrando aos jogadores (vem do servidor, a lista inteira): o mestre
   * vê os botões acesos e o jogador abre cada janela na tela dele.
   */
  readonly presented = signal<readonly Presentation[]>([]);
  /** Último efeito recebido de outra pessoa (o Modo Streamer leva a câmera até ele). */
  readonly remoteFx = signal<{ from: Point; to: Point; at: number } | null>(null);
  /** Microfone desta tela ligado: reenviado à sala ao reconectar (a conexão nova começa sem). */
  private micOn = false;
  /** Quem toca os quadros de voz recebidos (o `VoiceService` da página). */
  private voiceSink: ((frame: Uint8Array) => void) | null = null;
  readonly roomStatus = signal<RoomStatus>('offline');
  /** Motivo de a conexão ter caído de vez (sessão encerrada, mesa excluída…). */
  readonly roomProblem = signal('');
  /** Polígonos de visão calculados pelo servidor (jogador com névoa: ele não recebe as paredes). */
  private readonly serverVision = signal<Point[][] | null>(null);
  /**
   * Mesa online: tokens que esta tela está movendo (movimentos ainda sem resposta do servidor).
   * Eles seguem o ponteiro sem atraso; os movidos por outras pessoas deslizam (`TokensLayer.glide`).
   */
  readonly localMoves = signal<ReadonlySet<string>>(new Set(), {
    equal: (a, b) => a.size === b.size && [...a].every((id) => b.has(id)),
  });
  /** Aviso do servidor para a página mostrar (comando recusado, erro). */
  readonly roomNotice = signal<{ text: string } | null>(null);
  /** Última rolagem feita pelo servidor a pedido desta conta (a página mostra o resultado). */
  readonly serverRoll = signal<ChatMessage | null>(null);
  /** Conta atual, segundo o servidor (null = ainda sem sala). */
  private readonly me = computed(() => {
    const online = this.online();
    return online ? { id: online.userId, name: online.name } : null;
  });
  /** Id da conta atual. */
  readonly accountId = computed(() => this.me()?.id);
  /**
   * Quem aparece nos cards da mesa (sempre com você, mesmo sozinho): a lista do servidor (ou só
   * você, até ela chegar); sem sala (testes), só "Você", com o papel escolhido.
   */
  readonly people = computed<readonly RoomIdentity[]>(() => {
    const online = this.online();
    if (online) return this.presence().length ? this.presence() : [online];
    // Sem sala (testes): só você
    return [{ userId: 'local', name: 'Você', role: this.role() }];
  });
  /** Avisos "digitando" recebidos e ainda na tela: chave `lugar|conta` → onde (chat ou id da ficha) e quem. */
  private readonly typingMarks = signal<ReadonlyMap<string, { target: string; userId: string }>>(new Map());
  /** Quando cada aviso recebido some sozinho (renovado a cada aviso novo da mesma pessoa). */
  private readonly typingTimers = new Map<string, ReturnType<typeof setTimeout>>();
  /** Último aviso enviado por esta tela, por lugar (ritmo de `canNotifyTyping`). */
  private readonly typingSent = new Map<string, number>();
  /**
   * Automações dos NPCs-referência: moram no NPC do mundo e aparecem aqui como ações
   * do NPC (valem em todas as mesas do mundo).
   */
  private readonly npcAutomations = computed(() => npcAutomationsOf(this.state().entries, (e) => this.worldNpcOf(e)));
  /** NPC do mundo onde mora cada automação (id da ação → id do NPC). */
  private readonly automationHome = computed(() => new Map(this.npcAutomations().map((a) => [a.entry.id, a.npcId])));

  /**
   * Arquivos da mesa; NPC-referência mostra sempre o nome atual da ficha base, e as
   * automações dele (do mundo) entram como ações.
   */
  readonly entries = computed(() => [
    ...this.state().entries.map((e) => {
      const base = this.worldNpcOf(e);
      return base && base.name !== e.name ? { ...e, name: base.name } : e;
    }),
    ...this.npcAutomations().map((a) => a.entry),
  ]);
  readonly activeScene = computed(() => this.scenes().find((s) => s.id === this.state().activeSceneId) ?? null);
  readonly entryById = computed(() => new Map(this.entries().map((e) => [e.id, e])));
  /** Volume mestre dos sons (0–1). */
  readonly soundMaster = computed(() => this.state().soundMaster ?? 1);
  /** Mesa online: sons tocando para todos (só muda quando a lista muda de verdade). */
  readonly playingSounds = computed(
    () => {
      const entries = this.state().entries;
      return this.online() ? (this.state().playing ?? []).filter((p) => entries.some((e) => e.id === p.entryId)) : NO_PLAYING;
    },
    { equal: (a, b) => a.length === b.length && a.every((p, i) => p.entryId === b[i].entryId && p.startedAt === b[i].startedAt) },
  );
  /** Aba Lore nesta mesa: as pastas do mundo reveladas aos jogadores. */
  readonly lore = computed(() => this.state().lore ?? EMPTY_LORE);

  // --- Vista isométrica e camadas do mapa (cena ativa) ---------------------

  /** Vista isométrica da cena ativa (mapa e tokens como numa mesa vista de lado). */
  readonly isometric = computed(() => this.activeScene()?.isometric ?? false);
  /** Camadas da cena: o térreo (mapa da cena) + as de cima, de baixo para cima. */
  readonly mapLevels = computed<LevelView[]>(() => {
    const scene = this.activeScene();
    if (!scene) return [];
    return [
      { id: 'ground', index: 0, name: 'Térreo', blobId: scene.blobId },
      ...(scene.levels ?? []).map((l, i) => ({ id: l.id, index: i + 1, name: l.name, blobId: l.blobId })),
    ];
  });
  readonly levelCount = computed(() => levelCountOf(this.activeScene()));
  /** Camada que os jogadores veem. */
  readonly playerLevel = computed(() => this.clampLevel(this.activeScene()?.playerLevel ?? 0));
  /** Camada que o mestre está olhando (só nesta sessão; começa na dos jogadores). */
  private readonly gmLevel = signal(0);
  /** Camada em foco na tela: o jogador vê sempre a camada liberada pelo mestre. */
  readonly currentLevel = computed(() => (this.role() === 'player' ? this.playerLevel() : this.clampLevel(this.gmLevel())));
  /** Painel de camadas aberto (barra de ferramentas). */
  readonly levelsOpen = signal(false);
  private readonly activeSceneId = computed(() => this.state().activeSceneId);

  /** Tokens colocados na cena ativa (mesma referência enquanto não mudam). */
  readonly tokens = computed(() => this.activeScene()?.tokens ?? NO_TOKENS);
  /** Tokens da cena ativa com as configurações efetivas. */
  readonly resolvedTokens = computed(() => {
    const byId = this.entryById();
    return this.tokens().flatMap((p) => this.resolveToken(p, byId) ?? []);
  });
  /** Quem está olhando a mesa (papel + conta), para as regras de `state/permissions.ts`. */
  private readonly viewer = computed<Viewer>(() => ({ role: this.role(), userId: this.me()?.id, shared: !!this.online() }));

  /** Desenhos do andar em foco que o papel vê, por camada (o jogador não recebe os da camada do Mestre). */
  readonly layerStrokes = computed(
    () => byLayer(visibleStrokesFor(this.activeScene()?.drawings ?? NO_STROKES, this.role(), this.currentLevel()), layerOf),
    // Mover um token muda a cena, mas não os desenhos: mesma lista = a camada não redesenha
    { equal: sameLayers },
  );
  /** Desenhos da camada de trabalho no andar em foco (os que a borracha alcança). */
  readonly drawings = computed(() => this.layerStrokes()[this.workLayer()]);
  /** Anotações da cena ativa. */
  readonly notes = computed(() => this.activeScene()?.notes ?? NO_NOTES);

  /**
   * Anotações exibidas: na visão de jogador somem as "só mestre" e, com névoa,
   * as que estão fora da área visível.
   */
  readonly visibleNotes = computed(() => visibleNotesFor(this.notes(), this.role(), this.fogView()));

  // --- Névoa de guerra e paredes (cena ativa) ------------------------------

  /** Paredes e portas da camada em foco (cada camada do mapa tem as suas). */
  readonly walls = computed(
    () => {
      const level = this.currentLevel();
      return (this.activeScene()?.walls ?? NO_WALLS).filter((w) => levelOf(w) === level);
    },
    { equal: sameItems },
  );
  readonly fogEnabled = computed(() => this.activeScene()?.fog?.enabled ?? false);
  private readonly wallSegments = computed(() => wallsToSegments(this.walls()));

  /**
   * Origens de visão (tokens com visão ligada), com o alcance em px do mapa.
   * Igualdade por valor: editar algo que não afeta a visão (ex.: volume de um som)
   * não dispara novo cálculo.
   */
  private readonly visionSources = computed(
    // A névoa fica na camada em foco: enxergam os tokens dela
    () => visionSourcesOf(this.resolvedTokens(), this.currentLevel(), this.activeScene()?.gridSize ?? 70),
    { equal: sameVisionSources },
  );

  /**
   * Áreas visíveis dos tokens (recalculadas só quando token, parede ou cena mudam). Jogador
   * na mesa online: vêm prontas do servidor, que não envia as paredes a ele.
   */
  readonly visionPolygons = computed(() => {
    if (!this.fogEnabled()) return [];
    if (this.online() && this.role() === 'player') return this.serverVision() ?? [];
    return visionPolygonsOf(this.visionSources(), this.wallSegments());
  });

  // --- Memória da névoa (áreas exploradas) ---------------------------------

  /**
   * Tamanho do mapa em px, informado pelo map-stage quando o mapa da cena termina de carregar
   * (dimensiona a memória da névoa). Guarda a cena a que pertence: enquanto o mapa de outra
   * cena carrega, a memória não é tocada (senão seria recriada com o tamanho errado).
   */
  readonly worldSize = signal<{ sceneId: string; w: number; h: number } | null>(null);
  /** Lembrar áreas já vistas (padrão: ligado). */
  readonly fogMemory = computed(() => this.activeScene()?.fog?.memory ?? true);
  /** Mesma referência enquanto a memória não muda (evita decodificar a cada edição da cena). */
  private readonly exploredData = computed(() => this.activeScene()?.explored);
  /** Áreas exploradas da cena ativa (null se a memória estiver desligada ou vazia). */
  readonly explored = computed(() => {
    const data = this.exploredData();
    return this.fogEnabled() && this.fogMemory() && data ? decodeMask(data) : null;
  });

  /** Portas da cena ativa. */
  readonly doors = computed(() => this.walls().filter((w): w is DoorWall => w.kind === 'door'));

  /** Portas exibidas: o jogador, com névoa, só vê as portas que algum token já enxerga. */
  readonly visibleDoors = computed(() => {
    const fog = this.fogView();
    return visibleDoorsFor(this.doors(), this.role(), fog, (d) => doorSeen(d.points, fog.polygons));
  });

  /** Névoa da cena ativa como as regras de `state/player-view.ts` a recebem. */
  private readonly fogView = computed<FogView>(() => ({
    enabled: this.fogEnabled(),
    polygons: this.visionPolygons(),
    explored: this.explored(),
  }));

  /** Visão de jogador com névoa: a área fora da visão fica escondida. */
  readonly playerFog = computed(() => this.fogEnabled() && this.role() === 'player');

  /**
   * Tokens exibidos, por camada: na visão de jogador com névoa, só os visíveis
   * (personagens sempre aparecem).
   */
  readonly tokensByLevel = computed(() => {
    const tokens = visibleTokensFor(this.resolvedTokens(), this.role(), this.fogView(), this.activeScene()?.gridSize ?? 70);
    const byLevel = new Map<number, ResolvedToken[]>();
    for (const t of tokens) {
      const level = this.clampLevel(levelOf(t.placement));
      byLevel.set(level, [...(byLevel.get(level) ?? []), t]);
    }
    return byLevel;
  });

  // --- Camadas (Mapa, Tokens, Mestre) -------------------------------------

  /** Camada em que o mestre trabalha (só nesta sessão): o que ele coloca entra nela e só ela responde ao clique. */
  readonly activeLayer = signal<SceneLayer>('tokens');
  /** Camada de trabalho na tela: o jogador fica sempre na camada Tokens. */
  readonly workLayer = computed<SceneLayer>(() => (this.role() === 'player' ? 'tokens' : this.activeLayer()));

  /** Mestre: troca a camada de trabalho (a seleção de tokens e de item fica para trás). */
  setActiveLayer(layer: SceneLayer): void {
    if (this.role() !== 'gm' || layer === this.activeLayer()) return;
    this.activeLayer.set(layer);
    this.selectToken(null);
  }

  /** Tokens exibidos no andar em foco, por camada. */
  readonly layerTokens = computed(() => byLayer(this.tokensByLevel().get(this.currentLevel()) ?? NO_RESOLVED, (t) => layerOf(t.placement)));
  /** Tokens da camada de trabalho no andar em foco (interativos). */
  readonly visibleTokens = computed(() => this.layerTokens()[this.workLayer()]);

  /** Itens no chão do andar em foco (mesma referência enquanto não mudam). */
  private readonly drops = computed(
    () => {
      const level = this.currentLevel();
      return (this.activeScene()?.drops ?? NO_DROPS).filter((d) => levelOf(d) === level);
    },
    { equal: sameItems },
  );
  /** Itens no chão exibidos, por camada: na visão de jogador com névoa, só os que algum token enxerga. */
  readonly layerDrops = computed(() => byLayer(visibleDropsFor(this.drops(), this.role(), this.fogView()), layerOf), { equal: sameLayers });
  /** Itens no chão da camada de trabalho (interativos). */
  readonly visibleDrops = computed(() => this.layerDrops()[this.workLayer()]);

  // --- Estado da sessão (não persistido) -----------------------------------
  readonly tool = signal<TableTool>('select');
  readonly role = signal<TableRole>('gm');

  /** Mesa sem sala (testes): troca o papel; no de jogador, sai da ferramenta Névoa. Com sala, o papel é da conta. */
  setRole(role: TableRole): void {
    if (this.online()) return;
    this.applyRole(role);
  }

  private applyRole(role: TableRole): void {
    this.role.set(role);
    if (role === 'player' && this.tool() === 'fog') this.tool.set('select');
  }
  // Seleção de tokens (regras puras em utils/selection.ts). Só se altera pelos métodos abaixo,
  // para o grupo e o principal ficarem sempre coerentes.
  private readonly selection = signal<TokenSelection>(NO_SELECTION);
  /** Token principal (o último clicado; anel azul com alça): janela, ficha, quem age, camadas. */
  readonly selectedTokenId = computed(() => this.selection().primary);
  /** Todos os tokens selecionados (o grupo se move, é removido e copiado junto). */
  readonly selectedTokenIds = computed(() => this.selection().ids);

  /** Seleciona só este token (null = nenhum; também tira a seleção do item no chão). */
  selectToken(id: string | null): void {
    this.selection.set(selectOne(id));
    this.selectedDropId.set(null);
  }

  /** Shift+clique: põe ou tira o token da seleção. */
  toggleTokenSelection(id: string): void {
    this.selection.update((sel) => toggleInSelection(sel, id));
    this.selectedDropId.set(null);
  }

  /** Caixa de seleção: estes tokens (`additive` = somados aos já selecionados). */
  selectTokens(ids: readonly string[], additive: boolean): void {
    this.selection.update((sel) => selectMany(sel, ids, additive));
    if (ids.length) this.selectedDropId.set(null);
  }

  /** Item no chão selecionado (alça de tamanho; Delete o tira do mapa). Exclusivo com os tokens. */
  readonly selectedDropId = signal<string | null>(null);

  /** Seleciona um item no chão (tira a seleção dos tokens). */
  selectDrop(id: string | null): void {
    this.selection.set(NO_SELECTION);
    this.selectedDropId.set(id);
  }

  /** Tokens selecionados da camada em foco que a conta pode mover (o principal primeiro). */
  readonly movableSelection = computed(() => {
    const ids = this.selectedTokenIds();
    const primary = this.selectedTokenId();
    return this.visibleTokens()
      .filter((t) => ids.has(t.placement.id) && this.canEdit(t.entry))
      .sort((a, b) => (a.placement.id === primary ? -1 : b.placement.id === primary ? 1 : 0));
  });
  /** Da seleção que a conta pode mexer, os que podem andar (os travados ficam: arrastar, WASD). */
  readonly movingSelection = computed(() => this.movableSelection().filter((t) => !isTokenLocked(t.placement)));
  /** Modo da ferramenta Névoa: desenhar parede em linha, em círculo ou apagar. */
  readonly wallMode = signal<WallMode>('line');
  /** Mestre: mostrar paredes mesmo fora da ferramenta Névoa. */
  readonly showWallsAlways = signal(false);
  /** Parede selecionada no modo "Editar paredes". */
  readonly selectedWallId = signal<string | null>(null);
  /** Pincel da ferramenta Desenhar. */
  readonly brush = signal<Brush>({ color: BRUSH_COLORS[0], width: BRUSH_WIDTHS[1], opacity: 1, eraser: false });
  /** Desfazer/refazer das ações do mapa, por cena (só nesta sessão; ver "Desfazer e refazer"). */
  private readonly undoStacks = new Map<string, UndoStacks>();
  /** Passo de várias ações (`historyStep`): 'open' = o primeiro comando abre o passo, 'extend' = os outros entram nele. */
  private historyBatch: 'open' | 'extend' | null = null;
  /** Aplicando um desfazer/refazer: esses comandos não viram passos novos. */
  private replayingHistory = false;
  /** Paredes visíveis: durante a ferramenta Névoa ou, para o mestre, sempre (se ligado). */
  readonly wallsVisible = computed(
    () => this.tool() === 'fog' || (this.showWallsAlways() && this.role() === 'gm'),
  );

  /** Barras visíveis da mesa fora do modo imersivo (todas podem ser escondidas). */
  readonly panels = signal<TablePanels>({ scenes: true, tools: true, side: true, actions: true });

  /**
   * Modo imersivo: as barras viram faixas finas só com ícones, e cada ícone abre só a peça dele
   * (`peek`). Fica ligado até sair (tecla "\" ou o ícone), mesmo com uma peça aberta.
   */
  readonly immersive = signal(false);
  /** Modo imersivo: peças abertas pelos ícones. */
  readonly peek = signal<ImmersivePeek>(NO_PEEK);

  /** Mostra ou esconde uma barra; no modo imersivo, abre ou fecha só a peça dela (o "esconder" de cada barra fecha a peça). */
  togglePanel(name: keyof TablePanels): void {
    if (this.immersive()) {
      if (name === 'scenes' || name === 'actions') this.peek.update((p) => ({ ...p, [name]: !p[name] }));
      else if (name === 'side') this.peek.update((p) => ({ ...p, side: p.side ? null : 'chat' }));
      return;
    }
    this.panels.update((p) => ({ ...p, [name]: !p[name] }));
  }

  /**
   * Garante à mostra a barra de ferramentas ou a de ações (usado pelo menu do botão direito: as
   * opções de uma ferramenta e o "Rolar" moram nelas). No modo imersivo a de ferramentas já está
   * sempre à mostra (faixa fina) e a de ações abre como peça.
   */
  showPanel(name: 'tools' | 'actions'): void {
    if (this.immersive()) {
      if (name === 'actions') this.peek.update((p) => (p.actions ? p : { ...p, actions: true }));
      return;
    }
    this.panels.update((p) => (p[name] ? p : { ...p, [name]: true }));
  }

  /** Painel "Rolar dados" da barra de ações aberto (aqui para o menu do botão direito abri-lo). */
  readonly quickRollOpen = signal(false);

  /** Modo imersivo: abre só esta aba do painel direito ou, se já for ela, fecha. */
  togglePeekTab(tab: TablePanelTab): void {
    this.peek.update((p) => ({ ...p, side: p.side === tab ? null : tab }));
  }

  /** Modo imersivo: abre ou fecha a lista de quem está na mesa. */
  togglePeekPeople(): void {
    this.peek.update((p) => ({ ...p, people: !p.people }));
  }

  /** Entra no modo imersivo (só os ícones) ou sai dele, mostrando todas as barras. */
  toggleImmersive(): void {
    const entering = !this.immersive();
    this.immersive.set(entering);
    this.peek.set(NO_PEEK);
    if (!entering) this.panels.set({ scenes: true, tools: true, side: true, actions: true });
  }

  /** Quantas mensagens do chat já foram vistas (o chat à mostra marca; serve ao aviso de novidade). */
  readonly chatSeen = signal(0);
  /** Há mensagens no chat que ninguém viu nesta tela. */
  readonly chatUnseen = computed(() => this.chat().length > this.chatSeen());

  // --- Ações (automações) e quem age ---------------------------------------

  /** Personagens da conta atual nesta mesa (sem dono = de qualquer um). */
  readonly myCharacters = computed(() => this.entries().filter((e) => e.kind === 'character' && this.ownsCharacter(e)));
  /** NPCs que o mestre autorizou a conta atual a controlar. */
  readonly myNpcs = computed(() => this.entries().filter((e) => e.kind === 'npc' && this.controlsNpc(e)));

  /**
   * Mestre: como quem está agindo na barra de ações (sessão).
   * ACT_SELECTION = segue o token selecionado; null = ações gerais; id = ficha fixa
   * (personagem ou NPC), que não muda ao clicar em outros tokens.
   */
  readonly gmActing = signal<string | null>(ACT_SELECTION);

  /**
   * Ficha que está agindo (dona das ações da barra inferior):
   * - Mestre: a ficha escolhida na barra ou, no modo "seguir seleção", a do token selecionado
   *   (sem seleção, ninguém = ações gerais).
   * - Jogador: o personagem dele ou NPC que controla, se selecionado; senão, o primeiro personagem dele.
   */
  readonly actor = computed<TableEntry | null>(() => {
    const id = this.selectedTokenId();
    const selected = id ? (this.resolvedTokenById(id)?.entry ?? null) : null;
    if (this.role() === 'gm') {
      const acting = this.gmActing();
      if (acting === ACT_SELECTION) return selected;
      return acting ? (this.entryById().get(acting) ?? null) : null;
    }
    if (selected?.kind === 'character' && this.ownsCharacter(selected)) return selected;
    if (selected?.kind === 'npc' && this.controlsNpc(selected)) return selected;
    return this.myCharacters()[0] ?? null;
  });

  // --- Permissões das fichas (provisórias: o papel ainda é escolhido na mesa) --
  // As regras moram em state/permissions.ts (puras, reaproveitáveis pelo servidor).

  /** O NPC foi liberado pelo mestre para a conta atual. */
  controlsNpc(entry: TableEntry): boolean {
    return rules.controlsNpc(entry, this.viewer());
  }

  /** Pode editar a ficha: o mestre sempre; NPC só o jogador autorizado; personagens seguem livres. */
  canEdit(entry: TableEntry): boolean {
    return rules.canEdit(entry, this.viewer());
  }

  /** Pode editar à mão o máximo das barras de status (só o mestre). */
  readonly canEditStatusMax = computed(() => rules.canEditStatusMax(this.viewer()));

  /** O que a conta atual pode fazer com a ficha `sheetId` (regra em `rules.sheetAccess`). */
  sheetAccess(sheetId: string): SheetAccess {
    // Visão do streamer: a ficha que o mestre mandou mostrar abre inteira, só leitura
    if (this.spectator() && this.showcase()?.sheetId === sheetId) return { edit: false, sheet: true, inventory: true };
    const placementId = tokenSheetPlacement(sheetId);
    const access = rules.sheetAccess(this.viewer(), this.sheetData(sheetId), placementId ? this.findPlacement(placementId) : undefined);
    // Ficha que o mestre está mostrando aos jogadores: a parte mostrada abre em só leitura
    return this.spectator() ? access : rules.presentedAccess(access, this.presented(), sheetId);
  }

  /** Pode abrir a ficha (ao menos uma parte visível). */
  canOpenSheet(sheetId: string): boolean {
    const access = this.sheetAccess(sheetId);
    return access.sheet || access.inventory;
  }

  /** Mestre: deixa a ficha ou o inventário de um token de NPC visível (só leitura) para os jogadores, ou não. */
  toggleTokenPublic(placementId: string, part: 'sheet' | 'inventory'): void {
    const token = this.findPlacement(placementId);
    if (!token) return;
    const current = part === 'sheet' ? token.sheetPublic : token.inventoryPublic;
    // O comando leva o valor final (dois cliques simultâneos não se anulam)
    this.dispatch('setTokenPublic', { placementId, part, value: !current });
  }

  /** Token colocado (em qualquer cena), sem resolver a ficha. */
  placementById(placementId: string): TokenPlacement | undefined {
    return this.findPlacement(placementId);
  }

  /**
   * Jogadores para o "Atribuir a": os de `players` (donos de personagem) e quem está na sala agora
   * com papel de jogador, sem repetir (assim dá para entregar um personagem a quem ainda não tem um).
   */
  readonly assignablePlayers = computed(() => {
    const out = [...this.players()];
    const known = new Set(out.map((p) => p.userId));
    for (const person of this.presence()) {
      if (person.role !== 'player' || known.has(person.userId)) continue;
      known.add(person.userId);
      out.push({ userId: person.userId, label: person.name });
    }
    return out;
  });

  /**
   * Jogadores da mesa que podem receber o controle de um NPC: as contas donas de
   * personagens daqui, com os nomes dos personagens (ainda não há lista de convidados).
   */
  readonly players = computed(() => {
    const byUser = new Map<string, string[]>();
    for (const e of this.entries()) {
      if (e.kind === 'character' && e.ownerUserId) byUser.set(e.ownerUserId, [...(byUser.get(e.ownerUserId) ?? []), e.name]);
    }
    return [...byUser].map(([userId, characters]) => ({ userId, label: `Jogador de ${characters.join(', ')}` }));
  });

  // --- Quickbars (barra de baixo, montada à mão; regras em state/quickbar.ts) --------

  /** Chave das barras da conta atual (sem sala: `local`). */
  private readonly quickbarKey = computed(() => this.accountId() ?? 'local');
  /** Barras gravadas da conta (undefined = ainda não mexeu: a barra 1 é a inicial). */
  private readonly savedQuickbars = computed(() => this.state().quickbars?.[this.quickbarKey()]);

  /**
   * Barra 1 inicial, até a conta mexer em alguma barra (ninguém perde o que tinha na barra antiga):
   * jogador = as automações do primeiro personagem dele; mestre = as automações gerais.
   */
  private readonly initialQuickbar = computed<Quickbar>(() => {
    const owner = this.role() === 'gm' ? null : this.myCharacters().at(0)?.id;
    if (owner === undefined) return [];
    return this.automationsOf(owner)
      .slice(0, QUICKBAR_SLOTS)
      .map((e): QuickbarRef => ({ kind: 'entry', id: e.id }));
  });

  /** As barras da conta atual (QUICKBAR_COUNT barras de QUICKBAR_SLOTS espaços). */
  readonly myQuickbars = computed<Quickbar[]>(() => {
    const saved = this.savedQuickbars();
    if (saved) return saved;
    const bars = emptyQuickbars();
    this.initialQuickbar().forEach((ref, i) => (bars[0][i] = ref));
    return bars;
  });

  /** Barra à mostra (só na sessão: a mesa sempre abre na primeira). */
  readonly activeQuickbar = signal(0);
  /** Referências da barra à mostra (o que cada espaço guarda). */
  readonly activeQuickbarRefs = computed<Quickbar>(() => this.myQuickbars()[this.activeQuickbar()] ?? []);

  /** Espaços da barra à mostra, prontos para desenhar (null = vazio, apagado ou fora do alcance). */
  readonly quickbarSlots = computed<(QuickbarItem | null)[]>(() => {
    const byId = this.entryById();
    const lore = this.worldbuild.byId();
    const items = this.tableItemById();
    const sources = {
      entry: (id: string) => byId.get(id),
      lore: (id: string) => (this.canSeeLoreItem(id) ? lore.get(id) : undefined),
      tableItem: (id: string) => items.get(id),
      // Item do inventário: o nome como o inventário mostra (só de ficha que a conta pode abrir)
      inventory: (sheetId: string, inventoryId: string) => {
        if (!this.canOpenSheet(sheetId)) return undefined;
        const entry = this.inventoryOf(sheetId).find((i) => i.id === inventoryId);
        return entry ? inventoryRow(entry, { own: lore, table: items }).name : undefined;
      },
    };
    return this.activeQuickbarRefs().map((ref) => resolveQuickbarSlot(ref, sources));
  });

  /** Mostra a barra anterior (-1) ou a próxima (+1), dando a volta. */
  stepQuickbar(delta: number): void {
    this.activeQuickbar.update((bar) => (bar + delta + QUICKBAR_COUNT) % QUICKBAR_COUNT);
  }

  /** A conta pode pôr isto na barra? (o jogador só o que vê; regra em `canPinToQuickbar`) */
  canPinToQuickbar(ref: QuickbarRef): boolean {
    const lore = this.worldbuild.byId();
    const loreVisible = (id: string) => {
      const item = lore.get(id);
      return !!item && item.type !== 'folder' && this.canSeeLoreItem(id);
    };
    return canPinToQuickbar(ref, this.state(), this.viewer(), loreVisible);
  }

  /** Põe (ou tira, com null) um objeto no espaço `index` da barra à mostra. Devolve se pôs. */
  setQuickbarSlot(index: number, ref: QuickbarRef | null): boolean {
    if (ref && !this.canPinToQuickbar(ref)) return false;
    const bar = this.activeQuickbar();
    const slots = [...this.activeQuickbarRefs()];
    slots[index] = ref;
    this.writeQuickbar(bar, slots);
    return true;
  }

  /** Troca dois espaços da barra à mostra (arrastar de um para o outro). */
  moveQuickbarSlot(from: number, to: number): void {
    if (from === to) return;
    const bar = this.activeQuickbar();
    const slots = [...this.activeQuickbarRefs()];
    [slots[from], slots[to]] = [slots[to] ?? null, slots[from] ?? null];
    this.writeQuickbar(bar, slots);
  }

  /**
   * Grava a barra. Na primeira mudança da conta, a barra 1 inicial (calculada) é gravada antes,
   * para não se perder quando a mudança é em outra barra.
   */
  private writeQuickbar(bar: number, slots: Quickbar): void {
    const userId = this.quickbarKey();
    if (!this.savedQuickbars() && bar !== 0) this.dispatch('setQuickbar', { userId, bar: 0, slots: this.myQuickbars()[0] ?? [] });
    this.dispatch('setQuickbar', { userId, bar, slots });
  }

  /** Automações de uma ficha (null = gerais do mestre). */
  automationsOf(ownerEntryId: string | null): TableEntry[] {
    return this.entries().filter((e) => e.kind === 'automation' && (e.ownerEntryId ?? null) === ownerEntryId);
  }

  /** O personagem é da conta atual? (personagem sem dono vale para qualquer um) */
  ownsCharacter(entry: TableEntry): boolean {
    return rules.ownsCharacter(entry, this.viewer());
  }

  /**
   * Ficha de quem age: com o token do NPC que age selecionado, a cópia daquele token
   * (as tags dele valem na rolagem); senão, a ficha da entrada.
   */
  readonly actorSheetId = computed<string | null>(() => {
    const actor = this.actor();
    if (!actor) return null;
    const selected = this.selectedTokenId();
    if (actor.kind === 'npc' && selected && this.findPlacement(selected)?.entryId === actor.id) return NPC_TOKEN_SHEET + selected;
    return actor.id;
  });

  /**
   * Usa uma ação: rola os dados, registra no chat em nome de quem agiu e, se a ação
   * tiver efeito especial, deixa o efeito "na mão" (ferramenta Efeitos) para o usuário lançar.
   * `sheetId`: ficha que agiu (ex.: "Usar" na ficha de um token); padrão = quem age na barra,
   * se for o dono da ação, ou o próprio dono.
   */
  useAction(entry: TableEntry, sheetId?: string): ActionUse | RollRefused | RollSent {
    const config = entry.roll ?? DEFAULT_ROLL;
    const actorSheet = this.actor()?.id === entry.ownerEntryId ? this.actorSheetId() : null;
    const sheet = sheetId ?? actorSheet ?? entry.ownerEntryId;
    // O nível atual das tags da ficha que agiu entra no modificador; com Aspecto mágico, gasta o Custo salvo na ação
    const levels = this.tagLevelsOf(sheet ?? undefined);
    const mana = manaCost(config, levels, this.magicTagIds(sheet));
    const shortfall = this.manaShortfall(sheet, mana);
    if (shortfall) return { refused: shortfall };
    // Aspectos com Habilidades: lembrete na tela (elas ainda não entram na conta)
    this.remindSkills(sheet, config);
    // Mesa online: quem sorteia é o servidor (com as tags atuais da ficha); o resultado vem no chat
    if (this.room) {
      if (!this.sendRoll({ sheetId: sheet ?? undefined, roll: config, label: entry.name, icon: entry.icon ?? 'bolt' })) {
        return { refused: 'Sem conexão com o servidor.' };
      }
      this.armEffect(entry);
      return { sent: true, armed: !!entry.effect };
    }
    const roll: RollResult = {
      action: entry.name,
      icon: entry.icon ?? 'bolt',
      dice: config.dice,
      ...rollDice(config, Math.random, levels),
      ...(mana > 0 && { mana }),
    };
    const author = (sheet && this.sheetData(sheet)?.name) ?? this.actor()?.name ?? this.userName();
    this.spendMana(sheet, mana);
    this.pushChat({ author, roll });
    // Estudos ligados à ação acumulam SA conforme o resultado
    const levelUps = this.trainStudies(sheet, (config.attributes ?? []).map(baseTagId), roll);
    this.armEffect(entry);
    return { author, roll, armed: !!entry.effect, levelUps };
  }

  /** Ação com efeito especial: deixa o efeito "na mão" (ferramenta Efeitos) até o próximo arraste. */
  private armEffect(entry: TableEntry): void {
    if (entry.effect) this.armFx(entry.effect, entry.name);
  }

  /**
   * Deixa um efeito "na mão" para um lançamento (ação com efeito ou efeito da Quickbar); depois volta
   * à ferramenta anterior. Não muda a forma/cor escolhidas na ferramenta Efeitos. `label`: aviso do mapa.
   */
  armFx(fx: FxStyle, label: string): void {
    if (this.tool() !== 'fx') this.fxReturnTool = this.tool();
    this.armedFx.set({ kind: fx.kind, color: fx.color, action: label });
    this.tool.set('fx');
  }

  /**
   * Rolagem básica (botão "Rolar dados" da barra de ações): não é uma ação salva — dado e
   * modificador (já com as tags escolhidas) valem só para esta rolagem. Vai para o chat em
   * nome da ficha `sheetId` (ou do mestre/conta, sem ficha). `studies`: estudos ligados a esta
   * rolagem (sem modificador; acumulam SA conforme o resultado). `itemModifier`: valor das
   * etiquetas de itens escolhidas (exibido à parte no chat); `itemsAdded`: ele já está em `modifier`.
   * `mana`: Custo de Espírito escolhido (só com Aspecto mágico), gasto da barra (quem chama confere
   * antes com `manaShortfall`; aqui o gasto nunca deixa a barra abaixo de 0).
   */
  quickRoll(
    dice: DiceKind,
    modifier: number,
    sheetId: string | null,
    itemModifier = 0,
    studies: readonly string[] = [],
    itemsAdded = false,
    mana = 0,
    config?: RollConfig,
  ): { author: string; roll: RollResult; levelUps: string[] } | null {
    // Mesa online: o servidor sorteia e soma as tags com a ficha atual (`config`: o que foi escolhido, sem
    // os níveis); o modificador digitado já traz as etiquetas de status. null = enviado, o resultado vem no chat
    if (this.room) {
      const base: RollConfig = config ?? { dice, modifier };
      const roll: RollConfig = { ...base, modifier: Math.max(-99, Math.min(99, Math.round(base.modifier))) };
      if (!this.sendRoll({ sheetId: sheetId ?? undefined, roll, label: 'Rolagem', icon: 'casino', ...(studies.length && { studies: [...studies] }) })) {
        this.roomNotice.set({ text: 'Sem conexão com o servidor.' });
      }
      return null;
    }
    const spent = rollUsesTags(dice) ? mana : 0;
    const roll: RollResult = {
      action: 'Rolagem',
      icon: 'casino',
      dice,
      ...rollDice({ dice, modifier }),
      itemModifier,
      itemsAdded,
      ...(spent > 0 && { mana: spent }),
    };
    const author = (sheetId && this.sheetData(sheetId)?.name) || this.userName();
    this.spendMana(sheetId, spent);
    this.pushChat({ author, roll });
    // Treinam os estudos marcados e os ligados às tags usadas (como no servidor)
    const trained = [...studies, ...(config?.attributes ?? []).map(baseTagId)];
    return { author, roll, levelUps: this.trainStudies(sheetId, trained, roll) };
  }

  // --- Chat ----------------------------------------------------------------

  readonly chat = computed(() => this.state().chat ?? NO_MESSAGES);

  /**
   * Envia uma mensagem de texto em nome da conta atual. `to` (mesa online) = privada para essa
   * conta: só ela e você a veem (o servidor confere que ela está na mesa e carimba o nome).
   */
  sendChat(text: string, to?: RoomIdentity): void {
    const trimmed = text.trim();
    if (!trimmed) return;
    const target = to && this.room ? { to: to.userId, toName: to.role === 'gm' ? 'Mestre' : to.name } : {};
    this.pushChat({ author: this.userName(), text: trimmed, ...target });
    // Quem viu "digitando" tira o aviso na hora (a mensagem chegou)
    if (this.room && this.typingSent.delete(CHAT_TYPING)) this.room.sendEvent({ kind: 'typing', done: true });
  }

  // --- Aviso "digitando" (mesa online) ---------------------------------------

  /**
   * Esta conta está digitando no chat (sem `sheetId`) ou editando uma ficha: avisa os outros,
   * no máximo a cada `TYPING_NOTICE_MS` por lugar. Passageiro: não é gravado. Mesa local: nada.
   */
  notifyTyping(sheetId?: string): void {
    if (!this.room) return;
    const target = sheetId ?? CHAT_TYPING;
    const now = Date.now();
    if (!canNotifyTyping(this.typingSent.get(target), now)) return;
    this.typingSent.set(target, now);
    this.room.sendEvent({ kind: 'typing', ...(sheetId !== undefined && { sheetId }) });
  }

  /** Nomes de quem está digitando no chat agora (sem você). */
  chatTypists(): string[] {
    return this.typistsIn(CHAT_TYPING);
  }

  /** Nomes de quem está editando a ficha agora (sem você): o aviso no topo da ficha. */
  override editorsOf(id: string): string[] {
    return this.typistsIn(id);
  }

  private typistsIn(target: string): string[] {
    const me = this.accountId();
    const names = new Map(this.people().map((p) => [p.userId, p.name]));
    return [...this.typingMarks().values()]
      .filter((m) => m.target === target && m.userId !== me)
      .map((m) => names.get(m.userId) ?? 'Alguém');
  }

  /** Aviso recebido: fica na tela por `TYPING_SHOW_MS` (renovado a cada aviso) ou sai na hora (`done`). */
  private markTyping(userId: string, target: string, done: boolean): void {
    const key = `${target}|${userId}`;
    clearTimeout(this.typingTimers.get(key));
    if (done) {
      this.unmarkTyping(key);
      return;
    }
    if (!this.typingMarks().has(key)) this.typingMarks.update((marks) => new Map(marks).set(key, { target, userId }));
    this.typingTimers.set(key, setTimeout(() => this.unmarkTyping(key), TYPING_SHOW_MS));
  }

  private unmarkTyping(key: string): void {
    this.typingTimers.delete(key);
    this.typingMarks.update((marks) => {
      if (!marks.has(key)) return marks;
      const next = new Map(marks);
      next.delete(key);
      return next;
    });
  }

  /** Saiu da sala: esquece os avisos (recebidos e enviados). */
  private clearTyping(): void {
    for (const timer of this.typingTimers.values()) clearTimeout(timer);
    this.typingTimers.clear();
    this.typingSent.clear();
    this.typingMarks.set(new Map());
  }

  clearChat(): void {
    this.dispatch('clearChat', {});
  }

  private pushChat(message: Pick<ChatMessage, 'author' | 'text' | 'roll' | 'to' | 'toName'>): void {
    const full: ChatMessage = { id: newId(), at: Date.now(), userId: this.me()?.id ?? '', role: this.role(), ...message };
    this.dispatch('addChatMessage', { message: full });
  }

  private userName(): string {
    return this.role() === 'gm' ? 'Mestre' : (this.me()?.name ?? 'Jogador');
  }

  // --- Efeitos especiais (transitórios) ------------------------------------

  /** Efeito escolhido na ferramenta Efeitos. */
  readonly fxStyle = signal<FxStyle>(DEFAULT_FX);
  /** Efeito de uma ação, esperando o usuário arrastar no mapa (vale para um lançamento). */
  readonly armedFx = signal<ArmedFx | null>(null);
  /** Efeitos em exibição no mapa. */
  readonly effects = signal<FxInstance[]>([]);
  /** Último ping de outra pessoa (o mapa mostra). */
  readonly remotePing = signal<Point | null>(null);
  /** Ferramenta para a qual voltar depois de lançar o efeito de uma ação. */
  private fxReturnTool: TableTool = 'select';

  /**
   * Lança um efeito de `from` até `to` (o da ação armada, ou o da ferramenta).
   * `scale` = zoom atual (tamanhos mínimos legíveis do desenho).
   */
  castFx(from: Point, to: Point, scale: number): void {
    const armed = this.armedFx();
    const { kind, color } = armed ?? this.fxStyle();
    const id = newId();
    // "Fixar no mapa": vai para a cena (salvo) e fica repetindo até ser removido
    const sceneId = this.activeSceneId();
    if (this.fxFixed() && sceneId) {
      const level = this.currentLevel();
      const fx: FixedFx = {
        id,
        kind,
        color,
        from,
        to,
        seed: Math.floor(Math.random() * 2 ** 32),
        scale,
        ...(level > 0 && { level }),
        ownerUserId: this.me()?.id,
      };
      this.dispatch('addFixedFx', { sceneId, fx });
      if (armed) this.cancelArmedFx();
      return;
    }
    // Mesma semente nas outras máquinas: todos veem o mesmo desenho
    const seed = Math.floor(Math.random() * 2 ** 32);
    this.showFx(kind, color, from, to, scale, seed);
    if (this.room && sceneId) {
      const level = this.currentLevel();
      this.room.sendEvent({ kind: 'fx', sceneId, fx: { kind, color, from, to, seed, scale, ...(level > 0 && { level }) } });
    }
    if (armed) this.cancelArmedFx();
  }

  /** Mostra um efeito na tela (transitório: sai sozinho ao terminar). */
  private showFx(kind: FxKind, color: string, from: Point, to: Point, scale: number, seed: number): void {
    const id = newId();
    const drawing = buildFx(kind, color, from, to, { uid: `fx-${id}`, scale, grid: this.activeScene()?.gridSize ?? 70, random: seededRandom(seed) });
    this.effects.update((list) => [...list, { id, drawing }]);
    setTimeout(() => this.effects.update((list) => list.filter((f) => f.id !== id)), drawing.duration + 100);
  }

  // --- Efeitos fixos no mapa (salvos na cena) ------------------------------

  /** Lançar os próximos efeitos fixos no mapa (sessão; opção do menu da ferramenta Efeitos). */
  readonly fxFixed = signal(false);

  /** Efeitos fixos da camada em foco (mesma referência enquanto não mudam). */
  readonly fixedFxList = computed(
    () => {
      const level = this.currentLevel();
      return (this.activeScene()?.effects ?? NO_FIXED_FX).filter((f) => levelOf(f) === level);
    },
    { equal: sameItems },
  );

  /** Desenhos dos efeitos fixos, remontados sempre iguais (mesma semente e zoom do lançamento). */
  readonly fixedEffects = computed<FxInstance[]>(() => {
    const grid = this.activeScene()?.gridSize ?? 70;
    return this.fixedFxList().map((f) => ({
      id: f.id,
      drawing: buildFx(f.kind, f.color, f.from, f.to, { uid: `fx-${f.id}`, scale: f.scale, grid, random: seededRandom(f.seed) }),
    }));
  });

  /** Pode tirar este efeito fixo? (quem lançou e o mestre) */
  canRemoveFixedFx(fx: FixedFx): boolean {
    return rules.canRemoveFixedFx(fx, this.viewer());
  }

  removeFixedFx(fxId: string): void {
    const sceneId = this.activeSceneId();
    const fx = this.fixedFxList().find((f) => f.id === fxId);
    if (sceneId && fx && this.canRemoveFixedFx(fx)) this.dispatch('removeFixedFx', { sceneId, fxId });
  }

  /** Tira os efeitos fixos da camada em foco que a conta pode remover. */
  clearFixedFx(): void {
    const sceneId = this.activeSceneId();
    const fxIds = this.fixedFxList().filter((f) => this.canRemoveFixedFx(f)).map((f) => f.id);
    if (sceneId && fxIds.length) this.dispatch('clearFixedFx', { sceneId, fxIds });
  }

  /** Desarma o efeito da ação e volta à ferramenta anterior. */
  cancelArmedFx(): void {
    if (!this.armedFx()) return;
    this.armedFx.set(null);
    this.tool.set(this.fxReturnTool);
  }

  constructor() {
    super();
    // Memória da névoa: tudo o que os tokens enxergam fica marcado como explorado.
    // (Salvar a máscara não altera a visão, então este efeito não se realimenta.)
    effect(() => {
      const polys = this.visionPolygons();
      const size = this.worldSize();
      if (polys.length && size && this.fogMemory()) untracked(() => this.markExplored(polys, size));
    });

    // Mesa online: quem marca a memória é o servidor, com a visão oficial dos jogadores; ele não
    // lê a imagem do mapa, então o mestre informa o tamanho dela (uma vez por mapa).
    effect(() => {
      const size = this.worldSize();
      const scene = this.activeScene();
      if (!this.online() || this.role() !== 'gm' || !size || !scene || size.sceneId !== scene.id) return;
      if (scene.mapSize?.w !== size.w || scene.mapSize?.h !== size.h) {
        untracked(() => this.dispatch('setMapSize', { sceneId: scene.id, w: size.w, h: size.h }));
      }
    });

    // Jogador na mesa online: busca de novo a Lore quando o que ele pode ver do mundo muda
    effect(() => {
      if (this.loreNeeds()) untracked(() => this.worldbuild.refreshOnline());
    });

    // Trocar de ferramenta à mão desarma o efeito de uma ação
    effect(() => {
      if (this.tool() !== 'fx') untracked(() => this.armedFx.set(null));
    });

    // Ao abrir outra cena, o mestre começa olhando a camada dos jogadores
    effect(() => {
      this.activeSceneId();
      untracked(() => this.gmLevel.set(this.activeScene()?.playerLevel ?? 0));
    });

    // Ações de NPCs-referência criadas antes (gravadas na mesa) passam a morar no NPC do mundo,
    // com o mesmo id. Só move quando o NPC do mundo está carregado (o mundo certo).
    effect(() => {
      // Mesa online: quem grava no mundo é o mestre (e o mundo dele precisa ter carregado)
      if (!this.loaded() || (this.online() && (this.role() !== 'gm' || !this.worldbuild.loaded()))) return;
      const legacy = this.state().entries.filter((e) => e.kind === 'automation' && !!this.abilityTarget(e.ownerEntryId));
      if (!legacy.length) return;
      untracked(() => {
        for (const action of legacy) {
          this.dispatch('removeEntry', { entryId: action.id });
          this.placeEntry(action);
        }
      });
    });
  }

  // --- Carregamento --------------------------------------------------------

  /**
   * Jogador na mesa online: o que ele precisa do mundo muda com a mesa (pastas reveladas, NPCs à
   * vista, itens nos inventários e no chão). Texto: mudanças que não tocam nisso não buscam nada.
   */
  private readonly loreNeeds = computed(() => {
    if (!this.online() || this.role() === 'gm') return '';
    const state = this.state();
    const npcs = state.entries.flatMap((e) => e.worldNpcId ?? []);
    return JSON.stringify([...(state.lore?.revealed ?? []), ...npcs, ...worldItemRefs(state)].sort());
  });

  /**
   * Mesa sem sala, só na memória (nada é gravado): usada pelos testes do serviço. O app sempre
   * abre a mesa pela sala (`connect`).
   */
  openInMemory(state?: TableState): void {
    this.disconnect();
    this.tableId = '';
    this.state.set(normalizeState(state));
    this.loaded.set(true);
  }

  /**
   * Abre a mesa: conecta na sala do servidor e espera o estado inicial (`welcome`).
   * Até lá, nenhum comando é aplicado.
   */
  connect(tableId: string, options: { streamer?: boolean } = {}): void {
    this.flush();
    this.disconnect();
    this.tableId = tableId;
    this.loaded.set(false);
    this.spectator.set(!!options.streamer);
    // Arquivos da mesa online (mapas, tokens, sons, itens) vão para o servidor
    this.files = new ServerFileStore(this.api, { tableId });
    this.room = new TableRoom(
      tableId,
      (message) => this.onRoomMessage(message),
      (status, reason) => {
        this.roomStatus.set(status);
        this.roomProblem.set(reason ?? '');
      },
      (frame) => this.voiceSink?.(frame),
      !!options.streamer,
    );
  }

  // --- Modo Streamer ---------------------------------------------------------------

  /** Configuração do Modo Streamer gravada na mesa (padrões em mesas antigas). */
  readonly streamerSettings = computed(() => normalizeStreamer(this.state().streamer), { equal: (a, b) => JSON.stringify(a) === JSON.stringify(b) });
  /** Estado da mesa como a tela o vê, só leitura (a visão do streamer compara um com o seguinte). */
  readonly tableState = this.state.asReadonly();

  /** Mestre: grava a configuração do Modo Streamer (valor final). */
  setStreamerSettings(settings: StreamerSettings): void {
    this.dispatch('setStreamer', { settings: normalizeStreamer(settings) });
  }

  /**
   * Mestre: mostra a janela `id` na transmissão (null = para de mostrar). `sheetId` = a ficha da mesa
   * que ela exibe, para a visão do streamer recebê-la inteira. O botão acende quando o servidor confirma.
   */
  setShowcase(id: string | null, sheetId?: string): void {
    this.room?.sendEvent({ kind: 'showcase', id, ...(id && sheetId && { sheetId }) });
  }

  /**
   * Mestre: mostra a janela `id` aos jogadores (ou para). `sheetId` = a ficha da mesa que ela exibe;
   * `part` = só a aba Ficha ou só o Inventário. O botão acende quando o servidor confirma (`presented`).
   */
  setPresented(id: string, active: boolean, sheetId?: string, part?: PresentedPart): void {
    this.room?.sendEvent({ kind: 'present', id, active, ...(active && sheetId && { sheetId }), ...(active && part && { part }) });
  }

  /** A janela `id` está sendo mostrada aos jogadores (com a parte, se for só uma). */
  presentedOf(id: string): Presentation | undefined {
    return this.presented().find((p) => p.id === id);
  }

  /** Mestre: manda a visão do streamer mostrar esta vista (null = vista geral). */
  sendStreamerView(view: StreamerView | null): void {
    const sceneId = this.activeSceneId();
    if (this.room && sceneId) this.room.sendEvent({ kind: 'streamerView', sceneId, view });
  }

  // --- Pessoas na mesa (mesa online) ------------------------------------------------

  /**
   * Só o mestre: tira o jogador desta sessão. Ele cai na hora e só volta quando a sala fechar
   * (todos saírem); continua membro da mesa. A lista de quem está na mesa atualiza sozinha.
   */
  kickFromSession(userId: string): void {
    if (this.role() === 'gm') this.room?.kick(userId);
  }

  // --- Voz (mesa online) ---------------------------------------------------------

  /** Liga/desliga o microfone desta tela na sala (só então a voz enviada é repassada). */
  setMic(on: boolean): void {
    this.micOn = on;
    this.room?.sendMic(on);
  }

  /** Envia um quadro de voz já montado (`utils/voice-frame.ts`). false = descartado. */
  sendVoice(frame: Uint8Array<ArrayBuffer>): boolean {
    return !!this.room?.sendVoice(frame);
  }

  /** Registra quem recebe os quadros de voz dos outros (null = ninguém). */
  onVoiceFrame(sink: ((frame: Uint8Array) => void) | null): void {
    this.voiceSink = sink;
  }

  /** Sai da sala (ao sair da mesa ou abrir outra). */
  disconnect(): void {
    if (!this.room) return;
    // O que foi digitado e ainda espera a pausa vai antes de fechar
    this.sendBursts();
    this.loaded.set(false);
    this.room?.close();
    this.room = null;
    this.sync = null;
    this.localMoves.set(new Set());
    this.files = new MemoryFileStore();
    this.online.set(null);
    this.presence.set([]);
    this.voices.set([]);
    this.micOn = false;
    this.streamerView.set(null);
    this.showcase.set(null);
    this.presented.set([]);
    this.remoteFx.set(null);
    this.clearTyping();
    this.serverVision.set(null);
    this.roomStatus.set('offline');
  }

  /** Mensagem da sala: estado inicial, confirmações, comandos dos outros e estados projetados. */
  private onRoomMessage(message: RoomMessage): void {
    switch (message.t) {
      case 'welcome':
        this.online.set(message.you);
        this.applyRole(message.you.role);
        this.serverVision.set(message.vision);
        this.restartSync(normalizeState(message.state), message.version);
        this.loaded.set(true);
        // Reconectou falando: a conexão nova começa sem microfone na sala
        if (this.micOn) this.room?.sendMic(true);
        return;
      case 'state':
        this.serverVision.set(message.vision);
        if (this.sync) this.applySync(replaceState(this.sync, normalizeState(message.state), message.version));
        return;
      case 'cmd':
        if (this.sync) this.applySync(remoteCommand(this.sync, { type: message.type, payload: message.payload } as TableCommand, message.version));
        return;
      case 'ack':
        if (message.type === 'roll') this.serverRoll.set(message.payload as ChatMessage);
        else if (this.sync) this.applySync(ackCommand(this.sync, message.seq, { type: message.type, payload: message.payload } as TableCommand, message.version));
        return;
      case 'nack':
        if (this.sync) this.applySync(rejectCommand(this.sync, message.seq));
        this.roomNotice.set({ text: `O servidor recusou: ${message.reason}` });
        return;
      case 'error':
        this.roomNotice.set({ text: message.message });
        return;
      case 'world':
        // Mestre: só os itens desatualizados na tela dele; jogador: a Lore projetada de novo
        if (message.items) this.worldbuild.syncRemote(message.items);
        else this.worldbuild.refreshOnline();
        return;
      case 'presence':
        this.presence.set(message.people);
        return;
      case 'voices':
        this.voices.set(message.speakers);
        return;
      case 'event':
        this.onRoomEvent(message.event, message.by);
        return;
    }
  }

  /**
   * Estado inicial do `welcome` (a reconexão também chega aqui). O estado do servidor substitui os
   * pendentes, mas os valores absolutos em rajada (texto digitado, tokens movidos, volume) voltam por
   * cima e são reenviados: o que foi feito durante a queda não se perde.
   */
  private restartSync(state: TableState, version: number): void {
    const room = this.room;
    const replay = room && this.sync ? replayAfterReconnect(this.sync.pending) : [];
    this.dropBursts();
    let sync = startSync(state, version);
    const sent: PendingCommand[] = [];
    for (const command of replay) {
      const seq = room?.nextSeq() ?? 0;
      const next = localCommand(sync, seq, command);
      // Sem efeito no estado novo (ex.: o token foi removido por outra pessoa): fica de fora
      if (next === sync) continue;
      sync = next;
      sent.push({ seq, command });
    }
    this.applySync(sync);
    for (const { seq, command } of sent) this.sendToRoom(seq, command);
  }

  /**
   * Evento de outra pessoa (`by`): "digitando" (chat ou ficha) ou ping/efeito, que aparece se for
   * a cena aberta (efeito: na camada em foco).
   */
  private onRoomEvent(event: RoomEvent, by: string): void {
    if (event.kind === 'typing') {
      this.markTyping(by, event.sheetId ?? CHAT_TYPING, !!event.done);
      return;
    }
    if (event.kind === 'showcase') {
      this.showcase.set(event.id ? { id: event.id, ...(event.sheetId && { sheetId: event.sheetId }) } : null);
      return;
    }
    if (event.kind === 'presented') {
      this.presented.set(event.items);
      return;
    }
    if (event.kind === 'present') return;
    if (event.sceneId !== this.activeSceneId()) return;
    if (event.kind === 'streamerView') {
      this.streamerView.set({ view: event.view, at: Date.now() });
      return;
    }
    if (event.kind === 'ping') {
      this.remotePing.set({ x: event.x, y: event.y });
      return;
    }
    const { fx } = event;
    if (levelOf(fx) !== this.currentLevel()) return;
    this.showFx(fx.kind, fx.color, fx.from, fx.to, fx.scale, fx.seed);
    this.remoteFx.set({ from: fx.from, to: fx.to, at: Date.now() });
  }

  /** Marca um ping para os outros na mesa online (sem sala, só o próprio mapa mostra). */
  sendPing(p: Point): void {
    const sceneId = this.activeSceneId();
    if (this.room && sceneId) this.room.sendEvent({ kind: 'ping', sceneId, x: p.x, y: p.y });
  }

  /**
   * Envia as rajadas pendentes, cada uma como um comando só (troca os pendentes dela por ele). Sem
   * conexão, elas ficam guardadas (e na tela) até o `welcome` da reconexão, que as reenvia.
   */
  private sendBursts(): void {
    if (this.room && !this.room.ready) {
      clearTimeout(this.burstTimer);
      clearTimeout(this.typingTimer);
      this.burstTimer = this.typingTimer = this.typingSince = undefined;
      return;
    }
    const bursts = [...this.bursts.values()];
    this.dropBursts();
    if (!this.room || !this.sync) return;
    for (const { seqs, commands } of bursts) {
      const command = mergeBurst(commands);
      const seq = this.room.nextSeq();
      this.applySync(squashPending(this.sync, seqs, seq, command));
      this.sendToRoom(seq, command);
    }
  }

  /** Esquece as rajadas ainda não enviadas e os temporizadores delas. */
  private dropBursts(): void {
    clearTimeout(this.burstTimer);
    clearTimeout(this.typingTimer);
    this.burstTimer = this.typingTimer = this.typingSince = undefined;
    this.bursts.clear();
  }

  /**
   * Digitação na ficha: envia depois de `TYPING_PAUSE_MS` sem teclas, ou quando a digitação sem
   * pausa chega a `TYPING_MAX_MS`. Qualquer outro comando, sair da mesa ou fechar a página envia antes.
   */
  /** A digitação é na ficha que o mestre está mostrando na transmissão? */
  private typingOnStream(command: Extract<TableCommand, { type: 'patchSheet' | 'patchGuild' }>): boolean {
    const shown = this.showcase()?.sheetId;
    return !!shown && shown === (command.type === 'patchSheet' ? command.payload.sheetId : command.payload.entryId);
  }

  private scheduleTyping(): void {
    const now = Date.now();
    this.typingSince ??= now;
    clearTimeout(this.typingTimer);
    const wait = Math.max(0, Math.min(TYPING_PAUSE_MS, this.typingSince + TYPING_MAX_MS - now));
    this.typingTimer = setTimeout(() => this.sendBursts(), wait);
  }

  /** Envia um comando já aplicado na tela; sem conexão, desfaz (ao reconectar, o servidor manda tudo de novo). */
  private sendToRoom(seq: number, command: TableCommand): void {
    if (this.room?.sendCommand(seq, command.type, command.payload) || !this.sync) return;
    this.applySync(rejectCommand(this.sync, seq));
    this.roomNotice.set({ text: 'Sem conexão com o servidor: a alteração não foi feita.' });
  }

  private applySync(sync: SyncState): void {
    this.sync = sync;
    // Junto com o estado: o token que eu movo nunca recebe a transição no mesmo quadro em que anda
    this.localMoves.set(pendingMoveIds(sync));
    this.state.set(sync.view);
  }

  private sendRoll(roll: RoomRoll): boolean {
    // Edições em espera (rajadas) saem antes: senão o servidor rola com a ficha velha, e o patch atrasado
    // desfaz o que a rolagem mudou (SA, nível do Aspecto, Aspecto novo)
    this.sendBursts();
    return !!this.room?.sendRoll(this.room.nextSeq(), roll);
  }

  // --- Cenas ---------------------------------------------------------------

  /** Cria uma cena (com mapa opcional) e a torna ativa. */
  async addScene(file?: File): Promise<Scene> {
    // Envio recusado: a cena é criada sem mapa (o aviso explica o motivo)
    const blobId = (file && (await this.uploadFile(file))) || undefined;
    const scene: Scene = {
      id: newId(),
      name: file?.name.replace(/\.[^.]+$/, '') ?? `Cena ${this.scenes().length + 1}`,
      blobId,
      gridSize: 70,
      showGrid: true,
      tokens: [],
      fog: { enabled: false },
      walls: [],
      drawings: [],
      notes: [],
    };
    this.dispatch('addScene', { scene });
    this.selectToken(null);
    return scene;
  }

  /** Troca (ou define) o mapa de uma cena. */
  async setSceneMap(sceneId: string, file: File): Promise<void> {
    const old = this.scenes().find((s) => s.id === sceneId)?.blobId;
    const blobId = await this.uploadFile(file);
    if (!blobId) return;
    this.updateScene(sceneId, { blobId });
    if (old) void this.files.remove(old);
  }

  updateScene(id: string, patch: Partial<Omit<Scene, 'id'>>): void {
    this.dispatch('updateScene', { sceneId: id, patch });
  }

  setActiveScene(id: string): void {
    this.dispatch('setActiveScene', { sceneId: id });
    this.selectToken(null);
  }

  /** Exclui a cena e apaga os arquivos dos mapas dela (térreo e camadas). */
  removeScene(id: string): void {
    const scene = this.scenes().find((s) => s.id === id);
    this.dispatch('removeScene', { sceneId: id });
    for (const blobId of [scene?.blobId, ...(scene?.levels ?? []).map((l) => l.blobId)]) {
      if (blobId) void this.files.remove(blobId);
    }
    // Imagens personalizadas dos inventários dos tokens de NPC da cena e dos itens no chão
    for (const token of scene?.tokens ?? []) this.deleteInventoryBlobs(token.sheet?.inventory);
    this.deleteInventoryBlobs(scene?.drops?.map((d) => d.item));
  }

  /** Liga/desliga a vista isométrica da cena ativa. */
  toggleIsometric(): void {
    const scene = this.activeScene();
    if (!scene) return;
    this.updateScene(scene.id, { isometric: !scene.isometric });
  }

  // --- Pastas de cenas -----------------------------------------------------

  readonly sceneFolders = computed(() => this.state().sceneFolders ?? NO_FOLDERS);

  /** Cria uma pasta de cenas ("Nova pasta", "Nova pasta 2"…). */
  addSceneFolder(): SceneFolder {
    const folder: SceneFolder = { id: newId(), name: uniqueName('Nova pasta', this.sceneFolders().map((f) => f.name)) };
    this.dispatch('addSceneFolder', { folder });
    return folder;
  }

  renameSceneFolder(id: string, name: string): void {
    this.dispatch('renameSceneFolder', { folderId: id, name });
  }

  /** Exclui a pasta; as cenas dela continuam, fora de pastas. */
  removeSceneFolder(id: string): void {
    this.dispatch('removeSceneFolder', { folderId: id });
  }

  /** Move a cena para uma pasta (null = fora de pastas). */
  moveSceneToFolder(sceneId: string, folderId: string | null): void {
    this.dispatch('moveSceneToFolder', { sceneId, folderId });
  }

  // --- Camadas do mapa -----------------------------------------------------

  /** Mestre: passa a olhar outra camada (saem da seleção os tokens que não estão nela). */
  viewLevel(level: number): void {
    const target = this.clampLevel(level);
    this.gmLevel.set(target);
    this.selection.update((sel) =>
      keepOnly(sel, (id) => {
        const token = this.findPlacement(id);
        return !token || levelOf(token) === target;
      }),
    );
  }

  /** Cria uma camada vazia ("ar") no topo e passa a olhá-la. */
  addLevel(): void {
    const scene = this.activeScene();
    if (!scene || this.levelCount() >= MAX_MAP_LEVELS) return;
    const level: MapLevel = { id: newId(), name: `Andar ${this.levelCount() + 1}` };
    this.dispatch('addLevel', { sceneId: scene.id, level });
    this.viewLevel(this.levelCount() - 1);
  }

  renameLevel(index: number, name: string): void {
    const scene = this.activeScene();
    if (scene) this.dispatch('renameLevel', { sceneId: scene.id, index, name });
  }

  /** Envia (ou troca) a imagem de uma camada. O térreo usa o mapa da cena. */
  async setLevelImage(index: number, file: File): Promise<void> {
    const scene = this.activeScene();
    if (!scene) return;
    if (index === 0) return this.setSceneMap(scene.id, file);
    const old = scene.levels?.[index - 1]?.blobId;
    const blobId = await this.uploadFile(file);
    if (!blobId) return;
    this.dispatch('setLevelImage', { sceneId: scene.id, index, blobId });
    if (old) void this.files.remove(old);
  }

  /** Tira a imagem de uma camada de cima: ela vira "ar" (mostra a de baixo). */
  clearLevelImage(index: number): void {
    const scene = this.activeScene();
    const old = scene?.levels?.[index - 1]?.blobId;
    if (!scene || index < 1 || !old) return;
    this.dispatch('setLevelImage', { sceneId: scene.id, index });
    void this.files.remove(old);
  }

  /** Exclui uma camada de cima; os tokens dela descem uma camada e as paredes dela são apagadas. */
  removeLevel(index: number): void {
    const scene = this.activeScene();
    const level = scene?.levels?.[index - 1];
    if (!scene || index < 1 || !level) return;
    this.dispatch('removeLevel', { sceneId: scene.id, index });
    this.gmLevel.update((n) => (n >= index ? n - 1 : n));
    if (level.blobId) void this.files.remove(level.blobId);
  }

  /** Libera uma camada para os jogadores (é a que eles passam a ver). */
  showLevelToPlayers(index: number): void {
    const scene = this.activeScene();
    if (scene) this.dispatch('setPlayerLevel', { sceneId: scene.id, level: index });
  }

  /** Sobe/desce um token de camada; se for o selecionado, a vista do mestre o acompanha. */
  moveTokenLevel(placementId: string, delta: number): void {
    const placement = this.findPlacement(placementId);
    if (!placement) return;
    const target = this.clampLevel(levelOf(placement) + delta);
    if (target === levelOf(placement)) return;
    this.dispatch('updatePlacement', { placementId, patch: { level: target } });
    if (this.selectedTokenId() === placementId && this.role() === 'gm') this.gmLevel.set(target);
  }

  private clampLevel(level: number): number {
    return clampLevelIn(this.activeScene(), level);
  }

  // --- Arquivos da mesa ----------------------------------------------------

  /** Cria um arquivo vazio (ficha, NPC, automação). */
  addEntry(kind: TableEntryKind, extra: Partial<TableEntry> = {}): TableEntry {
    const count = this.entries().filter((e) => e.kind === kind).length + 1;
    const entry: TableEntry = {
      id: newId(),
      kind,
      name: `${TABLE_ENTRY_META[kind].label} ${count}`,
      createdAt: Date.now(),
      ...(kind === 'automation' && { icon: 'bolt', roll: { ...DEFAULT_ROLL } }),
      // O personagem pertence à conta de quem o criou
      ...(kind === 'character' && { ownerUserId: this.me()?.id }),
      ...extra,
    };
    this.placeEntry(entry);
    return entry;
  }

  /** Grava uma entrada nova: automação de NPC-referência vai para o NPC do mundo; o resto, para a mesa. */
  private placeEntry(entry: TableEntry): void {
    const npc = entry.kind === 'automation' ? this.abilityTarget(entry.ownerEntryId) : undefined;
    if (npc) this.worldbuild.update(npc.id, { abilities: withAutomation(npc.abilities, toStoredAutomation(entry)) });
    else this.dispatch('addEntry', { entry });
  }

  /** NPC do mundo que guarda as ações deste dono (só NPC-referência). */
  private abilityTarget(ownerEntryId: string | undefined): WorldItem | undefined {
    const owner = ownerEntryId ? this.state().entries.find((e) => e.id === ownerEntryId) : undefined;
    return owner ? this.worldNpcOf(owner) : undefined;
  }

  /**
   * Envia um arquivo de áudio e cria o som correspondente, na pasta indicada da aba Sons
   * (null = envio recusado; o aviso explica).
   */
  async uploadSound(file: File, folderId?: string | null): Promise<TableEntry | null> {
    const blobId = await this.uploadFile(file);
    if (!blobId) return null;
    // A pasta pode ter sido excluída enquanto o arquivo subia
    const folder = folderId && this.soundFolders().some((f) => f.id === folderId) ? folderId : null;
    return this.addEntry('sound', {
      name: file.name.replace(/\.[^.]+$/, ''),
      blobId,
      volume: DEFAULT_SOUND_VOLUME,
      loop: true,
      ...(folder && { folderId: folder }),
    });
  }

  // --- Pastas da aba Sons ----------------------------------------------------

  readonly soundFolders = computed(() => this.state().soundFolders ?? NO_SOUND_FOLDERS);

  /** Cria uma pasta de sons ("Nova pasta", "Nova pasta 2"…) na raiz ou dentro de outra. */
  addSoundFolder(parentId: string | null = null): SoundFolder {
    const name = uniqueName('Nova pasta', this.soundFolders().map((f) => f.name));
    const folder: SoundFolder = { id: newId(), name, ...(parentId && { parentId }) };
    this.dispatch('addSoundFolder', { folder });
    return folder;
  }

  renameSoundFolder(id: string, name: string): void {
    this.dispatch('renameSoundFolder', { folderId: id, name });
  }

  /** Põe a pasta dentro de outra (null = raiz); ciclos são ignorados pelo comando. */
  moveSoundFolder(id: string, parentId: string | null): void {
    this.dispatch('moveSoundFolder', { folderId: id, parentId });
  }

  /** Exclui a pasta; subpastas e sons dela sobem para a pasta de cima. */
  removeSoundFolder(id: string): void {
    this.dispatch('removeSoundFolder', { folderId: id });
  }

  /** Põe o som numa pasta (null = raiz). */
  moveSoundToFolder(entryId: string, folderId: string | null): void {
    this.dispatch('moveSoundToFolder', { entryId, folderId });
  }

  /** Define o volume mestre dos sons da mesa (0–1). */
  setSoundMaster(volume: number): void {
    this.dispatch('setSoundMaster', { volume });
  }

  /**
   * Mesa online (mestre): toca ou para um som para todos. `offset` (ms) = tocar a partir desse
   * ponto da faixa (avançar/voltar); o servidor carimba o horário de início com ele.
   */
  setSoundPlaying(entryId: string, playing: boolean, offset?: number): void {
    const at = Math.max(0, Math.round(offset ?? 0));
    this.dispatch('setSoundPlaying', { entryId, playing, startedAt: Date.now() - at, ...(offset !== undefined && { offset: at }) });
  }

  /** Mesa online (mestre): para todos os sons. */
  stopAllSounds(): void {
    this.dispatch('stopAllSounds', {});
  }

  /**
   * Altera um arquivo. Automação de NPC-referência é gravada no NPC do mundo; trocar o dono
   * de uma ação a muda de lugar (mesa ↔ NPC do mundo), mantendo o id.
   */
  updateEntry(id: string, patch: Partial<Omit<TableEntry, 'id' | 'kind'>>): void {
    const current = this.entryById().get(id);
    const ownerChanged = !!current && 'ownerEntryId' in patch && patch.ownerEntryId !== current.ownerEntryId;
    const homeId = this.automationHome().get(id);
    const movesToWorld = ownerChanged && current.kind === 'automation' && !!this.abilityTarget(patch.ownerEntryId);
    if (current && (ownerChanged ? homeId || movesToWorld : homeId)) {
      const updated = { ...current, ...patch };
      if (ownerChanged) {
        this.removeEntry(id);
        this.placeEntry(updated);
      } else if (homeId) {
        const npc = this.worldbuild.byId().get(homeId);
        if (npc) this.worldbuild.update(homeId, { abilities: withAutomation(npc.abilities, toStoredAutomation(updated)) });
      }
      return;
    }
    this.dispatch('updateEntry', { entryId: id, patch });
  }

  /** Exclui o arquivo, as ações dele, os tokens dele em todas as cenas e os arquivos (áudio/imagem). */
  removeEntry(id: string): void {
    // Automação de NPC-referência: sai do NPC do mundo (de todas as mesas do mundo)
    const homeId = this.automationHome().get(id);
    if (homeId) {
      const npc = this.worldbuild.byId().get(homeId);
      if (npc) this.worldbuild.update(homeId, { abilities: withoutAutomation(npc.abilities, id) });
      return;
    }
    const entry = this.entryById().get(id);
    // Os tokens dele saem de todas as cenas (com as cópias de inventário)
    for (const sc of this.scenes()) {
      for (const token of sc.tokens ?? []) if (token.entryId === id) this.deleteInventoryBlobs(token.sheet?.inventory);
    }
    this.dispatch('removeEntry', { entryId: id });
    if (entry?.blobId) void this.files.remove(entry.blobId);
    if (entry?.token?.blobId) void this.files.remove(entry.token.blobId);
    // Imagens personalizadas dos itens do inventário
    this.deleteInventoryBlobs(entry?.sheet?.inventory);
    // Guilda: a imagem dela, as do inventário e as dos cards de imagem da hierarquia
    if (entry?.kind === 'guild') this.removeGuildImages(guildBlobIds(this.guildOf(entry)));
  }

  /** Lê um arquivo do servidor (arquivos da mesa e do mundo dela). */
  getBlob(blobId: string): Promise<Blob | undefined> {
    return this.files.get(blobId);
  }

  /** Envio recusado (mesa online: cota do servidor, tipo não aceito, sem conexão): aviso na tela. */
  protected override uploadFailed(error: unknown): void {
    this.roomNotice.set({ text: `Arquivo não enviado: ${error instanceof Error ? error.message : 'erro desconhecido.'}` });
  }

  // --- NPCs do bestiário (referências) -------------------------------------

  /**
   * NPCs do bestiário do mundo da mesa, por id. Igualdade por referência dos itens: editar
   * documentos ou outros itens do Worldbuild não recalcula tokens e fichas da mesa — só
   * mudanças nos próprios NPCs.
   */
  private readonly worldNpcMap = computed(() => new Map(this.worldbuild.worldNpcs().map((i) => [i.id, i] as const)), {
    equal: (a, b) => a.size === b.size && [...a].every(([k, v]) => b.get(k) === v),
  });

  /** Ficha base no bestiário de um NPC-referência (undefined se não for referência ou se o original sumiu). */
  worldNpcOf(entry: TableEntry): WorldItem | undefined {
    return entry.worldNpcId ? this.worldNpcMap().get(entry.worldNpcId) : undefined;
  }

  /** Onde mora a ficha base dos NPCs-referência: o Worldbuild do mundo da mesa. */
  private worldServiceOf(_entry: TableEntry): WorldbuildService {
    return this.worldbuild;
  }

  /** NPCs do bestiário do mundo que podem entrar na mesa. */
  readonly bestiary = computed(() => [...this.worldNpcMap().values()]);

  /** Põe na mesa um NPC do bestiário (a entrada é só uma referência à ficha base). */
  addNpcReference(item: WorldItem): TableEntry {
    return this.addEntry('npc', { name: item.name, worldNpcId: item.id });
  }

  /** Cria um NPC novo no Worldbuild do mundo e já o põe na mesa. */
  createWorldNpc(): TableEntry {
    return this.addNpcReference(this.worldbuild.create('npc'));
  }

  // --- Fichas (SheetStore) -------------------------------------------------
  // O id da ficha é o id da entrada (personagem ou NPC). NPC-referência lê e grava
  // a ficha base no bestiário.

  /**
   * Ficha da entrada com os valores padrão dos campos ausentes (sempre 3 temas e 1+ página).
   * Guilda: a projeção para as peças comuns (`guildAsSheet`: níveis dobrados, pesquisas como estudos).
   */
  sheetOf(entry: TableEntry): CharacterSheet {
    if (entry.kind === 'guild') return guildAsSheet(this.guildOf(entry));
    const base = this.worldNpcOf(entry);
    return base ? npcSheetOf(base) : normalizeSheet(entry.sheet);
  }

  sheetData(id: string): SheetData | null {
    const placementId = tokenSheetPlacement(id);
    if (placementId) return this.tokenSheetData(id, placementId);
    const entry = this.entryById().get(id);
    if (entry?.kind === 'guild') {
      const guild = this.guildOf(entry);
      return { id, kind: 'guild', level: 'guild', name: entry.name, blobId: guild.blobId, sheet: guildAsSheet(guild), bars: guild.bars, tags: guild.tags, entry };
    }
    if (!entry || !hasSheet(entry.kind)) return null;
    const token = this.tokenOf(entry);
    const isBase = !!this.worldNpcOf(entry);
    return {
      id,
      kind: entry.kind === 'character' ? 'character' : 'npc',
      level: entry.kind === 'character' ? 'character' : isBase ? 'npc-base' : 'npc',
      name: entry.name,
      blobId: token.blobId,
      sheet: this.sheetOf(entry),
      bars: token.bars,
      tags: token.tags,
      entry,
    };
  }

  renameSheet(id: string, name: string): void {
    const trimmed = name.trim();
    if (trimmed) this.recordSheetChange(id, 'name', { name: trimmed });
    const placementId = tokenSheetPlacement(id);
    if (placementId) {
      // Nome próprio do token (vazio = volta ao nome do NPC)
      this.dispatch('updatePlacement', { placementId, patch: { name: trimmed || undefined } });
      return;
    }
    const entry = this.entryById().get(id);
    if (!trimmed || !entry) return;
    const base = this.worldNpcOf(entry);
    if (base) this.worldServiceOf(entry).rename(base.id, trimmed);
    this.updateEntry(id, { name: trimmed });
  }

  /** A imagem é sempre a da ficha do NPC (a mesma em todos os tokens dele). Guilda: a imagem dela. */
  setSheetImage(id: string, file: File): Promise<void> {
    if (this.entryById().get(id)?.kind === 'guild') return this.setGuildImage(id, file);
    const placementId = tokenSheetPlacement(id);
    const entryId = placementId ? this.findPlacement(placementId)?.entryId : id;
    return entryId ? this.setTokenImage(entryId, file) : Promise.resolve();
  }

  /** Altera campos da ficha (NPC-referência: a ficha base no bestiário; token: a cópia dele). */
  updateSheet(id: string, patch: Partial<CharacterSheet>): void {
    this.notifyTyping(id);
    const placementId = tokenSheetPlacement(id);
    if (placementId) {
      this.recordSheetChange(id, 'sheet', patch);
      // Token com cópia própria: só os campos alterados (patchSheet). Token antigo, que ainda usa a
      // ficha do NPC: a primeira alteração grava a cópia inteira (o comando não conhece o bestiário).
      if (this.findPlacement(placementId)?.sheet) this.patchSheetFields(id, patch);
      else {
        const current = this.sheetData(id)?.sheet;
        if (current) this.dispatch('updatePlacement', { placementId, patch: { sheet: { ...current, ...patch } } });
      }
      return;
    }
    const entry = this.entryById().get(id);
    if (!entry) return;
    if (entry.kind === 'guild') {
      this.updateGuild(id, guildFieldsOf(patch));
      return;
    }
    this.recordSheetChange(id, 'sheet', patch);
    const base = this.worldNpcOf(entry);
    if (base) this.worldServiceOf(entry).update(base.id, { sheet: { ...npcSheetOf(base), ...patch } });
    else this.patchSheetFields(id, patch);
    // Item desequipado ou fora do inventário sai das ações que usavam as etiquetas dele
    if (patch.inventory) this.pruneItemTags(id);
  }

  /**
   * Só os campos alterados (`patchSheet`), e as listas com id por item, comparadas com a ficha que a
   * tela mostra: quem aplica junta com a ficha atual, e duas pessoas não se apagam (`sheet-lists.ts`).
   */
  private patchSheetFields(id: string, patch: Partial<CharacterSheet>): void {
    const current = this.sheetData(id)?.sheet;
    const { fields, lists } = current ? splitListFields(current, patch, SHEET_LISTS) : { fields: patch, lists: undefined };
    this.dispatch('patchSheet', { sheetId: id, patch: sheetPatchOf(fields), ...(lists && { lists }) });
  }

  updateStatus(id: string, patch: { bars?: TokenBar[]; tags?: TokenTag[] }): void {
    this.notifyTyping(id);
    if (this.entryById().get(id)?.kind === 'guild') {
      this.updateGuild(id, { ...(patch.bars && { bars: withGuildBars(patch.bars) }), ...(patch.tags && { tags: patch.tags }) });
      return;
    }
    this.recordSheetChange(id, 'status', patch);
    const placementId = tokenSheetPlacement(id);
    if (!placementId) return void this.updateEntryToken(id, patch);
    // Token de NPC: barras e etiquetas são só dele
    this.dispatch('updatePlacement', { placementId, patch: { ...patch, ...(patch.bars && { bars: withStatusBars(patch.bars) }) } });
  }

  /** Ficha de um token de NPC: a cópia própria (ou, em tokens antigos, a do NPC até a primeira alteração). */
  private tokenSheetData(id: string, placementId: string): SheetData | null {
    const token = this.resolvedTokenById(placementId);
    if (!token || token.entry.kind !== 'npc') return null;
    return {
      id,
      kind: 'npc',
      level: 'npc-token',
      name: token.name,
      blobId: token.blobId,
      sheet: token.placement.sheet ? normalizeSheet(token.placement.sheet) : this.sheetOf(token.entry),
      bars: withStatusBars(token.bars),
      tags: token.tags,
      entry: token.entry,
    };
  }

  // --- Guildas -------------------------------------------------------------
  // Modelo próprio (`TableEntry.guild`, comandos `patchGuild`/`setGuildMembers`). Inventário,
  // anotações, equipados e rolagens a veem como ficha (`sheetOf`/`sheetData` acima).

  /** Guildas que a conta vê no painel: o mestre (e a mesa sem sala) todas; o jogador online, as de que é membro. */
  readonly guilds = computed(() => this.entries().filter((e) => e.kind === 'guild' && rules.canEdit(e, this.viewer())));

  /** Guilda da entrada com os valores padrão dos campos ausentes. */
  guildOf(entry: TableEntry): GuildSheet {
    return normalizeGuild(entry.guild);
  }

  /** A conta faz parte da guilda? (o mestre e a mesa sem sala: todas) */
  canEditGuild(id: string): boolean {
    const entry = this.entryById().get(id);
    return entry?.kind === 'guild' && rules.canEdit(entry, this.viewer());
  }

  /**
   * Altera campos da guilda (só os alterados vão no comando, e as listas com id por item; quem
   * aplica junta com a guilda atual).
   */
  updateGuild(id: string, patch: Partial<GuildSheet>): void {
    if (!Object.keys(patch).length) return;
    this.notifyTyping(id);
    this.recordSheetChange(id, 'guild', patch);
    const entry = this.entryById().get(id);
    const { fields, lists } = entry ? splitListFields(this.guildOf(entry), patch, GUILD_LISTS) : { fields: patch, lists: undefined };
    this.dispatch('patchGuild', { entryId: id, patch: guildPatchOf(fields), ...(lists && { lists }) });
  }

  /** Mestre: as contas que fazem parte da guilda (valor final). */
  setGuildMembers(id: string, userIds: string[]): void {
    this.recordSheetChange(id, 'members', { memberUserIds: userIds });
    this.dispatch('setGuildMembers', { entryId: id, userIds });
  }

  /** Guilda (campos e membros) no desfazer da ficha; o resto, como em toda ficha. */
  protected override sheetValuesOf(id: string, target: SheetTarget): object | null {
    if (target !== 'guild' && target !== 'members') return super.sheetValuesOf(id, target);
    const entry = untracked(() => this.entryById().get(id));
    if (entry?.kind !== 'guild') return null;
    return target === 'guild' ? this.guildOf(entry) : { memberUserIds: entry.memberUserIds ?? [] };
  }

  protected override writeSheetValues(id: string, target: SheetTarget, values: Record<string, unknown>): void {
    if (target === 'guild') this.updateGuild(id, values);
    else if (target === 'members') this.setGuildMembers(id, (values['memberUserIds'] as string[] | undefined) ?? []);
    else super.writeSheetValues(id, target, values);
  }

  /** Troca a imagem da guilda (apaga a anterior). */
  async setGuildImage(id: string, file: File): Promise<void> {
    const entry = this.entryById().get(id);
    if (entry?.kind !== 'guild') return;
    const old = this.guildOf(entry).blobId;
    const blobId = await this.uploadFile(file);
    if (!blobId) return;
    // Imagem nova (a antiga é apagada): o Ctrl+Z da ficha não a volta
    this.withoutSheetHistory(() => this.updateGuild(id, { blobId }));
    if (old) void this.files.remove(old);
  }

  /** Envia uma imagem e devolve o card dela para a hierarquia (null = envio recusado; o aviso explica). */
  async guildImageMember(file: File): Promise<GuildMember | null> {
    const blobId = await this.uploadFile(file);
    return blobId ? { id: newId(), blobId } : null;
  }

  /** Apaga as imagens de cards de imagem que saíram da hierarquia. */
  removeGuildImages(blobIds: readonly string[]): void {
    for (const blobId of blobIds) void this.files.remove(blobId);
  }

  // --- Tags dos temas nas ações --------------------------------------------

  /** Tags e defeitos dos temas da ficha (vazio para ação geral ou ficha sem tags). */
  themeTagsOf(sheetId: string | undefined): SheetTagOption[] {
    const data = sheetId ? this.sheetData(sheetId) : null;
    if (!data) return [];
    return data.sheet.themes.flatMap((theme, i) => {
      const themeName = theme.name.trim() || `Tema ${i + 1}`;
      return [
        ...theme.tags.map((t) => ({
          id: t.id,
          text: t.text.trim() || 'Tag sem nome',
          level: t.level,
          theme: themeName,
          flaw: false,
          ...(t.magic && { magic: true }),
        })),
        ...theme.flaws.map((t) => ({ id: t.id, text: t.text.trim() || 'Defeito sem nome', level: t.level, theme: themeName, flaw: true })),
      ];
    });
  }

  /**
   * Etiquetas dos itens equipados na ficha (com a personalização do inventário). O id é
   * por linha do inventário (`itemTagId`): desequipar ou tirar o item a tira das rolagens.
   */
  itemTagsOf(sheetId: string | undefined): SheetTagOption[] {
    const data = sheetId ? this.sheetData(sheetId) : null;
    if (!data) return [];
    const sources = { own: this.worldbuild.byId(), table: this.tableItemById() };
    // Os valores vêm da mesma regra do servidor (`equippedTagLevels`); aqui entra o que a tela mostra
    return data.sheet.inventory
      .filter((i) => i.equipped)
      .flatMap((i) => {
        const row = inventoryRow(i, sources);
        return row.tags.map((t) => ({
          id: itemTagId(i.id, t.id),
          text: t.text.trim() || 'Etiqueta sem nome',
          level: itemTagLevel(t),
          theme: row.name,
          flaw: false,
          item: true,
        }));
      });
  }

  /**
   * Estudos e Treinos do personagem (na guilda, Pesquisas e Construções) com etiqueta preenchida
   * (ligados à rolagem sem modificador).
   */
  studyTagsOf(sheetId: string | undefined): SheetTagOption[] {
    const data = sheetId ? this.sheetData(sheetId) : null;
    if (data?.kind !== 'character' && data?.kind !== 'guild') return [];
    const theme = data.kind === 'guild' ? 'Pesquisas e Construções' : 'Estudos e Treinos';
    return data.sheet.studies
      // Ligado a um Aspecto/Defeito: treina sozinho quando a tag é usada (não se marca)
      .filter((s) => s.text.trim() && !(data.kind === 'character' && linkedTagOf(s, data.sheet.themes)))
      .map((s) => ({ id: s.id, text: s.text.trim(), level: 0, theme, flaw: false, study: true }));
  }

  /** Aspectos e Defeitos treinados por um estudo do personagem (usar a tag já treina). */
  trainedTagIdsOf(sheetId: string | null | undefined): Set<string> {
    const data = sheetId ? this.sheetData(sheetId) : null;
    return data?.kind === 'character' ? trainedTagIds(data.sheet) : new Set();
  }

  /** Tudo o que pode ser ligado a uma rolagem: tags dos temas, etiquetas dos itens equipados e estudos. */
  rollTagsOf(sheetId: string | undefined): SheetTagOption[] {
    return [...this.themeTagsOf(sheetId), ...this.itemTagsOf(sheetId), ...this.studyTagsOf(sheetId)];
  }

  /**
   * Aplica uma rolagem aos estudos treinados nela: `trainedIds` traz os estudos marcados e as tags
   * usadas (estudo ligado a uma delas treina sozinho). 12+ soma 1 SA, sucesso crítico soma 2, falha
   * crítica tira 1 (`studyGain`). Personagem: ao completar, o Aspecto/Defeito muda de nível ou o
   * Aspecto novo nasce (`trainSheetStudies`); guilda: só o aviso, como antes (`trainStudy`).
   * Devolve as linhas do aviso (também no chat) para quem rolou mostrar a notificação.
   */
  private trainStudies(sheetId: string | null | undefined, trainedIds: readonly string[], roll: RollResult): string[] {
    const data = sheetId ? this.sheetData(sheetId) : null;
    const gain = studyGain(roll.total, roll.outcome);
    if (!sheetId || !data || !gain) return [];
    const ids = new Set(trainedIds);

    if (data.kind === 'character') {
      const { sheet, events } = trainSheetStudies(data.sheet, ids, gain, () => newId());
      if (sheet === data.sheet) return [];
      // Resultado de rolagem: fora do Ctrl+Z da ficha
      this.withoutSheetHistory(() => this.updateSheet(sheetId, { themes: sheet.themes, studies: sheet.studies }));
      const text = studyEventsText(events);
      if (text) this.pushChat({ author: data.name, text });
      return text ? text.split('\n') : [];
    }

    // Guilda (pesquisas): sem vínculo; ao alcançar o SN, só o aviso
    if (!data.sheet.studies.some((s) => ids.has(s.id) && s.text.trim())) return [];
    const levelUps: string[] = [];
    const studies = data.sheet.studies.map((s) => {
      if (!ids.has(s.id) || !s.text.trim()) return s;
      const trained = trainStudy(s, gain);
      if (trained.leveledUp) levelUps.push(s.text.trim());
      return trained.study;
    });
    this.withoutSheetHistory(() => this.updateSheet(sheetId, { studies }));
    if (!levelUps.length) return [];
    const text = levelUpText(levelUps);
    this.pushChat({ author: data.name, text });
    return text.split('\n');
  }

  /** Nível atual de cada tag do personagem (somado ao modificador das ações que a usam). */
  tagLevelsOf(entryId: string | undefined): TagLevels {
    return new Map(this.rollTagsOf(entryId).map((t) => [t.id, t.level]));
  }

  /**
   * Tira das ações da ficha as etiquetas de itens que não estão mais equipados (desequipou,
   * tirou do inventário, deu o item…). Só fichas de entrada: tokens de NPC compartilham as
   * ações do NPC, então a cópia de um token não mexe nelas.
   */
  private pruneItemTags(entryId: string): void {
    const valid = new Set(this.itemTagsOf(entryId).map((t) => t.id));
    for (const action of this.automationsOf(entryId)) {
      const attributes = action.roll?.attributes;
      const kept = attributes ? keepValidItemTags(attributes, valid) : null;
      if (action.roll && kept) this.updateEntry(action.id, { roll: { ...action.roll, attributes: kept.length ? kept : undefined } });
    }
  }

  /**
   * Fórmula da ação com o modificador efetivo (fixo + tags da ficha), ex.: "2d12+5".
   * `sheetId`: ficha cujas tags valem (padrão: a do dono da ação).
   */
  formulaOf(action: TableEntry, sheetId = action.ownerEntryId): string {
    const roll = action.roll ?? DEFAULT_ROLL;
    return formatRoll(roll, this.tagLevelsOf(sheetId ?? undefined));
  }

  // --- Aspectos mágicos: Custo de Espírito ---------------------------------

  /** Ids das tags mágicas da ficha. */
  magicTagIds(sheetId: string | null | undefined): ReadonlySet<string> {
    return new Set(this.themeTagsOf(sheetId ?? undefined).filter((t) => t.magic).map((t) => t.id));
  }

  /** Espírito gasto ao usar a ação: o Custo salvo nela, se ela usa algum Aspecto mágico (senão 0). */
  manaCostOf(action: TableEntry, sheetId = action.ownerEntryId): number {
    const roll = action.roll ?? DEFAULT_ROLL;
    return manaCost(roll, this.tagLevelsOf(sheetId ?? undefined), this.magicTagIds(sheetId));
  }

  /** Mana disponível (valor atual do Espírito) da ficha; null = sem ficha. */
  manaOf(sheetId: string | null | undefined): number | null {
    const data = sheetId ? this.sheetData(sheetId) : null;
    return data ? (data.bars.find((b) => b.id === MANA_BAR)?.value ?? 0) : null;
  }

  /** Motivo para não rolar: a ficha não tem Espírito suficiente para o Custo escolhido (null = pode). */
  manaShortfall(sheetId: string | null | undefined, cost: number): string | null {
    if (cost <= 0) return null;
    const mana = this.manaOf(sheetId);
    if (mana === null || mana >= cost) return null;
    const name = this.sheetData(sheetId!)?.name ?? 'O personagem';
    return `${name} não tem Espírito suficiente: precisa de ${cost}, tem ${mana}.`;
  }

  /** Gasta Mana do Espírito da ficha (nunca abaixo de 0). */
  private spendMana(sheetId: string | null | undefined, cost: number): void {
    const data = cost > 0 && sheetId ? this.sheetData(sheetId) : null;
    if (!data || !sheetId) return;
    const bars = data.bars.map((b) => (b.id === MANA_BAR ? { ...b, value: Math.max(0, b.value - cost) } : b));
    // Custo de uma rolagem: fora do Ctrl+Z da ficha
    this.withoutSheetHistory(() => this.updateStatus(sheetId, { bars }));
  }

  // --- Lojas (inventário de NPC com preços em Eiros) -----------------------

  /**
   * Personagem que compra nas lojas: o personagem da conta selecionado no mapa
   * ou, senão, o primeiro personagem da conta.
   */
  readonly buyer = computed<TableEntry | null>(() => {
    const actor = this.actor();
    if (actor?.kind === 'character' && this.ownsCharacter(actor)) return actor;
    return this.myCharacters()[0] ?? null;
  });

  /**
   * NPC derrotado: alguma barra de status zerada na ficha ou em qualquer token dele no mapa.
   * Os jogadores com acesso ao inventário podem lootear (pegar sem pagar).
   */
  isDefeated(sheetId: string): boolean {
    const data = this.sheetData(sheetId);
    if (data?.kind !== 'npc') return false;
    if (isDown(data.bars)) return true;
    const byId = this.entryById();
    return this.scenes().some((sc) =>
      (sc.tokens ?? []).some((p) => p.entryId === sheetId && isDown(this.resolveToken(p, byId)?.bars ?? [])),
    );
  }

  /** Pega uma unidade do inventário de um NPC derrotado, sem pagar. */
  lootItem(npcId: string, inventoryId: string, toId: string): Promise<boolean> {
    return this.isDefeated(npcId) ? this.transferItem(npcId, inventoryId, toId) : Promise.resolve(false);
  }

  /** Compra uma unidade da loja de um NPC com os Eiros do comprador (false = não está à venda ou faltam Eiros). */
  buyItem(shopId: string, inventoryId: string, buyerId: string): Promise<boolean> {
    const price = this.inventoryOf(shopId).find((i) => i.id === inventoryId)?.price;
    return price === undefined ? Promise.resolve(false) : this.transferItem(shopId, inventoryId, buyerId, price);
  }

  /**
   * Passa uma unidade de um item de um inventário para outro (compra, loot ou "Dar para"),
   * com a personalização (nome, etiquetas, imagem) e sem o preço. `cost` sai dos Eiros de quem recebe.
   * - Origem NPC (loja): a quantidade baixa 1 e a linha fica, mesmo em 0.
   * - Origem personagem: a linha some ao zerar (a imagem personalizada vai junto);
   *   enquanto sobrar unidade, a imagem é duplicada para cada inventário cuidar da sua.
   */
  async transferItem(fromId: string, inventoryId: string, toId: string, cost = 0): Promise<boolean> {
    const to = this.sheetData(toId);
    if (!to || fromId === toId || !inventoryHolder(this.state(), toId)) return false;
    if (cost > 0 && to.sheet.eiros < cost) return false;
    const blobId = await this.imageForUnit(fromId, inventoryId);
    if (blobId === null) return false;
    this.dispatch('transferItem', { fromId, inventoryId, toId, newEntryId: newId(), ...(cost > 0 && { cost }), ...(blobId && { blobId }) });
    // Item que saiu da ficha deixa de valer nas ações dela
    if (!tokenSheetPlacement(fromId) && this.sheetAccess(fromId).edit) this.pruneItemTags(fromId);
    return true;
  }

  /**
   * Imagem da unidade que vai sair do inventário: enquanto a linha ficar na origem, uma cópia
   * (cada lugar cuida da sua). undefined = sem imagem a copiar; null = não há o que tirar.
   */
  private async imageForUnit(sheetId: string, inventoryId: string): Promise<string | undefined | null> {
    const holder = inventoryHolder(this.state(), sheetId);
    const item = holder?.sheet.inventory.find((i) => i.id === inventoryId);
    if (!holder || !item || quantityOf(item) < 1) return null;
    if (!unitNeedsImageCopy(holder, item)) return undefined;
    return this.files.copy(item.blobId!).catch(() => undefined);
  }

  // --- Itens no mapa (largar e pegar) --------------------------------------

  /** Mestre: larga itens do mundo/da mesa, move, muda a quantidade e tira itens do mapa. */
  readonly canManageDrops = computed(() => rules.canManageDrops(this.viewer()));

  /** Item no chão (em qualquer cena), com a cena dele. */
  dropById(dropId: string): { scene: Scene; drop: DroppedItem } | undefined {
    return findDrop(this.scenes(), dropId);
  }

  /** A conta vê este item? (jogador com névoa: só os que algum token enxerga agora) */
  canSeeDrop(dropId: string): boolean {
    return this.role() === 'gm' || Object.values(this.layerDrops()).some((drops) => drops.some((d) => d.id === dropId));
  }

  /**
   * Larga um item no mapa, na cena ativa e na camada em foco (centro em `p`):
   * - do mundo (aba Lore) ou da mesa: só o mestre — um item novo, sem personalização; um documento
   *   da Lore vira um documento no chão (`kind: 'document'`), que quem o vê lê e um personagem pega;
   * - do inventário: quem edita a ficha — uma unidade sai dela (com nome, etiquetas e imagem próprios).
   */
  async dropItem(data: ItemDragData, p: Point): Promise<DroppedItem | null> {
    const sceneId = this.activeSceneId();
    if (!sceneId) return null;
    const level = this.currentLevel();
    const layer = this.workLayer();
    const dropId = newId();
    if (data.source === 'inventory') {
      if (!this.sheetAccess(data.sheetId).edit) return null;
      const blobId = await this.imageForUnit(data.sheetId, data.inventoryId);
      if (blobId === null) return null;
      // A cena pode ter mudado durante o await: o item vai para a cena de onde foi largado
      this.dispatch('dropFromInventory', {
        sceneId,
        sheetId: data.sheetId,
        inventoryId: data.inventoryId,
        dropId,
        itemEntryId: newId(),
        x: p.x,
        y: p.y,
        ...(level > 0 && { level }),
        ...(layer !== 'tokens' && { layer }),
        ...(blobId && { blobId }),
      });
      if (!tokenSheetPlacement(data.sheetId)) this.pruneItemTags(data.sheetId);
      return this.dropById(dropId)?.drop ?? null;
    }
    const worldType = data.source === 'world' ? this.worldbuild.byId().get(data.itemId)?.type : undefined;
    const isDocument = worldType === 'document';
    const exists = data.source === 'table' ? this.tableItemById().has(data.itemId) : worldType === 'item' || isDocument;
    if (!this.canManageDrops() || !exists) return null;
    const drop = withLayer<DroppedItem>(
      {
        id: dropId,
        ...(isDocument && { kind: 'document' as const }),
        x: p.x,
        y: p.y,
        ...(level > 0 && { level }),
        item: { id: newId(), itemId: data.itemId, ...(data.source === 'table' && { table: true }) },
      },
      layer,
    );
    this.dispatch('addDrop', { sceneId, drop });
    return drop;
  }

  /**
   * Pega o item do chão com a ficha `sheetId` (personagem ou token de NPC): a pilha inteira vai
   * para o inventário (empilha num item idêntico) e o item sai do mapa. A imagem personalizada
   * vai junto. Precisa editar a ficha e ver o item. Retorna o nome do item (null = não pegou).
   */
  pickUpDrop(dropId: string, sheetId: string): string | null {
    const drop = this.dropById(dropId)?.drop;
    if (!drop || !this.canSeeDrop(dropId) || !this.sheetAccess(sheetId).edit || !this.sheetData(sheetId)) return null;
    const name = inventoryRow(drop.item, { own: this.worldbuild.byId(), table: this.tableItemById() }).name;
    if (!inventoryHolder(this.state(), sheetId)) return null;
    this.dispatch('pickUpDrop', { dropId, sheetId, newEntryId: newId() });
    return name;
  }

  /**
   * Pega o documento do chão com o personagem `sheetId`: uma página nova nas Anotações dele, com
   * o nome e o texto do documento, e o documento sai do mapa (o original continua na Lore). As
   * imagens do texto são copiadas para a mesa: a página não depende do original, que pode mudar ou
   * sumir. Precisa editar a ficha e ver o documento. Retorna o nome (null = não pegou).
   */
  async pickUpDocument(dropId: string, sheetId: string): Promise<string | null> {
    const drop = this.dropById(dropId)?.drop;
    if (!drop || !isDocumentDrop(drop) || !this.canSeeDrop(dropId) || !this.sheetAccess(sheetId).edit) return null;
    const doc = this.worldbuild.byId().get(drop.item.itemId);
    if (doc?.type !== 'document' || !canHoldDocument(this.state(), sheetId)) return null;
    const content = await this.copyRichTextImages(doc.content ?? '');
    // Alguém pode ter pegado o documento enquanto as imagens eram copiadas
    if (!this.dropById(dropId)) return null;
    const page: NotePage = { id: newId(), title: doc.name.slice(0, NOTE_TITLE_MAX), content };
    this.dispatch('pickUpDocument', { dropId, sheetId, page });
    return doc.name;
  }

  /** O HTML com cada imagem trocada por uma cópia guardada na mesa (a que não copiar fica como está). */
  private async copyRichTextImages(html: string): Promise<string> {
    const copies = new Map<string, string>();
    for (const blobId of richTextBlobIds(html)) {
      const copy = await this.files.copy(blobId).catch(() => undefined);
      if (copy) copies.set(blobId, copy);
    }
    return replaceRichTextBlobIds(html, copies);
  }

  /** Mestre: move o item no mapa. */
  moveDrop(dropId: string, p: Point): void {
    if (this.canManageDrops()) this.dispatch('moveDrop', { dropId, x: p.x, y: p.y });
  }

  /** Mestre: quantidade da pilha no chão. */
  setDropQuantity(dropId: string, quantity: number): void {
    if (this.canManageDrops()) this.dispatch('setDropQuantity', { dropId, quantity });
  }

  /** Mestre: tamanho (quadrados) e cor da borda do item no mapa. */
  updateDrop(dropId: string, patch: Partial<Pick<DroppedItem, 'size' | 'color'>>): void {
    if (this.canManageDrops()) this.dispatch('updateDrop', { dropId, patch });
  }

  /** Mestre: tira o item do mapa (sem ir para inventário nenhum; a imagem personalizada é apagada). */
  removeDrop(dropId: string): void {
    const drop = this.dropById(dropId)?.drop;
    if (!drop || !this.canManageDrops()) return;
    if (this.selectedDropId() === dropId) this.selectedDropId.set(null);
    this.dispatch('removeDrop', { dropId });
    this.deleteInventoryBlobs([drop.item]);
  }

  /**
   * Quem pode pegar um item: personagens (mestre: todos; jogador: os dele) e tokens de NPC que a
   * conta controla, na cena ativa (documento: só personagens, que têm Anotações). Ordem: quem age
   * primeiro, depois os mais próximos do item.
   */
  pickupCandidates(drop: DroppedItem): PickupCandidate[] {
    const all = this.itemPickupCandidates(drop);
    return isDocumentDrop(drop) ? all.filter((c) => !c.sheetId.startsWith(NPC_TOKEN_SHEET)) : all;
  }

  private itemPickupCandidates(drop: DroppedItem): PickupCandidate[] {
    const grid = this.activeScene()?.gridSize ?? 70;
    const level = levelOf(drop);
    const near = (t: ResolvedToken) =>
      levelOf(t.placement) === level ? Math.hypot(t.placement.x - drop.x, t.placement.y - drop.y) / grid : undefined;
    const tokens = this.resolvedTokens();
    const characters = (this.role() === 'gm' ? this.entries().filter((e) => e.kind === 'character') : this.myCharacters()).map((e) => {
      const distances = tokens.filter((t) => t.entry.id === e.id).flatMap((t) => near(t) ?? []);
      return { sheetId: e.id, name: e.name, blobId: this.tokenOf(e).blobId, distance: distances.length ? Math.min(...distances) : undefined };
    });
    const npcTokens = tokens
      .filter((t) => t.entry.kind === 'npc' && this.canEdit(t.entry))
      .map((t) => ({ sheetId: NPC_TOKEN_SHEET + t.placement.id, name: t.name, blobId: t.blobId, distance: near(t) }));
    const actor = this.actorSheetId();
    const far = Number.POSITIVE_INFINITY;
    return [...characters, ...npcTokens].sort(
      (a, b) => Number(b.sheetId === actor) - Number(a.sheetId === actor) || (a.distance ?? far) - (b.distance ?? far),
    );
  }

  // --- Lore da mesa (pastas do mundo reveladas) ----------------------------
  // A aba Lore espelha a árvore do mundo: criar, renomear, mover e excluir vão
  // direto para o WorldbuildService. A mesa guarda só o que foi revelado.

  /** Pastas do mundo reveladas aos jogadores nesta mesa. */
  readonly revealedLore = computed(() => new Set(this.lore().revealed));

  /** Mestre: revela ou esconde dos jogadores uma pasta do mundo (e tudo dentro dela). */
  toggleLoreReveal(folderId: string): void {
    this.dispatch('setLoreReveal', { folderId, revealed: !this.revealedLore().has(folderId) });
  }

  /** O jogador pode ver este item da lore? (regra em `rules.canSeeLoreItem`; o mestre vê tudo) */
  canSeeLoreItem(itemId: string): boolean {
    const byId = this.worldbuild.byId();
    return rules.canSeeLoreItem(
      this.revealedLore(),
      (id) => byId.get(id)?.parentId,
      itemId,
      this.tableItemById().has(itemId),
      this.viewer(),
    );
  }

  // --- Itens da mesa (criados por jogadores, fora do Worldbuild) -----------

  readonly tableItems = computed(() => this.state().items ?? NO_TABLE_ITEMS);
  readonly tableItemById = computed(() => new Map(this.tableItems().map((i) => [i.id, i])));

  /** Cria um item só nesta mesa (o jogador não grava no Worldbuild de ninguém). Aparece na aba Lore. */
  createTableItem(name = ''): TableItem {
    const item: TableItem = {
      id: newId(),
      name: name.trim() || 'Novo item',
      tags: [],
      ownerUserId: this.me()?.id,
      createdAt: Date.now(),
    };
    this.dispatch('addTableItem', { item });
    return item;
  }

  /** Quem criou o item da mesa (e o mestre) edita o original; os demais só a cópia do inventário. */
  canEditTableItem(itemId: string): boolean {
    return rules.canEditTableItem(this.tableItemById().get(itemId), this.viewer());
  }

  updateTableItem(itemId: string, patch: Partial<Pick<TableItem, 'name' | 'tags' | 'description'>>): void {
    this.dispatch('updateTableItem', { itemId, patch });
  }

  /** Troca a imagem do item da mesa (apaga a anterior). */
  async setTableItemImage(itemId: string, file: File): Promise<void> {
    const old = this.tableItemById().get(itemId)?.blobId;
    const blobId = await this.uploadFile(file);
    if (!blobId) return;
    this.dispatch('updateTableItem', { itemId, patch: { blobId } });
    if (old) void this.files.remove(old);
  }

  // --- Tokens: regra de vínculo --------------------------------------------

  /** Configuração do token na ficha (NPC-referência: a do bestiário; senão, o padrão do tipo). */
  tokenOf(entry: TableEntry): TokenSettings {
    const base = this.worldNpcOf(entry);
    if (base) return npcTokenOf(base);
    return entry.token ?? defaultToken(entry.kind);
  }

  /**
   * Imagem que representa a ficha nas listas (painel, "Dar para…"): a da guilda ou a do token.
   * NPC do bestiário guarda a imagem no NPC do mundo, não na entrada: por isso passa por `tokenOf`.
   */
  avatarBlobId(entry: TableEntry): string | undefined {
    return entry.kind === 'guild' ? entry.guild?.blobId : this.tokenOf(entry).blobId;
  }

  /** Configurações efetivas de um token colocado (regra de vínculo em `state/tokens.ts`). */
  resolveToken(placement: TokenPlacement, byId = this.entryById()): ResolvedToken | null {
    const entry = byId.get(placement.entryId);
    return entry ? resolveToken(placement, entry, this.tokenOf(entry)) : null;
  }

  /** Token colocado (em qualquer cena) com as configurações efetivas. */
  resolvedTokenById(placementId: string): ResolvedToken | null {
    const placement = this.findPlacement(placementId);
    return placement ? this.resolveToken(placement) : null;
  }

  /**
   * Altera um token colocado respeitando a regra de vínculo:
   * personagem grava na ficha (vale para todos os tokens dele);
   * NPC grava só neste token (inclusive a visão). A velocidade é sempre da ficha.
   */
  updateToken(placementId: string, patch: TokenPatch): void {
    const placement = this.findPlacement(placementId);
    const entry = placement && this.entryById().get(placement.entryId);
    if (!placement || !entry) return;

    const split = splitTokenPatch(entry.kind, patch);
    if (split.settings) this.updateEntryToken(entry.id, split.settings);
    if (split.placement) this.dispatch('updatePlacement', { placementId, patch: split.placement });
  }

  /** NPC: grava tamanho, visão, barras e etiquetas deste token como padrão da ficha (próximos tokens copiam). */
  saveTokenAsDefault(placementId: string): void {
    const token = this.resolvedTokenById(placementId);
    if (!token) return;
    this.updateEntryToken(token.entry.id, {
      size: token.size,
      vision: { ...token.vision },
      bars: token.bars.map((b) => ({ ...b })),
      tags: token.tags.map((t) => ({ ...t })),
    });
  }

  /**
   * Altera a configuração de token da ficha (personagem/NPC mantém sempre as barras de status).
   * NPC-referência: grava no token padrão do NPC no bestiário.
   */
  updateEntryToken(entryId: string, patch: Partial<TokenSettings>): void {
    const entry = this.entryById().get(entryId);
    if (!entry) return;
    const token = { ...this.tokenOf(entry), ...patch };
    if (hasSheet(entry.kind)) token.bars = withStatusBars(token.bars);
    const base = this.worldNpcOf(entry);
    if (base) this.worldServiceOf(entry).update(base.id, { token });
    else this.updateEntry(entryId, { token });
  }

  /** Troca a imagem do token da ficha e apaga a anterior. */
  async setTokenImage(entryId: string, file: File): Promise<void> {
    const entry = this.entryById().get(entryId);
    if (!entry) return;
    // NPC do bestiário: a imagem é do mundo (continua lá se esta mesa for excluída). Só o mestre grava no mundo.
    const worldImage = !!this.worldNpcOf(entry) && this.role() === 'gm';
    const blobId = worldImage ? await this.worldbuild.storeBlob(file).catch(() => null) : await this.uploadFile(file);
    if (!blobId) return;
    const old = this.tokenOf(entry).blobId;
    this.updateEntryToken(entryId, { blobId });
    if (!old) return;
    if (worldImage) this.worldbuild.deleteBlob(old);
    else void this.files.remove(old);
  }

  // --- Tokens no mapa ------------------------------------------------------

  /** Coloca o token de um personagem/NPC na cena ativa (centro em `p`). */
  placeToken(entryId: string, p: Point): TokenPlacement | null {
    const entry = this.entryById().get(entryId);
    const scene = this.activeScene();
    if (!entry || !scene || (entry.kind !== 'character' && entry.kind !== 'npc')) return null;

    const sheet = this.tokenOf(entry);
    const placement: TokenPlacement = {
      id: newId(),
      entryId,
      x: p.x,
      y: p.y,
      // Entra no andar em foco e na camada de trabalho
      ...(this.currentLevel() > 0 && { level: this.currentLevel() }),
      ...(this.workLayer() !== 'tokens' && { layer: this.workLayer() as StoredLayer }),
      // NPC: cada token colocado é independente (cópia do token padrão e da ficha)
      ...(entry.kind === 'npc' && {
        size: sheet.size,
        vision: { ...sheet.vision },
        bars: sheet.bars.map((b) => ({ ...b })),
        tags: sheet.tags.map((t) => ({ ...t })),
        sheet: structuredClone(this.sheetOf(entry)),
      }),
    };
    this.dispatch('placeToken', { sceneId: scene.id, placement });
    this.selectToken(placement.id);
    // As imagens personalizadas do inventário copiado ganham cópias próprias
    if (placement.sheet?.inventory.some((i) => i.blobId)) void this.cloneTokenInventoryBlobs(placement.id);
    return placement;
  }

  /** Duplica as imagens do inventário de um token recém-colocado (para não apagar as do original). */
  private async cloneTokenInventoryBlobs(placementId: string): Promise<void> {
    const inventory = this.findPlacement(placementId)?.sheet?.inventory;
    if (!inventory) return;
    const cloned = await this.cloneInventoryBlobs(inventory);
    const sheet = this.findPlacement(placementId)?.sheet;
    // Se o token sumiu no meio, apaga as cópias; senão, troca só as imagens (ids iguais)
    if (!sheet) return void this.deleteInventoryBlobs(cloned.filter((c, i) => c.blobId !== inventory[i].blobId));
    const byId = new Map(cloned.map((c) => [c.id, c.blobId]));
    this.dispatch('updatePlacement', {
      placementId,
      patch: { sheet: { ...sheet, inventory: sheet.inventory.map((i) => (byId.has(i.id) ? { ...i, blobId: byId.get(i.id) } : i)) } },
    });
  }

  // --- Ordem, trava e transformação (menu de botão direito) ---------------------

  /** Leva o token para cima de todos (fim da lista da cena). */
  bringTokenToFront(placementId: string): void {
    const count = this.sceneTokensOf(placementId);
    if (count) this.dispatch('setTokenOrder', { placementId, index: count - 1 });
  }

  /** Leva o token para baixo de todos (início da lista da cena). */
  sendTokenToBack(placementId: string): void {
    if (this.sceneTokensOf(placementId)) this.dispatch('setTokenOrder', { placementId, index: 0 });
  }

  /** Quantos tokens tem a cena do token (0 = token não encontrado). */
  private sceneTokensOf(placementId: string): number {
    return this.scenes().find((s) => s.tokens?.some((t) => t.id === placementId))?.tokens?.length ?? 0;
  }

  bringDropToFront(dropId: string): void {
    const count = findDrop(this.scenes(), dropId)?.scene.drops?.length ?? 0;
    if (count) this.dispatch('setDropOrder', { dropId, index: count - 1 });
  }

  sendDropToBack(dropId: string): void {
    if (findDrop(this.scenes(), dropId)) this.dispatch('setDropOrder', { dropId, index: 0 });
  }

  /** Trava (não muda de posição) ou destrava o token. */
  setTokenLocked(placementId: string, locked: boolean): void {
    this.dispatch('setTokenLock', { placementId, locked });
  }

  /** Espelha a imagem do token na horizontal (`x`) ou na vertical (`y`). */
  flipToken(placementId: string, axis: 'x' | 'y'): void {
    const placement = this.findPlacement(placementId);
    if (!placement) return;
    const t = transformOf(placement);
    this.dispatch('setTokenTransform', { placementId, ...t, ...(axis === 'x' ? { flipX: !t.flipX } : { flipY: !t.flipY }) });
  }

  /** Gira a imagem do token até `degrees` (qualquer número: o comando normaliza para 0–359). */
  rotateTokenTo(placementId: string, degrees: number): void {
    const placement = this.findPlacement(placementId);
    if (placement) this.dispatch('setTokenTransform', { placementId, ...transformOf(placement), rotation: Math.round(degrees) });
  }

  /** Tira espelhos e giro da imagem do token. */
  resetTokenTransform(placementId: string): void {
    this.dispatch('setTokenTransform', { placementId, flipX: false, flipY: false, rotation: 0 });
  }

  /** Mestre: atribui o personagem (dono) ou o NPC (quem controla, todos os tokens dele) a um jogador; null = ninguém. */
  assignEntry(entryId: string, userId: string | null): void {
    this.dispatch('assignEntry', { entryId, userId });
  }

  moveToken(placementId: string, p: Point): void {
    if (this.canMoveTokenTo(placementId, p)) this.dispatch('moveToken', { placementId, x: p.x, y: p.y });
  }

  /**
   * Move vários tokens de uma vez (grupo selecionado), num comando só. No papel de jogador,
   * os que atravessariam uma parede ou porta fechada ficam onde estão.
   */
  moveTokens(moves: { placementId: string; x: number; y: number }[]): void {
    const allowed = moves.filter((m) => this.canMoveTokenTo(m.placementId, m));
    if (allowed.length) this.dispatch('moveTokens', { moves: allowed });
  }

  /**
   * O token pode ir da posição atual até `to`? Jogador: não atravessa paredes nem portas
   * fechadas da camada dele (regra em `rules.wallsBlockMovement` + `movePathBlocked`).
   */
  canMoveTokenTo(placementId: string, to: Point): boolean {
    const placement = this.findPlacement(placementId);
    if (placement && isTokenLocked(placement)) return false;
    if (!placement || !rules.wallsBlockMovement(this.viewer())) return true;
    return !movePathBlocked(placement, to, this.segmentsAt(levelOf(placement)));
  }

  /** Segmentos de parede de uma camada da cena ativa (a em foco já vem calculada). */
  private segmentsAt(level: number): Segment[] {
    if (level === this.currentLevel()) return this.wallSegments();
    return wallsToSegments((this.activeScene()?.walls ?? NO_WALLS).filter((w) => levelOf(w) === level));
  }

  /** Remove o token do mapa (a ficha continua; a cópia do NPC, com o inventário dela, some). */
  removeToken(placementId: string): void {
    this.deleteInventoryBlobs(this.findPlacement(placementId)?.sheet?.inventory);
    this.dispatch('removeToken', { placementId });
    this.selection.update((sel) => without(sel, [placementId]));
  }

  /** Remove vários tokens do mapa de uma vez (Delete com o grupo selecionado) = um Ctrl+Z só. */
  removeTokens(placementIds: readonly string[]): void {
    this.historyStep(() => {
      for (const id of placementIds) this.removeToken(id);
    });
  }

  // --- Copiar e colar tokens (Ctrl+C / Ctrl+V) -----------------------------

  /**
   * Tokens copiados (sessão, não salvo), como estavam no Ctrl+C, o principal primeiro.
   * Valem para colar em qualquer cena desta mesa.
   */
  private readonly clipboard = signal<TokenPlacement[]>([]);
  /** Tokens copiados com as configurações efetivas (sem os de fichas já excluídas). */
  readonly copiedTokens = computed(() => this.clipboard().flatMap((p) => this.resolveToken(p) ?? []));

  /** Copia os tokens (só os que a conta pode editar; o primeiro é a referência ao colar). Retorna quantos copiou. */
  copyTokens(placementIds: readonly string[]): number {
    const tokens = placementIds.flatMap((id) => this.resolvedTokenById(id) ?? []).filter((t) => this.canEdit(t.entry));
    if (tokens.length) {
      this.clipboard.set(tokens.map((t) => structuredClone(t.placement)));
      // Vale o último copiado: o Ctrl+V cola os tokens, não o item copiado antes
      this.dropClipboard.set(null);
    }
    return tokens.length;
  }

  /**
   * Cola cópias exatas dos tokens copiados na cena ativa, na camada em foco: o primeiro com centro
   * em `p` e os demais na mesma formação. Seleciona o grupo colado. As imagens do inventário (NPC)
   * ganham cópias próprias. Pode colar várias vezes.
   */
  pasteTokens(p: Point): TokenPlacement[] {
    const copied = this.copiedTokens().filter((t) => this.canEdit(t.entry));
    const sceneId = this.activeSceneId();
    if (!copied.length || !sceneId) return [];
    const anchor = copied[0].placement;
    const pasted = copied.map((t) =>
      copyPlacement(t.placement, {
        id: newId(),
        x: p.x + t.placement.x - anchor.x,
        y: p.y + t.placement.y - anchor.y,
        level: this.currentLevel(),
        layer: this.workLayer(),
      }),
    );
    // Colar o grupo = um Ctrl+Z só
    this.historyStep(() => {
      for (const placement of pasted) {
        this.dispatch('placeToken', { sceneId, placement });
        if (placement.sheet?.inventory.some((i) => i.blobId)) void this.cloneTokenInventoryBlobs(placement.id);
      }
    });
    this.selection.set(selectMany(NO_SELECTION, pasted.map((t) => t.id), false));
    return pasted;
  }

  // --- Mover para outra camada (só o mestre) -------------------------------

  /** Mestre: leva o token para a camada `layer`; ele sai da seleção (só a camada de trabalho responde). */
  setTokenLayer(placementId: string, layer: SceneLayer): void {
    const found = this.findPlacement(placementId);
    if (!found || this.role() !== 'gm' || layerOf(found) === layer) return;
    this.dispatch('setTokenLayer', { placementId, layer });
    this.selection.update((sel) => without(sel, [placementId]));
  }

  /** Mestre: leva o item no chão para a camada `layer` (sai da seleção). */
  setDropLayer(dropId: string, layer: SceneLayer): void {
    const found = this.dropById(dropId);
    if (!found || this.role() !== 'gm' || layerOf(found.drop) === layer) return;
    this.dispatch('setDropLayer', { dropId, layer });
    if (this.selectedDropId() === dropId) this.selectedDropId.set(null);
  }

  // --- Copiar e colar itens no chão (Ctrl+C / Ctrl+V, só o mestre) ---------

  /** Item no chão copiado (sessão, não salvo), como estava no Ctrl+C. Vale para colar em qualquer cena. */
  private readonly dropClipboard = signal<DroppedItem | null>(null);
  readonly copiedDrop = this.dropClipboard.asReadonly();

  /** Mestre: copia o item no chão (passa a ser o que o Ctrl+V cola). Retorna se copiou. */
  copyDrop(dropId: string): boolean {
    const drop = this.dropById(dropId)?.drop;
    if (!drop || !this.canManageDrops()) return false;
    this.dropClipboard.set(structuredClone(drop));
    this.clipboard.set([]);
    return true;
  }

  /**
   * Mestre: cola uma cópia exata do item copiado (`copyDrop` em `state/drops.ts`) com centro em `p`,
   * na cena ativa e na camada em foco, e a seleciona. A imagem personalizada ganha cópia própria
   * (tirar um do mapa não apaga a do outro); se a original já foi apagada, a cópia fica sem ela.
   * Pode colar várias vezes. Um comando só = um passo do Ctrl+Z.
   */
  async pasteDrop(p: Point): Promise<DroppedItem | null> {
    const copied = this.dropClipboard();
    // Cena e camada de quando colou (podem mudar durante a cópia da imagem)
    const sceneId = this.activeSceneId();
    const level = this.currentLevel();
    const layer = this.workLayer();
    if (!copied || !sceneId || !this.canManageDrops()) return null;
    const source = copied.item.blobId;
    const blobId = source ? await this.files.copy(source).catch(() => undefined) : undefined;
    const drop = copyDroppedItem(copied, { id: newId(), itemEntryId: newId(), x: p.x, y: p.y, level, layer, ...(blobId && { blobId }) });
    this.dispatch('addDrop', { sceneId, drop });
    if (!this.dropById(drop.id)) return null;
    if (this.activeSceneId() === sceneId) this.selectDrop(drop.id);
    return drop;
  }

  // --- Névoa e paredes -----------------------------------------------------

  /** Liga/desliga a névoa de guerra na cena ativa. */
  setFog(enabled: boolean): void {
    const sceneId = this.activeSceneId();
    if (sceneId) this.dispatch('setFog', { sceneId, enabled });
  }

  /** Adiciona uma parede à cena ativa, na camada em foco. */
  addWall(wall: DistributiveOmit<Wall, 'id'>): void {
    const sceneId = this.activeSceneId();
    const level = this.currentLevel();
    const created = { ...wall, id: newId(), ...(level > 0 && { level }) };
    if (sceneId) this.dispatch('addWall', { sceneId, wall: created });
  }

  /** Substitui uma parede da cena ativa (mover parede ou ponto). */
  updateWall(wall: Wall): void {
    const sceneId = this.activeSceneId();
    if (sceneId) this.dispatch('updateWall', { sceneId, wall });
  }

  /** Liga/desliga a memória da névoa (lembrar áreas exploradas) na cena ativa. */
  setFogMemory(memory: boolean): void {
    const sceneId = this.activeSceneId();
    if (sceneId) this.dispatch('setFogMemory', { sceneId, memory });
  }

  /** Esquece as áreas exploradas da cena ativa. */
  clearExplored(): void {
    const sceneId = this.activeSceneId();
    if (sceneId) this.dispatch('setExplored', { sceneId });
  }

  /** Mesa local: soma as áreas visíveis à memória da cena (só grava se algo novo foi visto). */
  private markExplored(polygons: Point[][], size: { sceneId: string; w: number; h: number }): void {
    // Mesa online: o servidor marca a memória (com a visão dos jogadores, mesmo sem o mestre na cena)
    if (this.online()) return;
    const scene = this.activeScene();
    if (!scene || scene.id !== size.sceneId) return;
    // Mapa trocado (outro tamanho): a memória recomeça
    const explored = nextExplored(scene.explored, size, polygons);
    if (explored) this.dispatch('setExplored', { sceneId: scene.id, explored });
  }

  /** Abre ou fecha uma porta (a visão é recalculada automaticamente). */
  toggleDoor(doorId: string): void {
    const sceneId = this.activeSceneId();
    const door = this.doors().find((d) => d.id === doorId);
    if (sceneId && door) this.dispatch('setDoorOpen', { sceneId, doorId, open: !door.open });
  }

  removeWall(wallId: string): void {
    const sceneId = this.activeSceneId();
    if (sceneId) this.dispatch('removeWall', { sceneId, wallId });
    if (this.selectedWallId() === wallId) this.selectedWallId.set(null);
  }

  // --- Som ambiente (áreas no mapa) ------------------------------------------

  /** Áreas de som da cena ativa, em todas as camadas (o volume confere a camada do ouvinte). */
  private readonly sceneSoundZones = computed(() => this.activeScene()?.soundZones ?? NO_SOUND_ZONES, { equal: sameItems });
  /** Áreas de som da camada em foco (as que o mestre vê e edita). */
  readonly soundZones = computed(
    () => {
      const level = this.currentLevel();
      return this.sceneSoundZones().filter((z) => levelOf(z) === level);
    },
    { equal: sameItems },
  );
  /** Área selecionada na ferramenta Som ambiente. */
  readonly selectedSoundZoneId = signal<string | null>(null);
  /** Som escolhido no menu da ferramenta para as próximas áreas (null = o primeiro da lista). */
  readonly soundZoneChoice = signal<string | null>(null);
  /** Som que a próxima área vai usar: o escolhido, se ainda existir, ou o primeiro som da mesa. */
  readonly soundZoneEntryId = computed(() => {
    const sounds = this.entries().filter((e) => e.kind === 'sound');
    const chosen = this.soundZoneChoice();
    return (sounds.find((s) => s.id === chosen) ?? sounds.at(0))?.id ?? null;
  });

  /** Cria uma área de som na cena ativa (camada em foco) com o som escolhido. Null = sem som na mesa. */
  addSoundZone(center: Point, r: number): SoundZone | null {
    const sceneId = this.activeSceneId();
    const entryId = this.soundZoneEntryId();
    if (!sceneId || !entryId) return null;
    const level = this.currentLevel();
    const zone: SoundZone = { id: newId(), cx: center.x, cy: center.y, r, entryId, ...(level > 0 && { level }) };
    this.dispatch('addSoundZone', { sceneId, zone });
    return zone;
  }

  /** Substitui uma área da cena ativa (mover, raio, trocar o som). */
  updateSoundZone(zone: SoundZone): void {
    const sceneId = this.activeSceneId();
    if (sceneId) this.dispatch('updateSoundZone', { sceneId, zone });
  }

  removeSoundZone(zoneId: string): void {
    const sceneId = this.activeSceneId();
    if (sceneId) this.dispatch('removeSoundZone', { sceneId, zoneId });
    if (this.selectedSoundZoneId() === zoneId) this.selectedSoundZoneId.set(null);
  }

  /**
   * Quem ouve o som ambiente nesta máquina: o jogador, pelos tokens que controla (personagem dele,
   * NPC liberado); o mestre (e a mesa sem sala), pelos tokens selecionados — sem seleção, não ouve.
   */
  private readonly ambientListeners = computed<Listener[]>(() => {
    const tokens = this.resolvedTokens();
    const heard =
      this.role() === 'player'
        ? tokens.filter((t) => this.canEdit(t.entry))
        : tokens.filter((t) => this.selectedTokenIds().has(t.placement.id));
    return heard.map((t) => ({ x: t.placement.x, y: t.placement.y, level: levelOf(t.placement) }));
  });

  /** Volume de cada som das áreas (id → 0 a 1) para esta máquina; muda só quando o valor muda. */
  readonly ambientVolumes = computed(() => zoneVolumes(this.sceneSoundZones(), this.ambientListeners()), { equal: sameVolumes });

  // --- Desenhos (pincel) ---------------------------------------------------

  /** Adiciona um traço à cena ativa, no andar em foco e na camada de trabalho. */
  addStroke(stroke: Omit<Stroke, 'id'>): void {
    const sceneId = this.activeSceneId();
    if (!sceneId) return;
    const level = this.currentLevel();
    const created: Stroke = withLayer({ ...stroke, id: newId(), ...(level > 0 && { level }) }, this.workLayer());
    this.dispatch('addStroke', { sceneId, stroke: created });
  }

  /** Remove traços da cena ativa (borracha ou limpar tudo) — pode ser desfeito. */
  eraseStrokes(ids: string[]): void {
    const scene = this.activeScene();
    const removed = strokesToErase(scene?.drawings ?? [], ids);
    if (!scene || !removed.length) return;
    this.dispatch('eraseStrokes', { sceneId: scene.id, strokeIds: ids });
  }

  clearDrawings(): void {
    this.eraseStrokes(this.drawings().map((s) => s.id));
  }

  // --- Desfazer e refazer (Ctrl+Z / Ctrl+Y) --------------------------------
  // Cada ação do mapa guarda o comando que a desfaz (state/undo.ts), numa pilha por cena e por
  // pessoa (só nesta sessão). Desfazer = enviar esse comando, que o servidor confere como qualquer outro.

  /** Desfaz a última ação do mapa na cena ativa. Retorna false se não havia nada. */
  undo(): boolean {
    return this.stepHistory('done');
  }

  /** Refaz a última ação desfeita na cena ativa. Retorna false se não havia nada. */
  redo(): boolean {
    return this.stepHistory('undone');
  }

  /** Aplica o passo do topo de uma pilha e o põe na outra, já pronto para voltar. */
  private stepHistory(from: keyof UndoStacks): boolean {
    const sceneId = this.activeSceneId();
    const stacks = sceneId ? this.undoStacks.get(sceneId) : undefined;
    const entry = stacks?.[from].at(-1);
    if (!sceneId || !stacks || !entry) return false;
    // O caminho de volta é calculado antes de aplicar (com o estado de agora)
    const back = inverseOfAll(this.state(), entry.commands);
    this.replayingHistory = true;
    try {
      for (const command of entry.commands) this.run(command);
    } finally {
      this.replayingHistory = false;
    }
    const to: keyof UndoStacks = from === 'done' ? 'undone' : 'done';
    const moved: UndoEntry[] = back.length ? [{ commands: back, key: null, at: 0 }] : [];
    this.undoStacks.set(sceneId, { [from]: stacks[from].slice(0, -1), [to]: [...stacks[to], ...moved] } as unknown as UndoStacks);
    // Token que deixou de existir (desfazer o "colocar") sai da seleção
    this.selection.update((sel) => without(sel, [...sel.ids].filter((id) => !this.findPlacement(id))));
    return true;
  }

  /** Guarda o desfazer de uma ação nova (dentro de `historyStep`, junta ao passo aberto). */
  private recordHistory(command: TableCommand, inverse: TableCommand[]): void {
    const sceneId = this.activeSceneId();
    if (!sceneId) return;
    const stacks = this.undoStacks.get(sceneId) ?? EMPTY_UNDO;
    if (this.historyBatch === 'extend') {
      this.undoStacks.set(sceneId, extendLastUndo(stacks, inverse));
      return;
    }
    if (this.historyBatch === 'open') this.historyBatch = 'extend';
    this.undoStacks.set(sceneId, recordUndo(stacks, { commands: inverse, key: undoKey(command), at: Date.now() }));
  }

  /** Várias ações que a pessoa fez de uma vez (colar ou apagar vários tokens) = um Ctrl+Z só. */
  private historyStep<T>(fn: () => T): T {
    const outer = this.historyBatch;
    if (!outer) this.historyBatch = 'open';
    try {
      return fn();
    } finally {
      if (!outer) this.historyBatch = null;
    }
  }

  // --- Anotações -----------------------------------------------------------

  /** Cria uma anotação vazia na cena ativa. */
  addNote(p: Point): MapNote | null {
    const sceneId = this.activeSceneId();
    if (!sceneId) return null;
    const note: MapNote = { id: newId(), x: p.x, y: p.y, title: '', text: '', color: NOTE_COLORS[0], gmOnly: false };
    this.dispatch('addNote', { sceneId, note });
    return note;
  }

  updateNote(noteId: string, patch: Partial<Omit<MapNote, 'id'>>): void {
    const sceneId = this.activeSceneId();
    if (sceneId) this.dispatch('updateNote', { sceneId, noteId, patch });
  }

  moveNote(noteId: string, p: Point): void {
    this.updateNote(noteId, { x: p.x, y: p.y });
  }

  removeNote(noteId: string): void {
    const sceneId = this.activeSceneId();
    if (sceneId) this.dispatch('removeNote', { sceneId, noteId });
  }

  // --- Habilidades da mesa (a lista só o mestre edita; os Aspectos as recebem) --------

  /** Lista de Habilidades da mesa. */
  readonly skills = computed(() => this.state().skills ?? NO_SKILLS);
  /**
   * Lembrete das Habilidades dos Aspectos usados na última Automação rolada (nomes), para a página
   * mostrar por `SKILL_REMINDER_MS`. `at` diferencia dois lembretes iguais seguidos.
   */
  readonly skillReminder = signal<{ names: string[]; at: number } | null>(null);

  /** Cria uma Habilidade vazia com um nome livre ("Habilidade", "Habilidade2"…). Só o mestre. */
  addSkill(): Skill | null {
    if (this.role() !== 'gm') return null;
    const names = new Set(this.skills().map((s) => s.name.toLocaleLowerCase('pt-BR')));
    let n = 1;
    while (names.has(n === 1 ? 'habilidade' : `habilidade${n}`)) n++;
    const skill: Skill = { id: newId(), name: n === 1 ? 'Habilidade' : `Habilidade${n}`, level1: EMPTY_SKILL_TEXT, level2: EMPTY_SKILL_TEXT };
    this.dispatch('addSkill', { skill });
    return skill;
  }

  /** Altera campos de uma Habilidade (valor final; um nível vai com os dois textos). Só o mestre. */
  updateSkill(skillId: string, patch: Partial<Omit<Skill, 'id'>>): void {
    if (this.role() === 'gm') this.dispatch('updateSkill', { skillId, patch });
  }

  removeSkill(skillId: string): void {
    if (this.role() === 'gm') this.dispatch('removeSkill', { skillId });
  }

  /**
   * Põe (ou tira, com null) uma Habilidade no espaço `slot` (0 = nível 3, 1 = nível 6) do Aspecto
   * `tagId` da ficha. O servidor confere a regra do jogador (`skillSlotsChangeAllowed`).
   */
  setAspectSkill(sheetId: string, tagId: string, slot: number, skillId: string | null): void {
    const data = this.sheetData(sheetId);
    if (!data) return;
    const themes = data.sheet.themes.map((theme) => {
      if (!theme.tags.some((t) => t.id === tagId)) return theme;
      return {
        ...theme,
        tags: theme.tags.map((t) => {
          if (t.id !== tagId) return t;
          const skills = [t.skills?.[0] ?? null, t.skills?.[1] ?? null];
          skills[slot] = skillId;
          // Sem nenhuma, o campo some (fichas sem Habilidades ficam como eram)
          const { skills: _old, ...rest } = t;
          return skills.some((s) => s) ? { ...rest, skills } : rest;
        }),
      };
    });
    this.updateSheet(sheetId, { themes });
  }

  /** Nomes das Habilidades dos Aspectos `tagIds` da ficha (Nível 2 marcado), sem repetir. */
  aspectSkillNames(sheetId: string | null | undefined, tagIds: Iterable<string>): string[] {
    const data = sheetId ? this.sheetData(sheetId) : null;
    if (!data) return [];
    const ids = new Set(tagIds);
    const names = data.sheet.themes
      .flatMap((t) => t.tags)
      .filter((t) => ids.has(t.id))
      .flatMap((t) => aspectSkills(t, this.skills()).map((a) => (a.level === 2 ? `${a.skill.name} (Nível 2)` : a.skill.name)));
    return [...new Set(names)];
  }

  /** Lembra as Habilidades dos Aspectos ligados a uma rolagem de Automação (só 2d12/4d12, que usam tags). */
  private remindSkills(sheetId: string | null | undefined, roll: RollConfig): void {
    if (!rollUsesTags(roll.dice)) return;
    const names = this.aspectSkillNames(sheetId, (roll.attributes ?? []).map(baseTagId));
    if (names.length) this.skillReminder.set({ names, at: Date.now() });
  }
  // --- Barras de Desafio (só o mestre) --------------------------------------

  /** Barras de Desafio da cena aberta. */
  readonly challenges = computed(() => this.activeScene()?.challenges ?? NO_CHALLENGES);
  /** Barra com o painel de configuração aberto (sessão, só desta tela). */
  readonly challengeEditing = signal<string | null>(null);

  /** Personagens da mesa (para atribuir à Barra de Desafio). */
  readonly characters = computed(() => this.entries().filter((e) => e.kind === 'character'));

  /**
   * Cria uma Barra de Desafio na cena aberta, centralizada e na metade da altura (o painel de
   * configuração abre acima dela e precisa de espaço), um pouco abaixo das outras.
   */
  addChallenge(): ChallengeBar | null {
    const sceneId = this.activeSceneId();
    if (!sceneId || this.role() !== 'gm') return null;
    const width = CHALLENGE_DEFAULT_WIDTH;
    const challenge: ChallengeBar = {
      id: newId(),
      title: '',
      level: CHALLENGE_DEFAULT_LEVEL,
      progress: 0,
      characterIds: [],
      x: (1 - width) / 2,
      y: Math.min(0.85, 0.5 + this.challenges().length * 0.09),
      width,
    };
    this.dispatch('addChallenge', { sceneId, challenge });
    return challenge;
  }

  updateChallenge(challengeId: string, patch: Partial<Omit<ChallengeBar, 'id'>>): void {
    const sceneId = this.activeSceneId();
    if (sceneId) this.dispatch('updateChallenge', { sceneId, challengeId, patch });
  }

  removeChallenge(challengeId: string): void {
    const sceneId = this.activeSceneId();
    if (sceneId) this.dispatch('removeChallenge', { sceneId, challengeId });
  }

  // --- Rótulos de Cena (só o mestre edita; todos na cena usam nas rolagens) ------

  /** Rótulos de Cena da cena aberta (as condições que entram nas rolagens). */
  readonly sceneTags = computed(() => this.activeScene()?.sceneTags ?? NO_SCENE_TAGS);

  /** Cria um Rótulo de Cena na cena aberta. Só o mestre. */
  addSceneTag(name: string, level: number): SceneTag | null {
    const sceneId = this.activeSceneId();
    const clean = name.trim();
    if (!sceneId || !clean || this.role() !== 'gm') return null;
    const tag: SceneTag = { id: newId(), name: clean, level };
    this.dispatch('addSceneTag', { sceneId, tag });
    return tag;
  }

  /** Altera nome e/ou nível de um Rótulo de Cena (valor final). Só o mestre. */
  updateSceneTag(tagId: string, patch: Partial<Omit<SceneTag, 'id'>>): void {
    const sceneId = this.activeSceneId();
    if (sceneId && this.role() === 'gm') this.dispatch('updateSceneTag', { sceneId, tagId, patch });
  }

  removeSceneTag(tagId: string): void {
    const sceneId = this.activeSceneId();
    if (sceneId && this.role() === 'gm') this.dispatch('removeSceneTag', { sceneId, tagId });
  }

  private findPlacement(placementId: string): TokenPlacement | undefined {
    return findPlacement(this.scenes(), placementId);
  }

  // --- Comandos -------------------------------------------------------------

  /**
   * Único ponto de alteração do estado da mesa: o comando puro (state/commands.ts) aparece na tela
   * na hora e vai para o servidor, que o confirma (`ack`) ou recusa (`nack`). Sem sala (testes),
   * é só aplicado na memória.
   */
  private dispatch<K extends TableCommandType>(type: K, payload: TableCommandPayload<K>): void {
    this.run({ type, payload } as TableCommand);
  }

  /** Corpo do `dispatch` (o desfazer/refazer aplica comandos já montados por aqui). */
  private run(command: TableCommand): void {
    // Desfazer: calculado com o estado de ANTES; só guardado se o comando mudou algo
    const inverse = this.replayingHistory ? null : inverseOf(this.state(), command);
    if (this.room) {
      // Antes do estado inicial chegar não há o que alterar
      if (!this.sync) return;
      const seq = this.room.nextSeq();
      const next = localCommand(this.sync, seq, command);
      if (next === this.sync) return;
      this.applySync(next);
      if (inverse) this.recordHistory(command, inverse);
      // Rajada (um comando por quadro): vai agrupada; os demais vão na hora, depois das rajadas, na ordem
      const key = burstKey(command);
      if (key) {
        const burst = this.bursts.get(key) ?? { seqs: [], commands: [] };
        burst.seqs.push(seq);
        burst.commands.push(command);
        this.bursts.set(key, burst);
        // Digitação espera a pausa; a da ficha que está na transmissão vai na hora (a visão do streamer acompanha)
        if (isSheetTyping(command) && !this.typingOnStream(command)) this.scheduleTyping();
        else this.burstTimer ??= setTimeout(() => this.sendBursts(), BURST_MS);
        return;
      }
      this.sendBursts();
      this.sendToRoom(seq, command);
      return;
    }
    // Mesa sem sala (testes): só na memória
    const next = applyCommand(this.state(), command);
    if (next === this.state()) return;
    this.state.set(next);
    if (inverse) this.recordHistory(command, inverse);
  }

  /**
   * Envia na hora o que estiver pendente: quem grava é o servidor; aqui só vão as rajadas que
   * ainda esperavam (ex.: o texto digitado antes de fechar a página).
   */
  flush(): void {
    this.sendBursts();
  }
}
