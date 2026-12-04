import type { WebSocket } from 'ws';
import {
  MAX_VOICE_ID,
  applyCommand,
  chatVisibleTo,
  encodeRelayFrame,
  findPlacement,
  nextExplored,
  normalizeGuild,
  normalizeState,
  sheetEditNoticeVisible,
  tokenSheetPlacement,
  updatePresented,
  type Presentation,
  type TableCommand,
  type TableEntry,
  type TableRole,
  type TableState,
  type TokenBar,
  type TokenPlacement,
  type Viewer,
  type ClientVoiceFrame,
} from '../domain';
import type { TokenBucket } from '../lib/limiter';
import { COMMAND_RULES, type RuleContext, type RuleResult } from './command-rules';
import { COMMAND_SCHEMAS } from './command-schemas';
import { presenceOf } from './presence';
import { eventVisibleTo, playerVision, projectState, withPresented, withShowcase } from './projection';
import { CLOSE, type PresentEvent, type SceneEvent, type ServerMessage, type ShowcaseEvent, type StreamerViewEvent, type TypingEvent, type VoiceSpeaker } from './protocol';
import { VisionCache, type PlayerScene } from './vision';
import type { WorldView } from './world';
import { playersAffected, type WorldChange } from './world-change';

/** Uma conexão de um usuário na sala. */
export interface Client {
  ws: WebSocket;
  userId: string;
  userName: string;
  role: TableRole;
  /** Hash do token da sessão: a conexão cai se a sessão for encerrada (logout, troca de senha). */
  tokenHash: string;
  ip: string;
  messages: TokenBucket;
  events: TokenBucket;
  /** Respondeu ao último ping? */
  alive: boolean;
  /** Último tempo de ida e volta medido (ms), mostrado na lista de quem está na mesa. */
  ping?: number;
  /** Horário do último ping de medida: só o pong que o devolve igual vale (não dá para inventar o ping). */
  pingSentAt?: number;
  /** Crédito de mensagens inválidas/acima do limite (esgotado = conexão fechada; recarrega devagar). */
  invalid: TokenBucket;
  /** Jogador: último estado projetado enviado (estado igual não é reenviado). */
  lastState?: string;
  /** Quadros de voz (balde próprio: 50 por segundo não cabem no balde geral de mensagens). */
  voice: TokenBucket;
  /** Número desta conexão nos quadros de voz repassados (dado pela sala ao entrar; 0 = ainda sem). */
  voiceId: number;
  /** Microfone ligado (`mic`): só então os quadros de voz desta conexão são repassados. */
  mic: boolean;
  /**
   * Visão do Modo Streamer (`?view=streamer`, só o mestre): recebe o que os jogadores veem, como
   * um jogador sem personagem (`viewerOf`), e não envia nada. `role` continua o da conta.
   */
  streamer: boolean;
}

/** Conta fictícia da visão do streamer nas regras de visibilidade: não é dona de nada. */
export const STREAMER_VIEWER_ID = '#transmissao';

/**
 * Quem olha por esta conexão, para a projeção e os envios: a conta e o papel dela; a visão do
 * streamer olha como um jogador sem personagem (vê o que o grupo vê, nenhum segredo).
 */
export function viewerOf(c: Client): Viewer {
  return c.streamer ? { role: 'player', userId: STREAMER_VIEWER_ID } : { role: c.role, userId: c.userId };
}

/** Estado projetado para uma conta, como vai na mensagem `welcome`/`state`. */
export interface ClientView {
  state: TableState;
  vision: ReturnType<typeof playerVision>;
}

/**
 * Estado serializado acima disto (bytes em UTF-8, não caracteres: acento e emoji ocupam mais de um
 * byte): a mesa para de aceitar comandos que acrescentam dados.
 */
export const MAX_STATE_BYTES = 20 * 1024 * 1024;
/** Mensagens na fila de envio acima disto: cliente lento demais, conexão derrubada. */
const MAX_BUFFERED_BYTES = 8 * 1024 * 1024;
/**
 * Fila de envio acima disto: o quadro de voz é descartado (não derruba). Voz atrasada não serve:
 * melhor perder um pedaço do que acumular segundos de atraso para quem está com a rede lenta.
 */
