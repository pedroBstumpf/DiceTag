import { Injectable, untracked } from '@angular/core';
import { Tag } from '../models/tag.model';
import { CharacterSheet, InventoryEntry, TableEntry, TokenBar } from '../models/table-session.model';
import {
  EMPTY_SHEET_STACKS,
  SheetStacks,
  SheetTarget,
  moveSheetStep,
  pushSheetStep,
  redoValues,
  sheetStep,
  undoValues,
} from '../utils/sheet-history';
import { FileStore, MemoryFileStore } from './file-store';

/**
 * Onde a ficha exibida mora:
 * - `character`: personagem da mesa (ficha e token vinculados na própria entrada);
 * - `npc`: NPC da mesa com os dados na própria entrada (NPCs criados antes do bestiário);
 * - `npc-base`: NPC da mesa que é referência a um NPC do Worldbuild (edita a ficha base);
 * - `npc-token`: cópia individual de um NPC colocado no mapa;
 * - `world`: NPC do Worldbuild aberto fora da mesa (bestiário);
 * - `guild`: guilda da mesa (modelo próprio, vista como ficha pelas peças comuns: `guildAsSheet`).
 */
export type SheetLevel = 'character' | 'npc' | 'npc-base' | 'npc-token' | 'world' | 'guild';

/**
 * Tudo o que a ficha exibe, já com os valores padrão aplicados. Na guilda, `sheet` é a projeção
 * (`guildAsSheet`: níveis dobrados, pesquisas como estudos) e `bars`/`tags` são os dela.
 */
export interface SheetData {
  id: string;
  kind: 'character' | 'npc' | 'guild';
  level: SheetLevel;
  name: string;
  /** Imagem (a mesma do token). */
  blobId?: string;
  sheet: CharacterSheet;
  /** Barras do token (inclui Corpo, Mente e Espírito). */
  bars: TokenBar[];
  /** Etiquetas do token. */
  tags: Tag[];
  /** Entrada da mesa dona das ações e das permissões (ausente fora da mesa). */
  entry?: TableEntry;
}

/**
 * Fonte de dados da ficha (personagem e NPC). A mesma tela de ficha funciona na mesa
 * (TableSessionService) e no Worldbuild (WorldNpcStore): cada uma diz como ler e
 * gravar pelo id da ficha. As operações de inventário são as mesmas para todas.
 *
 * Fornecida por quem exibe a ficha: `{ provide: SheetStore, useExisting: ... }`.
 */
@Injectable()
export abstract class SheetStore {
  /** Onde ficam as imagens (do inventário e da ficha): o servidor, quando a mesa ou o mundo abrem. */
  protected files: FileStore = new MemoryFileStore();

  /** Dados da ficha `id` (null se não existir). Lê signals: use dentro de computed. */
  abstract sheetData(id: string): SheetData | null;
  abstract renameSheet(id: string, name: string): void;
  /** Troca a imagem da ficha (a mesma do token) e apaga a anterior. */
  abstract setSheetImage(id: string, file: File): Promise<void>;
  abstract updateSheet(id: string, patch: Partial<CharacterSheet>): void;
  /** Barras e etiquetas do token da ficha (as barras de status são sempre mantidas). */
  abstract updateStatus(id: string, patch: { bars?: TokenBar[]; tags?: Tag[] }): void;

  /**
   * Nomes de outras pessoas editando a ficha `id` agora (aviso "editando esta ficha"). Só a mesa
   * online tem várias pessoas: aqui, ninguém. Lê signals: use no template ou em computed.
   */
  editorsOf(_id: string): string[] {
    return [];
  }

  // --- Desfazer e refazer (Ctrl+Z / Ctrl+Y na ficha) ----------------------
  // Cada pessoa tem as próprias pilhas por ficha, só nesta sessão (`sheet-history.ts`). Quem grava
  // chama `recordSheetChange` ANTES de aplicar a alteração (o "antes" é a ficha atual). Desfazer
  // grava pelos mesmos métodos, sem guardar passo, e por item: o que outra pessoa mudou fica.

