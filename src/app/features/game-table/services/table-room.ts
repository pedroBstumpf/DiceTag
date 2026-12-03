import { Point } from '../../../core/models/geometry.model';
import { FxKind, RollConfig, TableRole, TableState } from '../../../core/models/table-session.model';
import { TableCommandType } from '../state/commands';
import { Presentation } from '../state/presentation';

/**
 * Uma conta conectada, segundo o servidor (o papel vem da conta: dono = mestre). É o `you` do
 * `welcome` e cada pessoa da lista `presence` (quem está na sala).
 */
export interface RoomIdentity {
  userId: string;
  name: string;
  role: TableRole;
  /** `welcome` da visão do Modo Streamer (papel de jogador, só olhar). */
  streamer?: boolean;
  /** Na `presence`: tempo de ida e volta até o servidor, em ms (sem medida ainda = ausente). */
  ping?: number;
}

/** Vista do mapa mandada pelo mestre à visão do streamer: centro no mundo e zoom. */
export interface StreamerView {
  x: number;
  y: number;
  scale: number;
}

/** Situação da conexão com a sala, mostrada na barra da mesa. */
export type RoomStatus = 'connecting' | 'online' | 'offline';

/**
 * Mensagens do servidor (espelho de `server/src/realtime/protocol.ts`; o front não importa do
 * servidor). `vision`: polígonos de visão do jogador com névoa (null para o mestre ou sem névoa).
 */
export type RoomMessage =
  | { t: 'welcome'; tableId: string; you: RoomIdentity; version: number; state: TableState; vision: Point[][] | null }
  | { t: 'ack'; seq: number; version: number; type: TableCommandType | 'roll'; payload: unknown }
  | { t: 'nack'; seq: number; reason: string }
  | { t: 'cmd'; version: number; type: TableCommandType; payload: unknown; by: string }
  | { t: 'state'; version: number; state: TableState; vision: Point[][] | null }
  | { t: 'event'; event: RoomEvent; by: string }
  /**
   * O Worldbuild mudou. Jogador: sem `items` (busca a Lore de novo). Mestre: os itens que mudaram e
   * a versão nova de cada um (null = excluído); ele busca só os desatualizados.
   */
  | { t: 'world'; items?: { id: string; version: number | null }[] }
  | { t: 'presence'; people: RoomIdentity[] }
  | { t: 'voices'; speakers: VoiceSpeaker[] }
  | { t: 'error'; code: string; message: string };

/** Conexão com o microfone ligado: o número que vem nos quadros de voz e a conta dona dela. */
export interface VoiceSpeaker {
  voiceId: number;
  userId: string;
}

/** Evento efêmero: repassado a quem pode vê-lo, sem ser gravado (espelho de `eventSchema` do servidor). */
export type RoomEvent =
  | { kind: 'ping'; sceneId: string; x: number; y: number }
  | { kind: 'fx'; sceneId: string; fx: { kind: FxKind; color: string; from: Point; to: Point; seed: number; scale: number; level?: number } }
  /** "Fulano está digitando" (sem `sheetId`: no chat) ou "editando esta ficha"; `done`: mandou a mensagem. */
  | { kind: 'typing'; sheetId?: string; done?: boolean }
  /** Modo Streamer: o mestre manda a visão do streamer mostrar esta vista (null = vista geral). */
  | { kind: 'streamerView'; sceneId: string; view: StreamerView | null }
  /**
   * Modo Streamer: janela que o mestre mostra na transmissão (`id` da janela; null = nenhuma) e a
   * ficha da mesa que ela exibe (`sheetId`: a visão do streamer recebe essa ficha inteira).
   */
  | { kind: 'showcase'; id: string | null; sheetId?: string }
  /** Mostrar aos jogadores: o mestre abre (`active`) ou fecha a janela `id` na tela de todos os jogadores. */
  | ({ kind: 'present'; active: boolean } & Presentation)
  /** Do servidor: a lista inteira do que o mestre está mostrando aos jogadores agora. */
  | { kind: 'presented'; items: Presentation[] };

/** Pedido de rolagem: o servidor sorteia, recalcula as tags com a ficha atual e grava no chat. */
export interface RoomRoll {
  sheetId?: string;
  roll: RollConfig;
  label: string;
  icon: string;
  /** Estudos ligados só a esta rolagem (na ação, vêm em `roll.attributes`). */
  studies?: string[];
}