const MAX_VOICE_BUFFERED_BYTES = 64 * 1024;
const SAVE_DEBOUNCE_MS = 500;
const PLAYER_SYNC_MS = 30;
/** Edições seguidas no Worldbuild (digitação do mestre) viram um aviso só aos jogadores. */
const WORLD_NOTICE_MS = 1500;
/** Mudanças no Worldbuild avisadas ao mestre: agrupadas por pouco tempo (a tela dele acompanha). */
const GM_WORLD_NOTICE_MS = 150;
/** Memória da névoa: movimentos seguidos viram uma marcação só (a máscara vai inteira ao mestre). */
const EXPLORE_MS = 200;
/** Autor dos comandos que a própria sala aplica (memória da névoa). */
const ROOM_AUTHOR = 'servidor';

/** A conta da conexão nas regras de acesso, com várias contas na mesa (`shared`). */
function sharedViewer(c: Client): Viewer {
  return { role: c.role, userId: c.userId, shared: true };
}

export interface RoomStore {
  load(tableId: string): { state: unknown; version: number } | null;
  save(tableId: string, json: string, version: number): void;
}

export interface RoomDeps {
  store: RoomStore;
  /** Mundo da mesa (bestiário, Raças): leitura síncrona com cache. */
  world: WorldView;
  onError: (err: unknown) => void;
  /** Comando recusado (formato ou permissão): vai para o log de segurança. */
  onDenied?: (client: Client, type: string, reason: string) => void;
  now?: () => number;
}

/**
 * Sala de uma mesa aberta: o estado oficial em memória, a versão e as conexões.
 *
 * Fluxo de um comando (SPEC.md §1): validar formato → autorizar → aplicar a MESMA função pura
 * do front-end (`applyCommand`) → versão + 1 → gravar (agrupado, 500 ms) → avisar:
 * - quem enviou recebe `ack` com o payload final;
 * - o mestre recebe o comando (`cmd`), pois vê tudo;
 * - jogadores recebem o estado projetado (`state`), agrupado em 30 ms e só se mudou para eles:
 *   assim nunca recebem um comando com algo que não podem ver (ex.: token sob a névoa).
 */
export class Room {
  readonly clients = new Set<Client>();
  readonly world: WorldView;
  private state: TableState;
  private version: number;
  private full = false;
  private saveTimer: NodeJS.Timeout | null = null;
  private syncTimer: NodeJS.Timeout | null = null;
  private worldTimer: NodeJS.Timeout | null = null;
  private gmWorldTimer: NodeJS.Timeout | null = null;
  private exploreTimer: NodeJS.Timeout | null = null;
  private closed = false;
  private readonly vision: VisionCache;
  /** Cena dos jogadores calculada para a versão atual (uma vez para todos). */
  private view: { version: number; scene: PlayerScene | null } | null = null;
  private readonly store: RoomStore;
  private readonly onError: (err: unknown) => void;
  private readonly onDenied: NonNullable<RoomDeps['onDenied']>;
  private readonly now: () => number;

  constructor(
    readonly tableId: string,
    readonly worldId: string,
    deps: RoomDeps,
  ) {
    this.store = deps.store;
    this.world = deps.world;
    this.onError = deps.onError;
    this.onDenied = deps.onDenied ?? (() => undefined);
    this.now = deps.now ?? Date.now;
    this.vision = new VisionCache((entry) => this.world.tokenOf(entry));
    const saved = this.store.load(tableId);
    this.state = normalizeState(saved?.state as TableState | undefined);
    this.version = saved?.version ?? 0;
    this.full = Buffer.byteLength(JSON.stringify(this.state)) > MAX_STATE_BYTES;
  }

  get snapshot(): { state: TableState; version: number } {
    return { state: this.state, version: this.version };
  }

  // --- Comandos ----------------------------------------------------------------