  private readonly sheetHistory = new Map<string, SheetStacks>();
  /** > 0: as alterações não viram passo (desfazendo, rolagens, compras, imagens). */
  private historyPaused = 0;
  /** Gesto em andamento (`sheetGesture`): os passos dele voltam juntos. */
  private gesture: number | null = null;
  private gestureCount = 0;

  /** Desfaz a última alteração desta pessoa na ficha `id` (false = nada a desfazer). */
  undoSheet(id: string): boolean {
    return this.replaySheet(id, 'done');
  }

  /** Refaz a última alteração desfeita na ficha `id` (false = nada a refazer). */
  redoSheet(id: string): boolean {
    return this.replaySheet(id, 'undone');
  }

  /**
   * Roda `fn` sem guardar passos: o que o Ctrl+Z da ficha não volta (rolagens, gasto de Espírito,
   * compras, trocas e remoções que apagam imagens, e o próprio desfazer).
   */
  withoutSheetHistory<T>(fn: () => T): T {
    this.historyPaused++;
    try {
      return fn();
    } finally {
      this.historyPaused--;
    }
  }

  /** As alterações feitas em `fn` voltam num Ctrl+Z só (ex.: escolher a raça muda a ficha e as barras). */
  sheetGesture(fn: () => void): void {
    if (this.gesture !== null) {
      fn();
      return;
    }
    this.gesture = ++this.gestureCount;
    try {
      fn();
    } finally {
      this.gesture = null;
    }
  }

  /** Guarda o passo de uma alteração da parte `target` da ficha `id` (chamar antes de aplicá-la). */
  protected recordSheetChange(id: string, target: SheetTarget, patch: object): void {
    if (this.historyPaused) return;
    const current = this.sheetValuesOf(id, target);
    const step = current && sheetStep(target, current, patch, Date.now());
    if (!step) return;
    const grouped = this.gesture === null ? step : { ...step, key: null, group: this.gesture };
    this.sheetHistory.set(id, pushSheetStep(this.sheetHistory.get(id) ?? EMPTY_SHEET_STACKS, grouped));
  }

  /** Valores atuais da parte `target` da ficha (null = a ficha não existe mais). */
  protected sheetValuesOf(id: string, target: SheetTarget): object | null {
    const data = untracked(() => this.sheetData(id));
    if (!data) return null;
    switch (target) {
      case 'sheet':
        return data.sheet;
      case 'status':
        return { bars: data.bars, tags: data.tags };
      case 'name':
        return { name: data.name };
      default:
        return null;
    }
  }

  /** Grava valores da parte `target` da ficha pelo caminho de sempre (já sem guardar passo). */
  protected writeSheetValues(id: string, target: SheetTarget, values: Record<string, unknown>): void {
    switch (target) {
      case 'sheet':
        this.updateSheet(id, values);
        break;
      case 'status':
        this.updateStatus(id, values);
        break;
      case 'name':
        if (typeof values['name'] === 'string') this.renameSheet(id, values['name']);
        break;
    }
  }

  /** Desfaz (`from` = done) ou refaz (`from` = undone) o passo do topo, e os do mesmo gesto. */
  private replaySheet(id: string, from: keyof SheetStacks): boolean {
    let stacks = this.sheetHistory.get(id) ?? EMPTY_SHEET_STACKS;
    let step = stacks[from].at(-1);
    if (!step) return false;
    const group = step.group;
    while (step) {
      const current = this.sheetValuesOf(id, step.target);
      const values = current && (from === 'done' ? undoValues(current, step) : redoValues(current, step));
      const target = step.target;
      if (values) this.withoutSheetHistory(() => this.writeSheetValues(id, target, values));
      stacks = moveSheetStep(stacks, from);
      const next = stacks[from].at(-1);
      step = group !== undefined && next?.group === group ? next : undefined;
    }
    this.sheetHistory.set(id, stacks);
    return true;
  }

  // --- Inventário (cópias dos itens por ficha) -----------------------------

  /** Itens do inventário da ficha. */
  inventoryOf(id: string): InventoryEntry[] {
    return this.sheetData(id)?.sheet.inventory ?? [];
  }