const FINAL_CLOSE_SESSION = 'Sua sessão no servidor terminou. Entre de novo em Minhas mesas.';
/** Fechamentos definitivos (não adianta reconectar), com o motivo para a tela. */
const FINAL_CLOSE: Record<number, string> = {
  4401: FINAL_CLOSE_SESSION,
  4403: 'Você não participa mais desta mesa.',
  4404: 'A mesa foi excluída.',
  4410: 'O Mestre tirou você desta sessão. Você poderá voltar na próxima.',
};
/** Aviso enquanto a conexão não volta (o texto digitado na ficha continua na tela e vai ao reconectar). */
const RECONNECTING = 'Sem conexão com o servidor. Tentando de novo…';
/** Espera máxima entre duas tentativas de reconexão (a espera dobra a cada uma: 1 s, 2 s, 4 s… até aqui). */
const MAX_RETRY_MS = 15_000;
/** Quando a conexão não volta, o porquê, conferido pela API (sessão ou participação acabaram). */
const ACCESS_LOST: Record<number, string> = {
  401: FINAL_CLOSE_SESSION,
  404: 'Você não participa mais desta mesa.',
};
/**
 * Fila de envio acima disto: o quadro de voz não é enviado. Com a rede lenta, voz acumulada só
 * chegaria atrasada; melhor perder um pedaço (e não atrasar os comandos da mesa).
 */
const MAX_VOICE_BUFFERED_BYTES = 32 * 1024;

/**
 * Conexão WebSocket com a sala de uma mesa online (`/ws/tables/:id`, repassado pelo `ng serve`).
 *
 * Só transporte: abre, reconecta se cair, entrega cada mensagem do servidor ao `onMessage` e
 * numera os envios (`seq`) para casar com `ack`/`nack`. O que fazer com as mensagens é do
 * `TableSessionService`. Sem Angular: o cookie de sessão vai sozinho (mesma origem).
 * Mensagens binárias são os quadros de voz dos outros (`utils/voice-frame.ts`), entregues ao `onVoice`.
 *
 * Reconexão: sem limite de tentativas, com espera dobrando até `MAX_RETRY_MS`, e na hora quando a
 * rede volta (`online`) ou a aba volta a ficar visível. Para só quando não adianta: fechamento
 * definitivo do servidor (`FINAL_CLOSE`) ou, depois de uma tentativa que falhou, a API responder
 * que a sessão acabou (401) ou que a conta não participa mais da mesa (404).
 */
export class TableRoom {
  private ws: WebSocket | null = null;
  private seq = 0;
  private retries = 0;
  private retryTimer?: ReturnType<typeof setTimeout>;
  private closed = false;
  /** Recebeu o `welcome` desta conexão (antes disso, o que for enviado se perderia na troca de estado). */
  private welcomed = false;
  /** Rede de volta ou aba visível de novo: tenta já, sem esperar a vez. */
  private readonly retryNow = (): void => {
    if (this.closed || this.ws || document.visibilityState === 'hidden') return;
    clearTimeout(this.retryTimer);
    this.open();
  };

  constructor(
    private readonly tableId: string,
    private readonly onMessage: (message: RoomMessage) => void,
    private readonly onStatus: (status: RoomStatus, reason?: string) => void,
    private readonly onVoice: (frame: Uint8Array) => void = () => undefined,
    /** Visão do Modo Streamer: entra com `?view=streamer` e só pede o estado (nada mais sai daqui). */
    private readonly streamer = false,
  ) {
    window.addEventListener('online', this.retryNow);
    document.addEventListener('visibilitychange', this.retryNow);
    this.open();
  }

  /** Conectada e com o estado inicial recebido: o que for enviado agora chega ao servidor. */
  get ready(): boolean {
    return this.welcomed && this.ws?.readyState === WebSocket.OPEN;
  }

  /** Próximo número de envio. */
  nextSeq(): number {
    return ++this.seq;
  }

  /** Envia um comando da mesa. false = sem conexão agora (a tela recebe o estado de novo ao reconectar). */
  sendCommand(seq: number, type: TableCommandType, payload: unknown): boolean {
    return this.send({ t: 'cmd', seq, type, payload });
  }

  sendRoll(seq: number, roll: RoomRoll): boolean {
    return this.send({ t: 'roll', seq, ...roll });
  }

  sendEvent(event: RoomEvent): boolean {
    return this.send({ t: 'event', event });
  }

  /** Pede o estado completo de novo (ex.: depois de um comando recusado). */
  sync(): void {
    this.send({ t: 'sync' });
  }