  /** Comando vindo de um cliente: valida, autoriza, aplica e avisa a sala. */
  handleCommand(client: Client, seq: number, type: TableCommand['type'], rawPayload: unknown): void {
    const parsed = COMMAND_SCHEMAS[type].safeParse(rawPayload);
    if (!parsed.success) return this.deny(client, seq, type, 'Dados do comando inválidos.');
    const rule = COMMAND_RULES[type] as (p: unknown, ctx: Parameters<(typeof COMMAND_RULES)[typeof type]>[1]) => RuleResult<unknown>;
    const verdict = rule(parsed.data, this.ruleContext({ role: client.role, userId: client.userId }, client.userName));
    if (!verdict.ok) return this.deny(client, seq, type, verdict.reason);
    const command = { type, payload: verdict.payload } as TableCommand;
    this.apply(command, client.userId, client);
    this.send(client, { t: 'ack', seq, version: this.version, type, payload: command.payload });
  }

  /** O que as regras precisam saber para julgar um pedido desta conta nesta mesa. */
  ruleContext(viewer: RuleContext['viewer'], userName: string): RuleContext {
    return {
      state: this.state,
      viewer,
      userName,
      now: this.now(),
      full: this.full,
      world: this.world,
      playerScene: () => this.playerScene(),
      people: () => presenceOf(this.clients),
    };
  }

  /** Recusa o comando: `nack` para quem enviou e registro no log de segurança. */
  private deny(client: Client, seq: number, type: string, reason: string): void {
    this.onDenied(client, type, reason);
    this.send(client, { t: 'nack', seq, reason });
  }

  /**
   * Aplica um comando já autorizado (do cliente, depois das regras, ou do próprio servidor:
   * gasto de Mana, mensagem de rolagem). Comando sem efeito não muda a versão.
   * `origin`: conexão que enviou (recebe o `ack`, não o eco do comando).
   */
  apply(command: TableCommand, by: string, origin?: Client): boolean {
    const next = applyCommand(this.state, command);
    if (next === this.state) return false;
    this.state = next;
    this.version++;
    this.scheduleSave();
    // Mensagem privada entre outras pessoas: nem o mestre recebe (o estado dele também a esconde)
    const hiddenChat = command.type === 'addChatMessage' && command.payload.message.to ? command.payload.message : null;
    for (const c of this.clients) {
      // Só o mestre recebe o comando cru (vê tudo); jogadores e a visão do streamer, o estado projetado
      if (viewerOf(c).role !== 'gm' || c === origin) continue;
      if (hiddenChat && !chatVisibleTo(hiddenChat, c.userId)) continue;
      this.send(c, { t: 'cmd', version: this.version, type: command.type, payload: command.payload, by });
    }
    this.schedulePlayerSync();
    this.scheduleExplore();
    return true;
  }

  // --- Memória da névoa ---------------------------------------------------------------

  /** Marca a memória da névoa pouco depois de uma mudança (movimentos seguidos = uma vez só). */
  private scheduleExplore(): void {
    if (this.exploreTimer || this.closed) return;
    this.exploreTimer = setTimeout(() => {
      this.exploreTimer = null;
      this.explore();
    }, EXPLORE_MS);
  }

  /**
   * Soma à memória da cena aberta o que os jogadores enxergam agora (SPEC.md §1): com as posições
   * oficiais, mesmo sem o mestre na cena ou com a aba dele em segundo plano. Precisa do tamanho do
   * mapa (`mapSize`, informado pelo mestre). A gravação é um `setExplored` comum, que chega ao
   * mestre como comando e aos jogadores no estado; ele não muda a visão, então não se realimenta.
   */
  explore(): void {
    const view = this.playerScene();
    const scene = view?.scene;
    if (!view?.fog.enabled || !scene?.mapSize || scene.fog?.memory === false || !view.fog.polygons.length) return;
    const explored = nextExplored(scene.explored, scene.mapSize, view.fog.polygons);
    if (explored) this.apply({ type: 'setExplored', payload: { sceneId: scene.id, explored } }, ROOM_AUTHOR);
  }

  // --- O que cada um vê ---------------------------------------------------------------

  /** Cena aberta como os jogadores a veem (calculada uma vez por versão). */
  playerScene(): PlayerScene | null {
    if (this.view?.version !== this.version) this.view = { version: this.version, scene: this.vision.sceneOf(this.state) };
    return this.view.scene;
  }