  /** Personaliza o item só neste inventário (nome/etiquetas/preço/quantidade/equipado; o original não muda). */
  updateInventoryItem(
    id: string,
    inventoryId: string,
    patch: Pick<InventoryEntry, 'name' | 'tags' | 'description' | 'price' | 'quantity' | 'equipped'>,
  ): void {
    this.updateSheet(id, { inventory: this.inventoryOf(id).map((i) => (i.id === inventoryId ? { ...i, ...patch } : i)) });
  }

  /** Troca a imagem do item só neste inventário (apaga a personalizada anterior). */
  async setInventoryImage(id: string, inventoryId: string, file: File): Promise<void> {
    const old = this.inventoryOf(id).find((i) => i.id === inventoryId)?.blobId;
    const blobId = await this.uploadFile(file);
    if (!blobId) return;
    // Imagem nova (a antiga é apagada): o Ctrl+Z da ficha não a volta
    this.withoutSheetHistory(() =>
      this.updateSheet(id, { inventory: this.inventoryOf(id).map((i) => (i.id === inventoryId ? { ...i, blobId } : i)) }),
    );
    if (old) void this.files.remove(old);
  }

  /** Volta o item ao original (descarta nome, etiquetas, descrição e imagem personalizados; mantém preço e quantidade). */
  resetInventoryItem(id: string, inventoryId: string): void {
    const item = this.inventoryOf(id).find((i) => i.id === inventoryId);
    if (!item) return;
    const { name: _name, tags: _tags, blobId: _blobId, description: _description, ...kept } = item;
    const write = () => this.updateSheet(id, { inventory: this.inventoryOf(id).map((i) => (i.id === inventoryId ? kept : i)) });
    // Com imagem personalizada, ela é apagada: não dá para desfazer
    if (item.blobId) this.withoutSheetHistory(write);
    else write();
    if (item.blobId) void this.files.remove(item.blobId);
  }

  /** Tira o item do inventário (e apaga a imagem personalizada, se houver). */
  removeInventoryItem(id: string, inventoryId: string): void {
    const item = this.inventoryOf(id).find((i) => i.id === inventoryId);
    const write = () => this.updateSheet(id, { inventory: this.inventoryOf(id).filter((i) => i.id !== inventoryId) });
    // Com imagem personalizada, ela é apagada: não dá para desfazer
    if (item?.blobId) this.withoutSheetHistory(write);
    else write();
    if (item?.blobId) void this.files.remove(item.blobId);
  }

  /** Duplica as imagens personalizadas de um inventário (para uma cópia não apagar as da outra). */
  protected async cloneInventoryBlobs(inventory: InventoryEntry[]): Promise<InventoryEntry[]> {
    return Promise.all(
      inventory.map(async (item) => {
        if (!item.blobId) return item;
        const blobId = await this.files.copy(item.blobId).catch(() => undefined);
        return { ...item, blobId };
      }),
    );
  }

  /** Apaga as imagens personalizadas de um inventário (ficha excluída). */
  protected deleteInventoryBlobs(inventory: InventoryEntry[] | undefined): void {
    for (const item of inventory ?? []) {
      if (item.blobId) void this.files.remove(item.blobId);
    }
  }

  // --- Arquivos --------------------------------------------------------------

  /**
   * Guarda uma imagem posta no texto das Anotações (arquivo da mesa) e devolve o id; null = não deu.
   * A imagem fica citada no HTML da página: o servidor a apaga quando nenhuma página a cita mais.
   */
  uploadNoteImage(file: File): Promise<string | null> {
    return this.uploadFile(file);
  }

  /** Guarda um arquivo enviado pelo usuário; null = não deu (o motivo vai para `uploadFailed`). */
  protected async uploadFile(file: Blob): Promise<string | null> {
    try {
      return await this.files.put(file);
    } catch (error) {
      this.uploadFailed(error);
      return null;
    }
  }

  /** Envio recusado (ex.: servidor sem espaço ou tipo de arquivo não aceito). Quem exibe pode avisar. */
  protected uploadFailed(error: unknown): void {
    console.error('Arquivo não guardado:', error);
  }
}
