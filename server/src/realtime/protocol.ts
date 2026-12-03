import { z } from 'zod';
import type { Point, Presentation, TableRole, TableState } from '../domain';
import { idSchema as id } from '../lib/ids';
import { COMMAND_TYPES, fxKindSchema, rollConfig } from './command-schemas';
import type { PresencePerson } from './presence';

/**
 * Protocolo da sala da mesa (WebSocket em `/ws/tables/:id`). Mensagens JSON com o campo `t`.
 * Com `?view=streamer` (só o mestre), a conexão é a visão de transmissão: recebe o que os
 * jogadores veem e só pode mandar `sync`.
 *
 * Cliente → servidor
 * - `cmd`   { seq, type, payload }  comando da mesa (o servidor valida, aplica e repassa);
 * - `roll`  { seq, sheetId?, roll, label, icon, studies? }  rolagem feita NO SERVIDOR;
 * - `event` { event }  evento efêmero (ping, efeito, "digitando"): repassado, não salvo;
 * - `sync`  {}  pede o estado completo de novo;
 * - `mic`   { on }  liga/desliga o microfone desta conexão (voz da mesa);
 * - `kick`  { userId }  só o mestre: tira o jogador desta sessão (as conexões dele fecham com
 *   4410 e ele não entra de novo enquanto a sala estiver aberta; continua membro da mesa);
 * - quadro BINÁRIO de voz: `[1][seq u16][opus]` (formato em `utils/voice-frame.ts`), só com o
 *   microfone ligado; qualquer outro binário conta como mensagem inválida.
 *
 * Servidor → cliente
 * - `welcome` { you, version, state, vision }  ao entrar (estado já projetado para quem olha);
 * - `ack`     { seq, version, type, payload }  comando aceito (payload final, carimbado);
 * - `nack`    { seq, reason }  comando recusado (o cliente desfaz a previsão local);
 * - `cmd`     { version, type, payload, by }  comando de outra pessoa (só para o mestre);
 * - `state`   { version, state, vision }  estado projetado (jogadores, quando a visão deles muda; ou após `sync`);
 * - `event`   { event, by }  evento efêmero de outra pessoa (só se ela pode vê-lo);
 * - `world`   {}  o Worldbuild da mesa mudou: o jogador busca de novo o que pode ver (`/tables/:id/lore`);
 * - `presence` { people }  quem está na sala (conta, nome, papel, ping em ms), a todos, quando alguém
 *   entra ou sai e quando o ping de alguém muda (medido a cada 5 s pelo ping/pong do WebSocket);
 * - `voices`  { speakers }  conexões com o microfone ligado ({ voiceId, userId }), a todos, quando muda;
 * - quadro BINÁRIO de voz de outra conta: `[1][voiceId u16][seq u16][opus]`;
 * - `error`   { code, message }  mensagem inválida, limite de taxa…
 *
 * `vision`: polígonos de visão da cena aberta, calculados pelo servidor (jogador com névoa; null
 * para o mestre ou sem névoa). Com névoa, o jogador não recebe as paredes, só as portas vistas.
 *
 * `seq` é o número que o cliente dá a cada envio, para casar `ack`/`nack` com o pedido.
 */

const seq = z.int().min(0).max(2 ** 31 - 1);
const coord = z.number().min(-1e6).max(1e6);
const point = z.strictObject({ x: coord, y: coord });

const eventSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('ping'), sceneId: id, x: coord, y: coord }),
  z.strictObject({
    kind: z.literal('fx'),
    sceneId: id,
    fx: z.strictObject({
      // Só os efeitos que existem: quem recebe monta o desenho a partir deste nome
      kind: fxKindSchema,
      color: z.string().regex(/^#[0-9a-fA-F]{3,8}$/),
      from: point,
      to: point,
      seed: z.number().min(0).max(2 ** 53),
      scale: z.number().positive().max(1000),
      level: z.int().min(0).max(10).optional(),
    }),
  }),
  // "Fulano está digitando" (sem sheetId: no chat) ou "está editando esta ficha"; done = mandou a mensagem
  z.strictObject({ kind: z.literal('typing'), sheetId: z.string().max(80).optional(), done: z.boolean().optional() }),
  // Modo Streamer: o mestre manda a visão do streamer mostrar esta vista (centro e zoom); null = vista geral
  z.strictObject({
    kind: z.literal('streamerView'),
    sceneId: id,
    view: z.strictObject({ x: coord, y: coord, scale: z.number().positive().max(100) }).nullable(),
  }),
  // Modo Streamer: o mestre mostra na transmissão a janela `id` (null = para de mostrar);
  // `sheetId` = a ficha da mesa que ela exibe (a visão do streamer passa a recebê-la inteira)
  z.strictObject({ kind: z.literal('showcase'), id: z.string().min(1).max(200).nullable(), sheetId: z.string().max(80).optional() }),
  // Mostrar aos jogadores: o mestre abre a janela `id` na tela de todos os jogadores (active) ou para;
  // `sheetId` = a ficha da mesa que ela exibe, `part` = só a aba Ficha ou só o Inventário
  z.strictObject({
    kind: z.literal('present'),
    id: z.string().min(1).max(200),
    active: z.boolean(),
    sheetId: z.string().max(80).optional(),
    part: z.enum(['sheet', 'inventory']).optional(),
  }),
]);