  /** Estado projetado para uma conta (entrada na sala, `sync` e mudanças). */
  viewFor(viewer: Viewer): ClientView {
    const scene = viewer.role === 'gm' ? null : this.playerScene();
    return { state: projectState(this.state, viewer, scene), vision: playerVision(viewer, scene) };
  }

  /**
   * Estado que a conta recebe, com as fichas mostradas aos jogadores (`withPresented`): é o que
   * decide os arquivos que o jogador pode baixar (`FileAccess`).
   */
  stateSeenBy(viewer: Viewer): TableState {
    const { state } = this.viewFor(viewer);
    return viewer.role !== 'gm' && this.presented.length ? withPresented(state, this.state, this.presented, viewer) : state;
  }

  /**
   * Itens do Worldbuild mudaram (pela API, pelo jogador que controla um NPC ou pela própria sala):
   * - o cache do mundo esquece só esses itens; a visão é recalculada só se um NPC usado na mesa mudou
   *   (o token padrão dele vem do bestiário);
   * - o mestre recebe os ids e as versões (busca só o que estiver desatualizado na tela dele);
   * - os jogadores são avisados só se a mudança pode alterar o que eles veem (`playersAffected`).
   */
  worldChanged(changes: readonly WorldChange[]): void {
    if (!changes.length) return;
    this.world.invalidate(changes.map((c) => c.id));
    if (changes.some((c) => this.state.entries.some((e) => e.worldNpcId === c.id))) {
      this.vision.clear();
      this.view = null;
      this.schedulePlayerSync();
    }
    for (const c of changes) this.gmWorldChanges.set(c.id, c.version);
    this.scheduleGmWorldNotice();
    const parentOf = (id: string) => this.world.parentOf(id);
    if (changes.some((c) => playersAffected(this.state, c, parentOf))) this.scheduleWorldNotice();
  }

  /** Itens mudados ainda não avisados ao mestre (id → versão nova; null = excluído). */
  private readonly gmWorldChanges = new Map<string, number | null>();

  /** Avisa o mestre (agrupado, sem esperar muito: é a tela de quem edita) quais itens mudaram. */
  private scheduleGmWorldNotice(): void {
    if (this.gmWorldTimer || this.closed) return;
    this.gmWorldTimer = setTimeout(() => {
      this.gmWorldTimer = null;
      const items = [...this.gmWorldChanges].map(([id, version]) => ({ id, version }));
      this.gmWorldChanges.clear();
      // Só as conexões do mestre (a visão do streamer olha como jogador): ids e versões são do mundo inteiro
      for (const c of this.clients) if (viewerOf(c).role === 'gm') this.send(c, { t: 'world', items });
    }, GM_WORLD_NOTICE_MS);
  }

  /** Avisa os jogadores (agrupado) que o Worldbuild mudou: eles buscam de novo o que podem ver. */
  private scheduleWorldNotice(): void {
    if (this.worldTimer || this.closed) return;
    this.worldTimer = setTimeout(() => {
      this.worldTimer = null;
      for (const c of this.clients) if (viewerOf(c).role !== 'gm') this.send(c, { t: 'world' });
    }, WORLD_NOTICE_MS);
  }

  /** Evento efêmero (ping, efeito): repassado só a quem pode vê-lo. */
  broadcastEvent(event: SceneEvent, from: Client): void {
    const message: ServerMessage = { t: 'event', event, by: from.userId };
    for (const c of this.clients) {
      const viewer = viewerOf(c);
      if (c !== from && eventVisibleTo(event, viewer, viewer.role === 'gm' ? null : this.playerScene())) this.send(c, message);
    }
  }

  /** Vista que o mestre manda mostrar (Modo Streamer): só às conexões streamer. */
  broadcastStreamerView(event: StreamerViewEvent, from: Client): void {
    const message: ServerMessage = { t: 'event', event, by: from.userId };
    for (const c of this.clients) if (c.streamer) this.send(c, message);
  }

