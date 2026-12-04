import { TableState } from '../../../core/models/table-session.model';
import { TableCommand, applyCommand } from './commands';
import { FieldsAndLists, composeFieldPatches, hasListPatches } from '../../../core/utils/sheet-lists';

/**
 * Reconciliação do cliente na mesa online (SPEC.md §1, item 4) — funções puras.
 *
 * - `confirmed`: o último estado que o servidor confirmou (por `ack`, `cmd` ou `state`);
 * - `pending`: comandos desta conta já aplicados na tela, ainda sem resposta do servidor;
 * - `view`: o que a tela mostra = `confirmed` + `pending` reaplicados, na ordem.
 *
 * Comando de outra pessoa entra no confirmado e os pendentes são reaplicados por cima;
 * comando recusado (`nack`) simplesmente sai da lista, e a tela volta ao que o servidor tem.
 */
export interface SyncState {
  confirmed: TableState;
  pending: readonly PendingCommand[];
  view: TableState;
  /** Versão do servidor do estado confirmado. */
  version: number;
}

/** Comando enviado e ainda não respondido; `seq` casa o `ack`/`nack` com o envio. */
export interface PendingCommand {
  seq: number;
  command: TableCommand;
}

/** Começa (ou recomeça, após reconectar) pelo estado que o servidor mandou. */
export function startSync(state: TableState, version: number): SyncState {
  return { confirmed: state, pending: [], view: state, version };
}

/** Comando desta conta: aparece na tela já e fica pendente. Sem efeito = nada muda (nem é enviado). */
export function localCommand(sync: SyncState, seq: number, command: TableCommand): SyncState {
  const view = applyCommand(sync.view, command);
  if (view === sync.view) return sync;
  return { ...sync, view, pending: [...sync.pending, { seq, command }] };
}

/**
 * `ack`: o servidor aceitou o comando `seq`. Vale o payload final dele (o servidor pode carimbar
 * campos, como autor e horário no chat), aplicado sobre o confirmado.
 */
export function ackCommand(sync: SyncState, seq: number, final: TableCommand, version: number): SyncState {
  const pending = sync.pending.filter((p) => p.seq !== seq);
  if (pending.length === sync.pending.length) return sync;
  const confirmed = applyCommand(sync.confirmed, final);
  return withView({ ...sync, confirmed, pending, version: Math.max(sync.version, version) });
}

/** `nack`: o servidor recusou o comando `seq`; ele sai da tela. */
export function rejectCommand(sync: SyncState, seq: number): SyncState {
  const pending = sync.pending.filter((p) => p.seq !== seq);
  if (pending.length === sync.pending.length) return sync;
  return withView({ ...sync, pending });
}

/** Comando de outra pessoa (ou do próprio servidor, como o resultado de uma rolagem). */
export function remoteCommand(sync: SyncState, command: TableCommand, version: number): SyncState {
  const confirmed = applyCommand(sync.confirmed, command);
  return withView({ ...sync, confirmed, version: Math.max(sync.version, version) });
}

/** Estado completo (projeção do jogador ou resposta a `sync`): substitui o confirmado. */
export function replaceState(sync: SyncState, state: TableState, version: number): SyncState {
  return withView({ ...sync, confirmed: state, version });
}

// --- Rajadas (arrastar, WASD, memória da névoa, digitação na ficha) --------

/**
 * Campos da ficha editados digitando (cada tecla vira um `patchSheet` com o item alterado da
 * lista: uma relação, um tema, um estudo, uma página de anotações).
 */
const TYPED_SHEET_FIELDS: ReadonlySet<string> = new Set(['relations', 'themes', 'studies', 'notes']);
/** O mesmo na guilda: relações, temas, pesquisas, anotações e os cargos/legendas da hierarquia. */
const TYPED_GUILD_FIELDS: ReadonlySet<string> = new Set(['relations', 'themes', 'researches', 'notes', 'hierarchy']);

/** Comando de ficha (personagem, NPC ou guilda) por campo. */
type SheetFieldsCommand = Extract<TableCommand, { type: 'patchSheet' | 'patchGuild' }>;

/**
 * É digitação na ficha (ou na guilda)? Um `patchSheet`/`patchGuild` só com campos de texto, inteiros
 * ou por item (sem barras de status). Vai ao servidor depois de uma pausa na digitação, não a cada
 * tecla: a tela de quem digita muda na hora; a dos outros, quando a pessoa para (ou sai do campo ou da mesa).
 */
export function isSheetTyping(command: TableCommand): command is SheetFieldsCommand {
  if (command.type === 'patchGuild') return typedFields(fieldsOf(command), TYPED_GUILD_FIELDS);
  if (command.type !== 'patchSheet' || command.payload.bars) return false;
  return typedFields(fieldsOf(command), TYPED_SHEET_FIELDS);
}

/** Campos que o comando de ficha toca: os inteiros e os das listas por item, sem repetir. */
function fieldsOf(command: SheetFieldsCommand): string[] {
  return [...new Set([...Object.keys(command.payload.patch), ...Object.keys(command.payload.lists ?? {})])];
}

function typedFields(fields: readonly string[], allowed: ReadonlySet<string>): boolean {
  return fields.length > 0 && fields.every((f) => allowed.has(f));
}

/**
 * Comandos de valor absoluto que chegam em rajada (um por quadro ou por tecla) e podem ir ao
 * servidor agrupados: só o último valor importa. Mesma chave = mesma rajada; null = enviar na hora.
 */
