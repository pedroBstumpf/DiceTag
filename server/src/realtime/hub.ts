import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import type { FastifyBaseLogger } from 'fastify';
import { WebSocketServer, type RawData } from 'ws';
import type { AppContext } from '../context';
import { parseClientFrame, type TableCommand, type TableState, type TokenSettings, type Viewer, type WorldItem } from '../domain';
import { audit } from '../lib/audit';
import { clientIp } from '../lib/client-ip';
import { newId, isSafeId } from '../lib/ids';
import { TokenBucket, WindowLimiter } from '../lib/limiter';
import { parseJsonSafely, unsafeJsonReason } from '../lib/safe-json';
import { readCookie, sessionCookieName } from '../security/cookie';
import { isAllowedOrigin } from '../security/origin';
import { MAX_MESSAGE_BYTES, budgetOf } from './budgets';
import type { RuleContext } from './command-rules';
import { presenceOf } from './presence';
import { CLOSE, clientMessage, type ClientMessage } from './protocol';
import { Room, type Client, type ClientView } from './room';
import { cryptoRandom, performRoll } from './rolls';
import { WorldView } from './world';
import type { WorldChange } from './world-change';

/** Intervalo do ping de verificação (conexões mortas caem em até 2 intervalos). */
const HEARTBEAT_MS = 30_000;
/** Intervalo da medida do ping de cada conexão (lista de quem está na mesa). */
const LATENCY_MS = 5_000;
const MAX_SOCKETS_PER_USER = 8;
const MAX_SOCKETS_PER_ROOM = 80;
/** Mensagens inválidas ou acima do limite toleradas de uma vez; o crédito volta 1 a cada 3 s. */
const MAX_INVALID = 20;
const INVALID_REFILL_PER_SECOND = 1 / 3;
/** Autor dos comandos que o próprio servidor aplica (aparece no `by` das mensagens ao mestre). */
const SERVER_AUTHOR = 'servidor';
/**
 * Voz: um quadro a cada 20 ms = 50 por segundo; a folga e a rajada cobrem a variação do
 * navegador (o codificador às vezes entrega dois de uma vez). Acima disso, é abuso.
 */
const VOICE_FRAMES_PER_SECOND = 60;
const VOICE_FRAMES_BURST = 120;
const WS_PATH = /^\/ws\/tables\/([A-Za-z0-9_-]{1,64})$/;

/**
 * Servidor WebSocket das mesas (biblioteca `ws`), acoplado ao servidor HTTP do Fastify.
 *
 * Antes de aceitar a conexão (no "upgrade" HTTP), recusa sem abrir o socket se:
 * - o caminho não é `/ws/tables/<id>`;
 * - a origem não está em ALLOWED_ORIGINS (CSWSH: outro site abrindo o socket com o cookie da vítima);
 * - passou do limite de tentativas por IP;
 * - não há sessão válida (cookie) ou a conta não é membro da mesa;
 * - a conta ou a sala já têm conexões demais.
 *
 * Depois de aberta: mensagens de texto em JSON seguro e validado, cada tipo com o próprio limite
 * de tamanho (`budgets.ts`; teto de 512 KB); binário só no formato fixo do quadro de voz (até
 * ~1 KB, balde de taxa próprio); limite de taxa por conexão; ping a cada 30 s
 * (conexão morta cai); a cada ping, confere de novo se a sessão e a participação na mesa
 * continuam válidas (logout ou expulsão derrubam a conexão).
 * Sem compressão (`perMessageDeflate: false`): evita "bombas" de descompressão e custo de CPU.
 */