  // --- Modo Streamer: janela mostrada na transmissão ------------------------------------

  /** Janela que o mestre está mostrando na transmissão (passageiro: some quando a sala fecha). */
  private showcase: ShowcaseEvent | null = null;

  /**
   * O mestre mostra uma janela na transmissão (ou para de mostrar). A ficha citada (`sheetId`) só
   * vale se existir; a visão do streamer recebe o estado de novo, já com ela inteira, e o aviso vai
   * às conexões do mestre (o botão da janela fica aceso) e às do streamer.
   */
  setShowcase(event: ShowcaseEvent, from: Client): void {
    // Ficha que não existe (ou não é ficha) não vale: `withShowcase` devolve o mesmo estado
    const sheetId = event.id && event.sheetId && withShowcase(this.state, this.state, event.sheetId) !== this.state ? event.sheetId : undefined;
    this.showcase = event.id ? { kind: 'showcase', id: event.id, ...(sheetId && { sheetId }) } : null;
    for (const c of this.clients) if (c.streamer) this.sendState(c, 'state');
    const message: ServerMessage = { t: 'event', event: this.showcase ?? { kind: 'showcase', id: null }, by: from.userId };
    for (const c of this.clients) if (c.streamer || viewerOf(c).role === 'gm') this.send(c, message);
  }

  /**
   * Quem entra recebe o que está sendo mostrado: o mestre e a visão do streamer, a janela da
   * transmissão; o mestre e os jogadores, as janelas mostradas aos jogadores.
   */
  sendShowcase(client: Client): void {
    if (this.showcase && (client.streamer || viewerOf(client).role === 'gm')) this.send(client, { t: 'event', event: this.showcase, by: client.userId });
    if (this.presented.length && !client.streamer) this.send(client, { t: 'event', event: { kind: 'presented', items: this.presented }, by: client.userId });
  }

  // --- Mostrar aos jogadores -------------------------------------------------------------

  /** Janelas que o mestre está mostrando aos jogadores (passageiro: some quando a sala fecha). */
  private presented: Presentation[] = [];

  /**
   * O mestre mostra uma janela aos jogadores (ou para). A ficha citada só vale se existir. Os
   * jogadores recebem o estado de novo (com a parte mostrada liberada, `withPresented`) e todos,
   * menos a visão do streamer, a lista inteira (o mestre acende os botões; o jogador abre as janelas).
   */
  setPresented(event: PresentEvent, from: Client): void {
    const sheetId = event.sheetId && this.sheetSubject(event.sheetId) ? event.sheetId : undefined;
    const next = updatePresented(this.presented, { id: event.id, active: event.active, ...(sheetId && { sheetId }), ...(event.part && { part: event.part }) });
    if (next === this.presented) return;
    this.presented = next;
    this.schedulePlayerSync();
    const message: ServerMessage = { t: 'event', event: { kind: 'presented', items: next }, by: from.userId };
    for (const c of this.clients) if (!c.streamer) this.send(c, message);
  }

  /**
   * Estado projetado para a conexão: o de quem olha; na visão do streamer, a ficha mostrada na
   * transmissão; nos jogadores, as fichas mostradas a eles.
   */
  private viewOfClient(c: Client): ClientView {
    const viewer = viewerOf(c);
    const view = this.viewFor(viewer);
    if (c.streamer) return this.showcase?.sheetId ? { ...view, state: withShowcase(view.state, this.state, this.showcase.sheetId) } : view;
    return viewer.role !== 'gm' && this.presented.length ? { ...view, state: withPresented(view.state, this.state, this.presented, viewer) } : view;
  }

  /**
   * Aviso passageiro "digitando": no chat, a todos; numa ficha, só se quem avisa pode editá-la e
   * só a quem pode abri-la (`sheetEditNoticeVisible`: o NPC secreto do mestre não vaza). Nunca
   * volta para a mesma conta (outras abas dela).
   */
  broadcastTyping(event: TypingEvent, from: Client): void {
    const subject = event.sheetId === undefined ? null : this.sheetSubject(event.sheetId);
    if (event.sheetId !== undefined && !subject) return;
    const message: ServerMessage = { t: 'event', event, by: from.userId };
    for (const c of this.clients) {
      if (c.userId === from.userId || c.streamer) continue;
      if (subject && !sheetEditNoticeVisible(sharedViewer(from), sharedViewer(c), subject.sheet, subject.placement)) continue;
      this.send(c, message);
    }
  }