export function burstKey(command: TableCommand): string | null {
  if (isSheetTyping(command)) {
    const fields = fieldsOf(command).sort().join(',');
    return command.type === 'patchGuild' ? `guild:${command.payload.entryId}:${fields}` : `sheet:${command.payload.sheetId}:${fields}`;
  }
  switch (command.type) {
    case 'moveToken':
    case 'moveTokens':
      return 'move';
    case 'setExplored':
      return `explored:${command.payload.sceneId}`;
    // Controle deslizante: um comando por movimento estouraria o limite de mensagens do servidor
    case 'setSoundMaster':
      return 'soundMaster';
    case 'updateEntry': {
      const fields = Object.keys(command.payload.patch);
      return fields.length === 1 && fields[0] === 'volume' ? `volume:${command.payload.entryId}` : null;
    }
    default:
      return null;
  }
}

/**
 * Junta uma rajada num comando só: movimentos viram um `moveTokens` com a última posição de cada
 * token; digitação na ficha com listas por item junta as diferenças (cada página ou item editado
 * no meio da rajada continua no comando). Valores absolutos: fica o último.
 */
export function mergeBurst(commands: readonly TableCommand[]): TableCommand {
  const last = commands[commands.length - 1];
  if (isSheetTyping(last)) return mergeSheetTyping(commands, last);
  if (last.type !== 'moveToken' && last.type !== 'moveTokens') return last;
  const moves = new Map<string, { placementId: string; x: number; y: number }>();
  for (const c of commands) {
    const list = c.type === 'moveToken' ? [c.payload] : c.type === 'moveTokens' ? c.payload.moves : [];
    for (const m of list) {
      moves.delete(m.placementId);
      moves.set(m.placementId, { placementId: m.placementId, x: m.x, y: m.y });
    }
  }
  return { type: 'moveTokens', payload: { moves: [...moves.values()] } };
}

/**
 * Rajada de digitação na ficha: as diferenças por item somadas, na ordem (`composeFieldPatches`).
 * Só com campos inteiros, o último comando já tem o valor final de tudo.
 */
function mergeSheetTyping(commands: readonly TableCommand[], last: SheetFieldsCommand): TableCommand {
  const typing = commands.filter(isSheetTyping);
  if (!typing.some((c) => hasListPatches(c.payload.lists))) return last;
  let merged: FieldsAndLists = { patch: {} };
  for (const c of typing) merged = composeFieldPatches(merged, c.payload);
  const { lists: _lists, ...rest } = last.payload;
  return { type: last.type, payload: { ...rest, patch: merged.patch, ...(merged.lists && { lists: merged.lists }) } } as TableCommand;
}

/**
 * Troca os pendentes da rajada (`seqs`) pelo comando agrupado `seq`, na posição do último deles
 * (os valores são absolutos: aplicar só o último dá a mesma tela).
 */
export function squashPending(sync: SyncState, seqs: readonly number[], seq: number, command: TableCommand): SyncState {
  const squashed = new Set(seqs);
  let lastIndex = -1;
  sync.pending.forEach((p, i) => {
    if (squashed.has(p.seq)) lastIndex = i;
  });
  if (lastIndex < 0) return sync;
  const pending = sync.pending.flatMap((p, i) => (i === lastIndex ? [{ seq, command }] : squashed.has(p.seq) ? [] : [p]));
  return withView({ ...sync, pending });
}

// --- Reconexão ---------------------------------------------------------------

/**
 * Depois de uma queda, o `welcome` traz o estado do servidor e os pendentes desta tela somem. O que
 * pode voltar com segurança são os valores absolutos em rajada (digitação na ficha, mover tokens,
 * volume): reenviar o último valor dá o mesmo resultado mesmo que o servidor já o tenha aplicado
 * (as diferenças por item da ficha também: aplicar duas vezes = aplicar uma, `sheet-lists.ts`).
 * Os demais (criar, apagar, mensagens) poderiam duplicar e ficam de fora. A memória da névoa também:
 * na mesa online quem a marca é o servidor, e uma máscara antiga apagaria o que foi explorado depois.
 * Devolve um comando por rajada (`mergeBurst`), na ordem em que cada uma começou.
 */
export function replayAfterReconnect(pending: readonly PendingCommand[]): TableCommand[] {
  const bursts = new Map<string, TableCommand[]>();
  for (const { command } of pending) {
    const key = burstKey(command);
    if (!key || key.startsWith('explored:')) continue;
    const list = bursts.get(key) ?? [];
    list.push(command);
    bursts.set(key, list);
  }
  return [...bursts.values()].map(mergeBurst);
}

// --- Movimento suave dos outros ----------------------------------------------

/**
 * Tokens que esta tela está movendo agora (movimentos ainda sem resposta do servidor). Eles
 * acompanham o ponteiro/teclado sem atraso; os demais deslizam até cada posição recebida, para o
 * movimento dos outros (que chega em rajadas) não aparecer aos saltos.
 */
export function pendingMoveIds(sync: SyncState): ReadonlySet<string> {
  const ids = new Set<string>();
  for (const { command } of sync.pending) {
    if (command.type === 'moveToken') ids.add(command.payload.placementId);
    else if (command.type === 'moveTokens') for (const m of command.payload.moves) ids.add(m.placementId);
  }
  return ids;
}

/** Recalcula a tela: confirmado + pendentes, na ordem em que foram feitos. */
function withView(sync: SyncState): SyncState {
  return { ...sync, view: sync.pending.reduce((s, p) => applyCommand(s, p.command), sync.confirmed) };
}