  /** Avisa que o microfone desta conexão ligou ou desligou (só então a sala repassa a voz). */
  sendMic(on: boolean): boolean {
    return this.send({ t: 'mic', on });
  }

  /** Só o mestre: tira o jogador desta sessão (o servidor fecha as conexões dele com 4410). */
  kick(userId: string): boolean {
    return this.send({ t: 'kick', userId });
  }

  /** Envia um quadro de voz. Sem conexão ou com a fila de envio cheia, o quadro é descartado. */
  sendVoice(frame: Uint8Array<ArrayBuffer>): boolean {
    const ws = this.ws;
    if (this.streamer || ws?.readyState !== WebSocket.OPEN || ws.bufferedAmount > MAX_VOICE_BUFFERED_BYTES) return false;
    ws.send(frame);
    return true;
  }

  /** Fecha de vez (ao sair da mesa). */
  close(): void {
    this.closed = true;
    this.welcomed = false;
    clearTimeout(this.retryTimer);
    window.removeEventListener('online', this.retryNow);
    document.removeEventListener('visibilitychange', this.retryNow);
    this.ws?.close(1000);
    this.ws = null;
  }

  // --- Internos ------------------------------------------------------------

  private open(): void {
    this.onStatus('connecting', this.reconnecting());
    const scheme = location.protocol === 'https:' ? 'wss' : 'ws';
    const view = this.streamer ? '?view=streamer' : '';
    const ws = new WebSocket(`${scheme}://${location.host}/ws/tables/${encodeURIComponent(this.tableId)}${view}`);
    this.ws = ws;
    ws.binaryType = 'arraybuffer';
    ws.onmessage = (event) => {
      // Binário = quadro de voz de outra pessoa
      if (event.data instanceof ArrayBuffer) {
        this.onVoice(new Uint8Array(event.data));
        return;
      }
      let message: RoomMessage;
      try {
        message = JSON.parse(String(event.data)) as RoomMessage;
      } catch {
        return;
      }
      if (message.t === 'welcome') {
        this.retries = 0;
        this.welcomed = true;
        this.onStatus('online');
      }
      this.onMessage(message);
    };
    ws.onclose = (event) => {
      if (this.closed || this.ws !== ws) return;
      this.ws = null;
      this.welcomed = false;
      const final = FINAL_CLOSE[event.code];
      if (final) return this.stop(final);
      // A primeira queda tenta de novo logo; se a tentativa também falhou, vale conferir se ainda adianta
      if (this.retries === 0) return this.scheduleRetry();
      void this.checkAccess().then((lost) => {
        if (this.closed || this.ws) return;
        if (lost) this.stop(lost);
        else this.scheduleRetry();
      });
    };
  }

  /** Próxima tentativa, com a espera dobrando até o teto. */
  private scheduleRetry(): void {
    const wait = Math.min(1000 * 2 ** this.retries++, MAX_RETRY_MS);
    this.onStatus('connecting', this.reconnecting());
    clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => this.open(), wait);
  }

  /**
   * A conexão não volta: a API diz se a sessão acabou (401) ou se a conta saiu da mesa (404). Sem
   * resposta (servidor reiniciando, rede fora) ou qualquer outra, continua tentando (null).
   */
  private async checkAccess(): Promise<string | null> {
    try {
      const res = await fetch(`/api/tables/${encodeURIComponent(this.tableId)}`, { credentials: 'same-origin' });
      return ACCESS_LOST[res.status] ?? null;
    } catch {
      return null;
    }
  }

  /**
   * Motivo mostrado enquanto reconecta, depois da segunda falha seguida (uma queda curta passa sem
   * aviso). O mesmo texto em todas as tentativas: a tela avisa uma vez só.
   */
  private reconnecting(): string | undefined {
    return this.retries > 1 ? RECONNECTING : undefined;
  }

  /** Para de tentar: a tela mostra o motivo. */
  private stop(reason: string): void {
    this.closed = true;
    clearTimeout(this.retryTimer);
    window.removeEventListener('online', this.retryNow);
    document.removeEventListener('visibilitychange', this.retryNow);
    this.onStatus('offline', reason);
  }

  private send(message: { t: string } & Record<string, unknown>): boolean {
    // A visão do streamer só olha: o servidor recusaria, então nem envia
    if (this.streamer && message.t !== 'sync') return false;
    if (this.ws?.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify(message));
    return true;
  }
}