  /** Entrada, token e barras da ficha `sheetId` (id da entrada ou `npc:<id do token>`), para as regras de acesso. */
  private sheetSubject(sheetId: string): { sheet: { entry: TableEntry; bars: TokenBar[] }; placement?: TokenPlacement } | null {
    const placementId = tokenSheetPlacement(sheetId);
    const placement = placementId ? findPlacement(this.state.scenes, placementId) : undefined;
    if (placementId && !placement) return null;
    const entry = this.state.entries.find((e) => e.id === (placement ? placement.entryId : sheetId));
    // Guilda: o aviso vai só aos membros e ao mestre (as regras de acesso já sabem disso)
    if (entry?.kind === 'guild' && !placement) return { sheet: { entry, bars: normalizeGuild(entry.guild).bars } };
    if (entry?.kind !== 'character' && entry?.kind !== 'npc') return null;
    return { sheet: { entry, bars: placement?.bars ?? this.world.tokenOf(entry).bars }, placement };
  }

  // --- Expulsar da sessão ------------------------------------------------------------

  /** Contas que o mestre tirou desta sessão: não entram de novo até a sala fechar (todos saírem). */
  private readonly kicked = new Set<string>();

  isKicked(userId: string): boolean {
    return this.kicked.has(userId);
  }

  /**
   * O mestre tira um jogador desta sessão: as conexões dele fecham na hora e ele fica de fora
   * até a sala fechar. Só um jogador que está na sala; o mestre não se tira. false = recusado.
   */
  kick(userId: string): boolean {
    const targets = [...this.clients].filter((c) => c.userId === userId && !c.streamer);
    if (!targets.length || targets.some((c) => c.role === 'gm')) return false;
    this.kicked.add(userId);
    for (const c of targets) c.ws.close(CLOSE.kicked, 'O mestre tirou você desta sessão.');
    return true;
  }

  /** Última lista de presença enviada (serializada), para só reenviar quando mudar. */
  private lastPresence = '';

  /** Quem está na sala agora vai a todos (alguém entrou ou saiu). */
  broadcastPresence(): void {
    const people = presenceOf(this.clients);
    this.lastPresence = JSON.stringify(people);
    const message: ServerMessage = { t: 'presence', people };
    for (const c of this.clients) this.send(c, message);
  }

  /** Pings novos medidos: a lista vai de novo a todos, só se mudou (o ping vai arredondado). */
  refreshPresence(): void {
    if (JSON.stringify(presenceOf(this.clients)) !== this.lastPresence) this.broadcastPresence();
  }

  // --- Voz -------------------------------------------------------------------------

  /** Menor número de voz livre na sala (nunca repete o de uma conexão aberta). */
  nextVoiceId(): number {
    const used = new Set([...this.clients].map((c) => c.voiceId));
    let id = 1;
    while (used.has(id) && id < MAX_VOICE_ID) id++;
    return id;
  }

  /** Liga/desliga o microfone da conexão; a lista de quem fala vai a todos se mudou. */
  setMic(client: Client, on: boolean): void {
    if (client.mic === on) return;
    client.mic = on;
    this.broadcastVoices();
  }

  /** Conexões com o microfone ligado agora. */
  speakers(): VoiceSpeaker[] {
    return [...this.clients].filter((c) => c.mic).map((c) => ({ voiceId: c.voiceId, userId: c.userId }));
  }

  /** Quem está com o microfone ligado vai a todos (alguém ligou, desligou ou saiu falando). */
  broadcastVoices(): void {
    const message: ServerMessage = { t: 'voices', speakers: this.speakers() };
    for (const c of this.clients) this.send(c, message);
  }

