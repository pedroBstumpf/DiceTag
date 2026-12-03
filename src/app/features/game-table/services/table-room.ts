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

/** Fechamentos definitivos (não adianta reconectar), com o motivo para a tela. */
const FINAL_CLOSE: Record<number, string> = {
  4401: 'Sua sessão no servidor terminou. Entre de novo em Minhas mesas.',
  4403: 'Você não participa mais desta mesa.',
  4404: 'A mesa foi excluída.',
  4410: 'O Mestre tirou você desta sessão. Você poderá voltar na próxima.',
};
/** Tentativas de reconexão antes de desistir (espera dobra a cada uma: 1 s, 2 s, 4 s…). */
const MAX_RETRIES = 5;
/**
 * Fila de envio acima disto: o quadro de voz não é enviado. Com a rede lenta, voz acumulada só
 * chegaria atrasada; melhor perder um pedaço (e não atrasar os comandos da mesa).
 */
const MAX_VOICE_BUFFERED_BYTES = 32 * 1024;

/**
 * Conexão WebSocket com a sala de uma mesa online (`/ws/tables/:id`, repassado pelo `ng serve`).
 *
 * Só transporte: abre, reconecta se cair (até `MAX_RETRIES` vezes), entrega cada mensagem do
 * servidor ao `onMessage` e numera os envios (`seq`) para casar com `ack`/`nack`. O que fazer com
 * as mensagens é do `TableSessionService`. Sem Angular: o cookie de sessão vai sozinho (mesma origem).
 * Mensagens binárias são os quadros de voz dos outros (`utils/voice-frame.ts`), entregues ao `onVoice`.
 */
export class TableRoom {
  private ws: WebSocket | null = null;
  private seq = 0;
  private retries = 0;
  private retryTimer?: ReturnType<typeof setTimeout>;
  private closed = false;

  constructor(
    private readonly tableId: string,
    private readonly onMessage: (message: RoomMessage) => void,
    private readonly onStatus: (status: RoomStatus, reason?: string) => void,
    private readonly onVoice: (frame: Uint8Array) => void = () => undefined,
    /** Visão do Modo Streamer: entra com `?view=streamer` e só pede o estado (nada mais sai daqui). */
    private readonly streamer = false,
  ) {
    this.open();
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
    clearTimeout(this.retryTimer);
    this.ws?.close(1000);
    this.ws = null;
  }

  // --- Internos ------------------------------------------------------------

  private open(): void {
    this.onStatus('connecting');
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
        this.onStatus('online');
      }
      this.onMessage(message);
    };
    ws.onclose = (event) => {
      if (this.closed || this.ws !== ws) return;
      this.ws = null;
      const final = FINAL_CLOSE[event.code];
      if (final) return this.onStatus('offline', final);
      if (this.retries >= MAX_RETRIES) return this.onStatus('offline', 'Sem conexão com o servidor. Recarregue a página para tentar de novo.');
      this.onStatus('connecting');
      this.retryTimer = setTimeout(() => this.open(), 1000 * 2 ** this.retries++);
    };
  }

  private send(message: { t: string } & Record<string, unknown>): boolean {
    // A visão do streamer só olha: o servidor recusaria, então nem envia
    if (this.streamer && message.t !== 'sync') return false;
    if (this.ws?.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify(message));
    return true;
  }
}