export class RealtimeHub {
  private readonly wss = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_MESSAGE_BYTES,
    perMessageDeflate: false,
    clientTracking: false,
  });
  private readonly rooms = new Map<string, Room>();
  private readonly socketsByUser = new Map<string, number>();
  private readonly upgradesByIp = new WindowLimiter(30, 60_000);
  private heartbeat: NodeJS.Timeout | null = null;
  private latency: NodeJS.Timeout | null = null;

  constructor(
    private readonly ctx: AppContext,
    private readonly log: FastifyBaseLogger,
  ) {}

  /** Liga o WebSocket ao servidor HTTP. */
  attach(server: Server): void {
    server.on('upgrade', (req, socket, head) => this.handleUpgrade(req, socket, head));
    this.heartbeat = setInterval(() => this.checkConnections(), HEARTBEAT_MS);
    this.heartbeat.unref();
    this.latency = setInterval(() => this.measureLatency(), LATENCY_MS);
    this.latency.unref();
  }

  // --- Abertura da conexão ---------------------------------------------------------

  private handleUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer): void {
    socket.on('error', () => socket.destroy());
    const ip = this.ipOf(req);
    const reject = (status: number, text: string) => {
      audit(this.log, 'ws.recusado', { status, ip });
      socket.end(`HTTP/1.1 ${status} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
    };
    const url = new URL(req.url ?? '/', 'http://localhost');
    const tableId = WS_PATH.exec(url.pathname)?.[1];
    // Visão do Modo Streamer: só olhar, e só o mestre da mesa abre
    const streamer = url.searchParams.get('view') === 'streamer';
    if (!tableId || !isSafeId(tableId)) return reject(404, 'Not Found');
    if (!isAllowedOrigin(req.headers, this.ctx.config.allowedOrigins)) return reject(403, 'Forbidden');
    if (this.ctx.config.RATE_LIMIT && !this.upgradesByIp.hit(ip)) return reject(429, 'Too Many Requests');

    const session = this.ctx.auth.resolve(readCookie(req.headers.cookie, sessionCookieName(this.ctx.config)));
    if (!session) return reject(401, 'Unauthorized');
    const table = this.ctx.tables.findForMember(tableId, session.user.id);
    // Mesa de outra pessoa ou inexistente: mesma resposta (não revela que a mesa existe)
    if (!table) return reject(404, 'Not Found');
    const { role } = table;
    if (streamer && role !== 'gm') return reject(403, 'Forbidden');
    if ((this.socketsByUser.get(session.user.id) ?? 0) >= MAX_SOCKETS_PER_USER) return reject(429, 'Too Many Requests');
    if ((this.rooms.get(tableId)?.clients.size ?? 0) >= MAX_SOCKETS_PER_ROOM) return reject(503, 'Service Unavailable');

    this.wss.handleUpgrade(req, socket, head, (ws) => {
      // Tirado desta sessão pelo mestre: abre e fecha na hora, com o motivo (a tela não fica tentando de novo)
      if (this.rooms.get(tableId)?.isKicked(session.user.id)) {
        ws.close(CLOSE.kicked, 'O mestre tirou você desta sessão.');
        return;
      }
      const client: Client = {
        ws,
        userId: session.user.id,
        userName: session.user.name,
        role,
        tokenHash: session.tokenHash,
        ip,
        messages: new TokenBucket(20, 60),
        events: new TokenBucket(5, 15),
        alive: true,
        invalid: new TokenBucket(INVALID_REFILL_PER_SECOND, MAX_INVALID),
        voice: new TokenBucket(VOICE_FRAMES_PER_SECOND, VOICE_FRAMES_BURST),
        voiceId: 0,
        mic: false,
        streamer,
      };
      this.join(tableId, table.worldId, client);
    });
  }

  private join(tableId: string, worldId: string, client: Client): void {
    const room = this.roomOf(tableId, worldId);
    client.voiceId = room.nextVoiceId();
    room.clients.add(client);
    this.socketsByUser.set(client.userId, (this.socketsByUser.get(client.userId) ?? 0) + 1);
    const { ws } = client;
    ws.on('pong', (data) => this.onPong(client, data));
    ws.on('message', (data, isBinary) => this.handleMessage(room, client, data, isBinary));
    ws.on('close', () => this.leave(room, client));
    ws.on('error', (err) => this.log.warn({ err: err.message, tableId }, 'erro no WebSocket'));
    // A visão do streamer entra como jogador (a tela dela é a dos jogadores)
    const you = client.streamer
      ? { userId: client.userId, name: client.userName, role: 'player' as const, streamer: true }
      : { userId: client.userId, name: client.userName, role: client.role };
    room.sendState(client, 'welcome', you);
    room.broadcastPresence();
    // Primeira medida do ping já ao entrar (aparece na próxima rodada, sem esperar uma inteira)
    if (!client.streamer) {
      client.pingSentAt = Date.now();
      ws.ping(String(client.pingSentAt));
    }
    // Quem entra precisa saber quem já está falando (os outros não mudam: só o novo recebe)
    room.send(client, { t: 'voices', speakers: room.speakers() });
    // E o que o mestre está mostrando na transmissão (o welcome da visão do streamer já trouxe a ficha)
    room.sendShowcase(client);
    this.log.info({ tableId, userId: client.userId, role: client.role, streamer: client.streamer }, 'entrou na mesa');
  }

  private leave(room: Room, client: Client): void {
    if (!room.clients.delete(client)) return;
    const count = (this.socketsByUser.get(client.userId) ?? 1) - 1;
    if (count > 0) this.socketsByUser.set(client.userId, count);
    else this.socketsByUser.delete(client.userId);
    // Quem ficou vê a lista nova (a mesma conta com outra aba aberta continua nela)
    if (room.clients.size) {
      room.broadcastPresence();
      if (client.mic) room.broadcastVoices();
    }
    // Último a sair: grava e libera a memória da sala
    else {
      // Mesa vazia: a música não fica "tocando" até a próxima sessão
      room.apply({ type: 'stopAllSounds', payload: {} }, SERVER_AUTHOR);
      room.close(true);
      if (this.rooms.get(room.tableId) === room) this.rooms.delete(room.tableId);
    }
  }

  // --- Mensagens -------------------------------------------------------------------

  private handleMessage(room: Room, client: Client, data: RawData, isBinary: boolean): void {
    if (isBinary) return this.handleVoice(room, client, data);
    if (!client.messages.take()) return this.strike(room, client, 'rate', 'Mensagens demais. Aguarde um pouco.');

    const text = data.toString();
    let raw: unknown;
    try {
      raw = parseJsonSafely(text);
    } catch {
      return this.strike(room, client, 'invalid', 'Mensagem inválida.');
    }
    const unsafe = unsafeJsonReason(raw);
    if (unsafe) return this.strike(room, client, 'invalid', `Mensagem recusada: ${unsafe}.`);
    const parsed = clientMessage.safeParse(raw);
    if (!parsed.success) return this.strike(room, client, 'invalid', 'Formato de mensagem desconhecido.');
    // Cada tipo de mensagem tem o próprio limite de tamanho, bem abaixo do teto do transporte
    if (Buffer.byteLength(text) > budgetOf(parsed.data)) return this.strike(room, client, 'too_big', 'Mensagem grande demais para este comando.');

    try {
      this.dispatch(room, client, parsed.data);
    } catch (err) {
      // Nunca derruba o servidor por causa de uma mensagem; o detalhe fica só no log
      this.log.error({ err, tableId: room.tableId }, 'erro ao processar mensagem');
      room.send(client, { t: 'error', code: 'internal', message: 'Erro interno.' });
    }
  }

  private dispatch(room: Room, client: Client, msg: ClientMessage): void {
    // Visão do streamer: só olha (pode pedir o estado de novo)
    if (client.streamer && msg.t !== 'sync') return room.send(client, { t: 'error', code: 'readonly', message: 'A visão do streamer só olha.' });
    switch (msg.t) {
      case 'cmd':
        return room.handleCommand(client, msg.seq, msg.type, msg.payload);
      case 'roll': {
        const viewer = { role: client.role, userId: client.userId };
        const result = performRoll(room.snapshot.state, msg, viewer, client.userName, Date.now(), newId(), cryptoRandom, room.world);
        if (!result.ok) return room.send(client, { t: 'nack', seq: msg.seq, reason: result.reason });
        for (const command of result.commands) room.apply(command, client.userId);
        if (result.world) this.saveWorldNpc(room, result.world.item, result.world.token);
        return room.send(client, { t: 'ack', seq: msg.seq, version: room.snapshot.version, type: 'roll', payload: result.message });
      }
      case 'event':
        if (!client.events.take()) return room.send(client, { t: 'error', code: 'rate', message: 'Eventos demais.' });
        // "Digitando" (chat ou ficha) não é de uma cena: a sala confere quem pode recebê-lo
        if (msg.event.kind === 'typing') return room.broadcastTyping(msg.event, client);
        // Vista para a transmissão: só o mestre manda, só a visão do streamer recebe
        if (msg.event.kind === 'streamerView') return client.role === 'gm' ? room.broadcastStreamerView(msg.event, client) : undefined;
        // Janela mostrada na transmissão: só o mestre escolhe
        if (msg.event.kind === 'showcase') return client.role === 'gm' ? room.setShowcase(msg.event, client) : undefined;
        // Janela mostrada aos jogadores: só o mestre escolhe
        if (msg.event.kind === 'present') return client.role === 'gm' ? room.setPresented(msg.event, client) : undefined;
        // Jogador só envia eventos na cena aberta (é a única que ele vê)
        if (client.role !== 'gm' && msg.event.sceneId !== room.snapshot.state.activeSceneId) return;
        return room.broadcastEvent(msg.event, client);
      case 'sync':
        return room.sendState(client, 'state');
      case 'mic':
        return room.setMic(client, msg.on);
      case 'kick':
        return this.kickFromSession(room, client, msg.userId);
    }
  }

  /** O mestre tira um jogador desta sessão (ele continua membro da mesa para a próxima). */
  private kickFromSession(room: Room, client: Client, userId: string): void {
    if (client.role !== 'gm') return room.send(client, { t: 'error', code: 'forbidden', message: 'Só o mestre tira alguém da sessão.' });
    if (userId === client.userId || !room.kick(userId)) return room.send(client, { t: 'error', code: 'kick', message: 'Essa pessoa não está na sessão.' });
    audit(this.log, 'ws.expulso_da_sessao', { userId: client.userId, tableId: room.tableId, alvo: userId });
  }

  /**
   * Mensagem binária: só o quadro de voz (`utils/voice-frame.ts`) é aceito. Formato errado ou
   * acima da taxa contam como mensagem inválida (muitas fecham a conexão). Sem o microfone
   * anunciado, o quadro é ignorado em silêncio (pode ser o último enviado antes de desligar).
   * O conteúdo não é lido, gravado nem registrado: só repassado a quem está na sala.
   */
  private handleVoice(room: Room, client: Client, data: RawData): void {
    // A visão do streamer não fala
    if (client.streamer) return;
    if (!client.voice.take()) return this.strike(room, client, 'rate', 'Voz demais. Aguarde um pouco.');
    const bytes = Array.isArray(data) ? Buffer.concat(data) : Buffer.isBuffer(data) ? data : Buffer.from(data);
    const frame = parseClientFrame(bytes);
    if (!frame) return this.strike(room, client, 'invalid', 'Mensagem binária desconhecida.');
    room.relayVoice(client, frame);
  }

  /**
   * Grava o token de um NPC do bestiário (gasto de Mana numa rolagem pela ficha base). Parte do
   * item atual do banco (não do cache da sala) para não desfazer outra gravação.
   */
  private saveWorldNpc(room: Room, item: WorldItem, token: TokenSettings): void {
    const table = this.ctx.tables.find(room.tableId);
    if (!table) return;
    const before = (this.ctx.worlds.findItem(room.worldId, item.id) as WorldItem | null) ?? item;
    const after = { ...before, token };
    this.ctx.worlds.upsertItem(room.worldId, table.ownerId, item.id, JSON.stringify(after), Date.now());
    const version = this.ctx.worlds.findItemVersioned(room.worldId, item.id)?.version ?? null;
    this.worldChanged(room.worldId, [{ id: item.id, version, before, after }]);
  }

  private strike(room: Room, client: Client, code: string, message: string): void {
    audit(this.log, 'ws.mensagem_invalida', { userId: client.userId, tableId: room.tableId, motivo: code, ip: client.ip });
    room.send(client, { t: 'error', code, message });
    // O contador decai com o tempo (não zera com uma mensagem válida): intercalar não engana o limite
    if (!client.invalid.take()) client.ws.close(CLOSE.policy, 'Mensagens inválidas demais.');
  }

  // --- Verificação periódica --------------------------------------------------------

  /** Ping nas conexões; derruba as mortas e as de sessões encerradas ou contas expulsas. */
  private checkConnections(): void {
    for (const room of this.rooms.values()) {
      for (const client of room.clients) {
        if (!client.alive) {
          client.ws.terminate();
          continue;
        }
        if (!this.ctx.auth.stillValid(client.tokenHash)) {
          client.ws.close(CLOSE.unauthorized, 'Sessão encerrada.');
          continue;
        }
        if (this.ctx.tables.roleOf(room.tableId, client.userId) !== client.role) {
          client.ws.close(CLOSE.forbidden, 'Você não participa mais desta mesa.');
          continue;
        }
        client.alive = false;
        client.ws.ping();
      }
    }
  }

  // --- Ping (qualidade da conexão) ------------------------------------------------------

  /**
   * Mede o ping de cada conexão: manda um ping do WebSocket com o horário e espera o pong (o
   * navegador responde sozinho, com o mesmo conteúdo). Depois, reenvia a lista de quem está na
   * mesa se as medidas da rodada anterior a mudaram (o ping vai arredondado: rede estável quase
   * não gera mensagens). Sem resposta em uma rodada inteira, o ping passa a ser o tempo esperado.
   */
  private measureLatency(): void {
    const now = Date.now();
    for (const room of this.rooms.values()) {
      for (const client of room.clients) {
        if (client.streamer || client.ws.readyState !== client.ws.OPEN) continue;
        // Sem resposta desde a rodada anterior: o ping é pelo menos o tempo que já passou
        if (client.pingSentAt !== undefined) client.ping = Math.max(client.ping ?? 0, now - client.pingSentAt);
        client.pingSentAt = now;
        client.ws.ping(String(now));
      }
      room.refreshPresence();
    }
  }

  /** Pong: a conexão está viva; se devolveu o horário do último ping de medida, guarda o ping. */
  private onPong(client: Client, data: Buffer): void {
    client.alive = true;
    const sent = client.pingSentAt;
    if (sent === undefined || data.toString() !== String(sent)) return;
    client.pingSentAt = undefined;
    client.ping = Date.now() - sent;
  }

  // --- Usado pelas rotas HTTP ---------------------------------------------------------

  /** Estado da mesa projetado para a conta: o da sala aberta ou, com ela fechada, o salvo. */
  viewOf(tableId: string, worldId: string, viewer: Viewer): ClientView {
    return (this.rooms.get(tableId) ?? this.createRoom(tableId, worldId)).viewFor(viewer);
  }

  /** Estado que a conta recebe na mesa (com as fichas mostradas a ela): base dos arquivos que ela pode baixar. */
  stateSeenBy(tableId: string, worldId: string, viewer: Viewer): TableState {
    return (this.rooms.get(tableId) ?? this.createRoom(tableId, worldId)).stateSeenBy(viewer);
  }

  /** Regras de uma conta na mesa, com o estado da sala aberta ou, com ela fechada, o salvo. */
  ruleContextOf(tableId: string, worldId: string, viewer: Viewer & { userId: string }, userName: string): RuleContext {
    return (this.rooms.get(tableId) ?? this.createRoom(tableId, worldId)).ruleContext(viewer, userName);
  }

  /** Itens do Worldbuild de um mundo mudaram: as salas das mesas dele releem e avisam quem precisa. */
  worldChanged(worldId: string, changes: readonly WorldChange[]): void {
    for (const room of this.rooms.values()) if (room.worldId === worldId) room.worldChanged(changes);
  }

  /**
   * Comandos do próprio servidor numa mesa, aberta ou não (ex.: tirar as fichas de uma conta
   * excluída): aplicados com as funções de sempre, avisados a quem está na sala e gravados na hora.
   */
  applyServerCommands(tableId: string, worldId: string, build: (state: TableState) => TableCommand[]): void {
    const open = this.rooms.get(tableId);
    const room = open ?? this.createRoom(tableId, worldId);
    for (const command of build(room.snapshot.state)) room.apply(command, SERVER_AUTHOR);
    if (open) room.flush();
    else room.close(true);
  }

  /** A sessão foi encerrada (logout): as conexões abertas com ela caem na hora. */
  sessionEnded(tokenHash: string): void {
    this.closeWhere((c) => c.tokenHash === tokenHash);
  }

  /** Todas as sessões da conta foram encerradas (troca de senha, sair de todos, conta excluída). */
  userSessionsEnded(userId: string): void {
    this.closeWhere((c) => c.userId === userId);
  }

  private closeWhere(match: (client: Client) => boolean): void {
    for (const room of this.rooms.values()) {
      for (const client of room.clients) if (match(client)) client.ws.close(CLOSE.unauthorized, 'Sessão encerrada.');
    }
  }

  /** Expulsa a conta da sala (saiu ou foi removida da mesa). */
  kick(tableId: string, userId: string): void {
    for (const client of this.rooms.get(tableId)?.clients ?? []) {
      if (client.userId === userId) client.ws.close(CLOSE.forbidden, 'Você não participa mais desta mesa.');
    }
  }

  /** Quantas contas diferentes estão conectadas à sala agora (0 = sala fechada). */
  presence(tableId: string): number {
    return presenceOf(this.rooms.get(tableId)?.clients ?? []).length;
  }

  /** Estado das salas abertas (ainda não gravado, às vezes): a limpeza dos arquivos sem uso confere também. */
  openStates(): TableState[] {
    return [...this.rooms.values()].map((room) => room.snapshot.state);
  }

  /** A sala está aberta (na memória, com estado próprio): gravar direto no banco seria sobrescrito. */
  isOpen(tableId: string): boolean {
    return this.rooms.has(tableId);
  }

  /** A mesa foi excluída: fecha as conexões sem gravar. */
  closeRoom(tableId: string): void {
    const room = this.rooms.get(tableId);
    if (!room) return;
    room.close(false);
    this.rooms.delete(tableId);
    for (const client of room.clients) client.ws.close(CLOSE.tableDeleted, 'A mesa foi excluída.');
  }

  /** Desligamento do servidor: grava todas as salas e fecha as conexões. */
  shutdown(): void {
    if (this.heartbeat) clearInterval(this.heartbeat);
    if (this.latency) clearInterval(this.latency);
    const clients = [...this.rooms.values()].flatMap((room) => {
      room.close(true);
      return [...room.clients];
    });
    for (const client of clients) client.ws.close(CLOSE.goingAway, 'Servidor reiniciando.');
    // Quem não responder ao fechamento em 2 s é derrubado
    setTimeout(() => clients.forEach((c) => c.ws.terminate()), 2000).unref();
    this.rooms.clear();
    this.wss.close();
  }

  // --- Auxiliares -----------------------------------------------------------------------

  private get store() {
    return {
      load: (tableId: string) => this.ctx.tables.loadState(tableId),
      save: (tableId: string, json: string, version: number) => this.ctx.tables.saveState(tableId, json, version, Date.now()),
    };
  }

  private roomOf(tableId: string, worldId: string): Room {
    let room = this.rooms.get(tableId);
    if (!room) {
      room = this.createRoom(tableId, worldId);
      this.rooms.set(tableId, room);
    }
    return room;
  }

  /** Sala com o estado salvo e o mundo da mesa (só passa a valer quando registrada em `rooms`). */
  private createRoom(tableId: string, worldId: string): Room {
    return new Room(tableId, worldId, {
      store: this.store,
      world: new WorldView((itemId) => this.ctx.worlds.findItem(worldId, itemId) as WorldItem | null),
      onError: (err) => this.log.error({ err, tableId }, 'erro ao gravar a mesa'),
      onDenied: (client, type, reason) => audit(this.log, 'ws.comando_negado', { userId: client.userId, tableId, comando: type, motivo: reason }),
    });
  }

  /** IP de quem conecta (atrás dos proxies confiáveis, o cliente que eles registraram). */
  private ipOf(req: IncomingMessage): string {
    return clientIp(req.socket.remoteAddress, req.headers['x-forwarded-for'], this.ctx.config.trustedProxies);
  }

}

