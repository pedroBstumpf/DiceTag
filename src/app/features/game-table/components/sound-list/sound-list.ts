import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { DEFAULT_SOUND_VOLUME, QUICKBAR_DRAG_TYPE, QuickbarRef, SoundFolder, TableEntry } from '../../../../core/models/table-session.model';
import { ServerAccountService } from '../../../../core/services/server-account.service';
import { LibraryPicker } from '../../../../shared/components/library-picker/library-picker';
import { AutoFocus } from '../../../../shared/directives/auto-focus.directive';
import { SoundMixerService } from '../../services/sound-mixer.service';
import { TableSessionService } from '../../services/table-session.service';
import { formatTrackTime } from '../../utils/sound';
import { soundTreeRows } from '../../utils/sound-tree';

/** Tipo do arraste dentro da árvore da aba Sons (não se confunde com o da Quickbar). */
const SOUND_TREE_DRAG_TYPE = 'application/x-dicetag-sound-tree';

/** O que está sendo arrastado na árvore. */
interface TreeDrag {
  kind: 'sound' | 'folder';
  id: string;
}

/**
 * Aba "Sons" do painel da mesa: mixer com várias faixas simultâneas.
 * Cada faixa tem play/pausa, volume, repetição e a barra de posição (avançar/voltar)
 * na própria linha (sem janela).
 * Os sons ficam numa árvore de pastas, como o explorador da Lore: criar, renomear, excluir,
 * abrir/fechar e arrastar sons e pastas para dentro de outra pasta (ou para a raiz).
 * Aceita envio de vários arquivos de áudio pelo botão ou arrastando para a aba (ou para uma pasta).
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-sound-list',
  imports: [MatButtonModule, MatIconModule, MatMenuModule, MatTooltipModule, AutoFocus],
  templateUrl: './sound-list.html',
  host: {
    class: 'flex flex-col gap-3 rounded-lg transition-colors',
    '[class.ring-1]': 'dragOver()',
    '[class.ring-astral-400/60]': 'dragOver()',
    '[class.bg-astral-500/5]': 'dragOver()',
    '(dragover)': 'onDragOver($event)',
    '(dragleave)': 'dragOver.set(false)',
    '(drop)': 'onDrop($event)',
  },
})
export class SoundList {
  readonly session = inject(TableSessionService);
  readonly mixer = inject(SoundMixerService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly dialog = inject(MatDialog);
  private readonly account = inject(ServerAccountService);
  /** Mesa online, e quem olha é o dono do app: a biblioteca de arquivos está disponível. */
  readonly canUseLibrary = computed(() => !!this.session.online() && this.account.isOwner());

  readonly sounds = computed(() => this.session.entries().filter((e) => e.kind === 'sound'));
  /** Pastas abertas (só nesta sessão). */
  readonly expanded = signal<ReadonlySet<string>>(new Set());
  /** Linhas da árvore: pastas e sons, já com o recuo. */
  readonly rows = computed(() => soundTreeRows(this.session.soundFolders(), this.sounds(), this.expanded()));
  /** Som ou pasta sendo renomeado (os ids não se repetem entre os dois). */
  readonly renamingId = signal<string | null>(null);
  readonly dragOver = signal(false);
  /** Pasta sob o arraste (destaque de "soltar aqui"). */
  readonly dropFolderId = signal<string | null>(null);
  /** Barra de posição sendo arrastada (faixa e ponto), até soltar. */
  readonly scrubbing = signal<{ id: string; value: number } | null>(null);
  /** Delays das barras do equalizador (efeito "tocando"). */
  readonly eqDelays = ['0ms', '-300ms', '-600ms'];

  // --- Faixas --------------------------------------------------------------

  /**
   * Arrastar o nome do som: até a Quickbar (a barra de baixo) o põe lá; sobre uma pasta da
   * lista, o move para ela.
   */
  onDragStart(event: DragEvent, entry: TableEntry): void {
    if (!event.dataTransfer) return;
    const ref: QuickbarRef = { kind: 'entry', id: entry.id };
    event.dataTransfer.setData(QUICKBAR_DRAG_TYPE, JSON.stringify(ref));
    event.dataTransfer.setData(SOUND_TREE_DRAG_TYPE, JSON.stringify({ kind: 'sound', id: entry.id } satisfies TreeDrag));
    event.dataTransfer.effectAllowed = 'copyMove';
  }

  // --- Pastas --------------------------------------------------------------

  /** Cria uma pasta (na raiz ou dentro de outra, que se abre) e já entra no modo de renomear. */
  newFolder(parentId: string | null = null): void {
    const folder = this.session.addSoundFolder(parentId);
    if (parentId) this.setExpanded(parentId, true);
    this.renamingId.set(folder.id);
  }

  toggleFolder(id: string): void {
    this.setExpanded(id, !this.expanded().has(id));
  }

  finishFolderRename(folder: SoundFolder, value: string): void {
    if (this.renamingId() !== folder.id) return;
    if (value.trim()) this.session.renameSoundFolder(folder.id, value.trim());
    this.renamingId.set(null);
  }

  removeFolder(folder: SoundFolder): void {
    if (confirm(`Excluir a pasta "${folder.name}"? Os sons e as pastas dela vão para a pasta de cima.`)) {
      this.session.removeSoundFolder(folder.id);
    }
  }

  /** Arrastar a pasta: sobre outra pasta, entra nela; na área vazia, vai para a raiz. */
  onFolderDragStart(event: DragEvent, folder: SoundFolder): void {
    if (!event.dataTransfer) return;
    event.dataTransfer.setData(SOUND_TREE_DRAG_TYPE, JSON.stringify({ kind: 'folder', id: folder.id } satisfies TreeDrag));
    event.dataTransfer.effectAllowed = 'move';
  }

  /** Arraste sobre uma pasta: aceita sons, pastas e arquivos de áudio. */
  onFolderDragOver(event: DragEvent, folder: SoundFolder): void {
    const types = event.dataTransfer?.types ?? [];
    if (!types.includes(SOUND_TREE_DRAG_TYPE) && !types.includes('Files')) return;
    event.preventDefault();
    event.stopPropagation();
    this.dropFolderId.set(folder.id);
  }

  onFolderDragLeave(folder: SoundFolder): void {
    if (this.dropFolderId() === folder.id) this.dropFolderId.set(null);
  }

  /** Soltou sobre uma pasta: move o som/pasta arrastado ou envia os arquivos para dentro dela. */
  async onFolderDrop(event: DragEvent, folder: SoundFolder): Promise<void> {
    event.preventDefault();
    event.stopPropagation();
    this.dropFolderId.set(null);
    this.dragOver.set(false);
    if (this.moveDragged(event, folder.id)) return;
    if (event.dataTransfer?.files.length) {
      this.setExpanded(folder.id, true);
      await this.upload(Array.from(event.dataTransfer.files), folder.id);
    }
  }

  /** Move o som ou a pasta do arraste para `folderId` (null = raiz). Devolve se havia algo da árvore. */
  private moveDragged(event: DragEvent, folderId: string | null): boolean {
    const raw = event.dataTransfer?.getData(SOUND_TREE_DRAG_TYPE);
    if (!raw) return false;
    try {
      const drag = JSON.parse(raw) as TreeDrag;
      if (drag.kind === 'sound') this.session.moveSoundToFolder(drag.id, folderId);
      else if (drag.id !== folderId) this.session.moveSoundFolder(drag.id, folderId);
      if (folderId) this.setExpanded(folderId, true);
    } catch {
      // Arraste de outra origem: ignorado
    }
    return true;
  }

  private setExpanded(id: string, open: boolean): void {
    this.expanded.update((set) => {
      if (set.has(id) === open) return set;
      const next = new Set(set);
      if (open) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  /** Algum som dentro da pasta (em qualquer nível) está tocando. */
  folderPlaying(soundIds: ReadonlySet<string>): boolean {
    const playing = this.mixer.playing();
    for (const id of soundIds) if (playing.has(id)) return true;
    return false;
  }

  /** Recuo da linha pela profundidade na árvore (px). */
  indent(depth: number): number {
    return depth * 14;
  }

  volumeOf(entry: TableEntry): number {
    return entry.volume ?? DEFAULT_SOUND_VOLUME;
  }

  setMaster(value: string): void {
    this.session.setSoundMaster(Number(value));
  }

  setVolume(entry: TableEntry, value: string): void {
    this.session.updateEntry(entry.id, { volume: Number(value) });
  }

  // --- Avançar e voltar ----------------------------------------------------

  /** Posição da barra: a que a pessoa está arrastando ou, fora disso, a da faixa. */
  positionOf(entry: TableEntry, time: number): number {
    const dragging = this.scrubbing();
    return dragging?.id === entry.id ? dragging.value : time;
  }

  /** Arrastando a barra: só mostra o ponto, sem pular ainda (a faixa não "gagueja"). */
  scrub(entry: TableEntry, value: string): void {
    this.scrubbing.set({ id: entry.id, value: Number(value) });
  }

  /** Soltou a barra (ou usou as setas): pula para o ponto escolhido. */
  seek(entry: TableEntry, value: string): void {
    this.scrubbing.set(null);
    void this.mixer.seek(entry, Number(value));
  }

  timeText(seconds: number): string {
    return formatTrackTime(seconds);
  }

  toggleLoop(entry: TableEntry): void {
    this.session.updateEntry(entry.id, { loop: !(entry.loop ?? true) });
  }

  finishRename(entry: TableEntry, value: string): void {
    if (this.renamingId() !== entry.id) return;
    if (value.trim()) this.session.updateEntry(entry.id, { name: value.trim() });
    this.renamingId.set(null);
  }

  /** Exclui o som: o mixer para a faixa, a sessão apaga o arquivo e as áreas de som ambiente dele. */
  remove(entry: TableEntry): void {
    const zones = this.session.scenes().reduce((n, s) => n + (s.soundZones ?? []).filter((z) => z.entryId === entry.id).length, 0);
    const note = zones ? ` ${zones === 1 ? 'A área de som ambiente' : `As ${zones} áreas de som ambiente`} com ele também serão apagadas.` : '';
    if (confirm(`Excluir "${entry.name}"?${note}`)) this.session.removeEntry(entry.id);
  }

  // --- Envio de arquivos ---------------------------------------------------

  /** Sons da biblioteca: viram sons da mesa, como um envio qualquer. */
  async pickFromLibrary(): Promise<void> {
    await this.upload(await LibraryPicker.pick(this.dialog, 'sons', true));
  }

  async onPicked(input: HTMLInputElement): Promise<void> {
    await this.upload(Array.from(input.files ?? []));
    input.value = '';
  }

  /** Arraste sobre a aba (fora das pastas): arquivos são enviados; sons e pastas vão para a raiz. */
  onDragOver(event: DragEvent): void {
    const types = event.dataTransfer?.types ?? [];
    if (!types.includes('Files') && !types.includes(SOUND_TREE_DRAG_TYPE)) return;
    event.preventDefault();
    this.dragOver.set(true);
  }

  async onDrop(event: DragEvent): Promise<void> {
    this.dragOver.set(false);
    if (event.dataTransfer?.types.includes(SOUND_TREE_DRAG_TYPE)) {
      event.preventDefault();
      this.moveDragged(event, null);
      return;
    }
    if (!event.dataTransfer?.files.length) return;
    event.preventDefault();
    await this.upload(Array.from(event.dataTransfer.files));
  }

  private async upload(files: File[], folderId: string | null = null): Promise<void> {
    const audios = files.filter(isAudio);
    if (audios.length < files.length) this.snackBar.open('Apenas arquivos de áudio são aceitos.');
    for (const file of audios) await this.session.uploadSound(file, folderId);
  }
}

/** Áudio pelo tipo MIME ou, se o navegador não informar, pela extensão. */
function isAudio(file: File): boolean {
  return file.type.startsWith('audio/') || /\.(mp3|ogg|oga|wav|m4a|aac|flac|opus|weba)$/i.test(file.name);
}