  /**
   * Repassa um quadro de voz já conferido a todas as conexões da sala, menos as da mesma conta
   * (não se ouvir na outra aba). O remetente é o `voiceId` da conexão, nunca algo do quadro.
   * Quem está com a fila de envio cheia perde o quadro (voz atrasada não serve).
   */
  relayVoice(from: Client, frame: ClientVoiceFrame): void {
    if (!from.mic) return;
    const data = encodeRelayFrame(from.voiceId, frame);
    for (const c of this.clients) {
      // A visão do streamer é muda (o áudio da transmissão sai da aba do mestre)
      if (c.userId === from.userId || c.streamer || c.ws.readyState !== c.ws.OPEN) continue;
      if (c.ws.bufferedAmount > MAX_VOICE_BUFFERED_BYTES) continue;
      c.ws.send(data, { binary: true });
    }
  }

  // --- Envio ---------------------------------------------------------------------

  send(client: Client, message: ServerMessage): void {
    if (client.ws.readyState !== client.ws.OPEN) return;
    // Cliente que não consome as mensagens (rede lenta ou de propósito) não pode encher a memória
    if (client.ws.bufferedAmount > MAX_BUFFERED_BYTES) {
      client.ws.terminate();
      return;
    }
    client.ws.send(JSON.stringify(message));
  }

  /** Estado projetado completo para a conexão (entrada na sala e `sync`), sempre enviado. */
  sendState(client: Client, t: 'welcome' | 'state', you?: Extract<ServerMessage, { t: 'welcome' }>['you']): void {
    const view = this.viewOfClient(client);
    if (viewerOf(client).role !== 'gm') client.lastState = JSON.stringify(view);
    const message: ServerMessage =
      t === 'welcome' && you
        ? { t, tableId: this.tableId, you, version: this.version, ...view }
        : { t: 'state', version: this.version, ...view };
    this.send(client, message);
  }

  /**
   * Jogadores recebem o estado projetado; mudanças em sequência viram um envio só, e quem não
   * teve nada alterado na própria visão não recebe nada (ex.: o mestre mexendo em outra cena).
   */
  private schedulePlayerSync(): void {
    if (this.syncTimer || this.closed) return;
    this.syncTimer = setTimeout(() => {
      this.syncTimer = null;
      // Mesma conta em várias abas: projeta uma vez por quem olha (a visão do streamer é uma só)
      const byUser = new Map<string, string>();
      for (const c of this.clients) {
        const viewer = viewerOf(c);
        if (viewer.role === 'gm') continue;
        const key = viewer.userId ?? '';
        let view = byUser.get(key);
        if (view === undefined) {
          view = JSON.stringify(this.viewOfClient(c));
          byUser.set(key, view);
        }
        if (view === c.lastState || c.ws.readyState !== c.ws.OPEN || c.ws.bufferedAmount > MAX_BUFFERED_BYTES) continue;
        c.lastState = view;
        // Monta a mensagem sem serializar o estado de novo
        c.ws.send(`{"t":"state","version":${this.version},${view.slice(1)}`);
      }
    }, PLAYER_SYNC_MS);
  }

  // --- Persistência ----------------------------------------------------------------

  private scheduleSave(): void {
    if (this.saveTimer || this.closed) return;
    this.saveTimer = setTimeout(() => this.flush(), SAVE_DEBOUNCE_MS);
  }

  /** Grava agora o que estiver pendente. */
  flush(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = null;
    if (this.closed) return;
    try {
      const json = JSON.stringify(this.state);
      this.full = Buffer.byteLength(json) > MAX_STATE_BYTES;
      this.store.save(this.tableId, json, this.version);
    } catch (err) {
      this.onError(err);
    }
  }

  /** Fecha a sala. `save: false` quando a mesa foi excluída (não há mais onde gravar). */
  close(save: boolean): void {
    if (save) this.flush();
    this.closed = true;
    if (this.saveTimer) clearTimeout(this.saveTimer);
    if (this.syncTimer) clearTimeout(this.syncTimer);
    if (this.worldTimer) clearTimeout(this.worldTimer);
    if (this.gmWorldTimer) clearTimeout(this.gmWorldTimer);
    if (this.exploreTimer) clearTimeout(this.exploreTimer);
  }
}