export const clientMessage = z.discriminatedUnion('t', [
  z.strictObject({ t: z.literal('cmd'), seq, type: z.enum(COMMAND_TYPES), payload: z.unknown() }),
  z.strictObject({
    t: z.literal('roll'),
    seq,
    sheetId: z.string().max(80).optional(),
    roll: rollConfig,
    label: z.string().max(80),
    icon: z.string().max(40),
    studies: z.array(id).max(10).optional(),
  }),
  z.strictObject({ t: z.literal('event'), event: eventSchema }),
  z.strictObject({ t: z.literal('sync') }),
  z.strictObject({ t: z.literal('mic'), on: z.boolean() }),
  z.strictObject({ t: z.literal('kick'), userId: id }),
]);

export type ClientMessage = z.infer<typeof clientMessage>;
export type TableEvent = z.infer<typeof eventSchema>;
/** Evento do mapa (ping, efeito): sempre de uma cena. */
export type SceneEvent = Exclude<TableEvent, { kind: 'typing' | 'streamerView' | 'showcase' | 'present' }>;
/** Vista que o mestre manda a visão do streamer mostrar: só para as conexões streamer. */
export type StreamerViewEvent = Extract<TableEvent, { kind: 'streamerView' }>;
/** Janela que o mestre mostra na transmissão: às conexões streamer e às do mestre (o botão aceso). */
export type ShowcaseEvent = Extract<TableEvent, { kind: 'showcase' }>;
/** Pedido do mestre para mostrar (ou parar de mostrar) uma janela aos jogadores. */
export type PresentEvent = Extract<TableEvent, { kind: 'present' }>;
/** Do servidor ao mestre e aos jogadores: a lista inteira do que está sendo mostrado agora. */
export interface PresentedEvent {
  kind: 'presented';
  items: Presentation[];
}
/** Aviso de digitação (chat ou ficha): sem cena, repassado por `Room.broadcastTyping`. */
export type TypingEvent = Extract<TableEvent, { kind: 'typing' }>;

export type ServerMessage =
  | {
      t: 'welcome';
      tableId: string;
      /** `streamer`: conexão da visão de transmissão (papel de jogador, só olhar). */
      you: { userId: string; name: string; role: TableRole; streamer?: boolean };
      version: number;
      state: TableState;
      vision: Point[][] | null;
    }
  | { t: 'ack'; seq: number; version: number; type: string; payload: unknown }
  | { t: 'nack'; seq: number; reason: string }
  | { t: 'cmd'; version: number; type: string; payload: unknown; by: string }
  | { t: 'state'; version: number; state: TableState; vision: Point[][] | null }
  | { t: 'event'; event: TableEvent | PresentedEvent; by: string }
  /**
   * O Worldbuild mudou. Jogadores: sem `items` (buscam de novo a Lore projetada). Mestre: quais
   * itens mudaram e a versão nova de cada um (null = excluído); ele busca só os desatualizados.
   */
  | { t: 'world'; items?: { id: string; version: number | null }[] }
  | { t: 'presence'; people: PresencePerson[] }
  | { t: 'voices'; speakers: VoiceSpeaker[] }
  | { t: 'error'; code: string; message: string };

/** Conexão com o microfone ligado: o `voiceId` que vem nos quadros e a conta dona dela. */
export interface VoiceSpeaker {
  voiceId: number;
  userId: string;
}

/** Códigos de fechamento próprios (4000–4999 são livres para a aplicação). */
export const CLOSE = {
  unauthorized: 4401,
  forbidden: 4403,
  tableDeleted: 4404,
  /** O mestre tirou a conta desta sessão (vale até a sala fechar). */
  kicked: 4410,
  policy: 1008,
  tooBig: 1009,
  goingAway: 1001,
} as const;
