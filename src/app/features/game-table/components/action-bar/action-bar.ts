import { CdkConnectedOverlay, CdkOverlayOrigin, ConnectedPosition } from '@angular/cdk/overlay';
import { ChangeDetectionStrategy, Component, computed, inject, output, signal, viewChild } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule, MatMenuTrigger } from '@angular/material/menu';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import {
  QUICKBAR_COUNT,
  QUICKBAR_DRAG_TYPE,
  QuickbarRef,
  TABLE_ENTRY_META,
  TableEntry,
  hasSheet,
} from '../../../../core/models/table-session.model';
import { BlobUrlService } from '../../../../shared/services/blob-url.service';
import { ACT_SELECTION, TableSessionService } from '../../services/table-session.service';
import { SoundMixerService } from '../../services/sound-mixer.service';
import { QuickbarAction, QuickbarItem } from '../../utils/quickbar-slots';
import { QuickRoll } from '../quick-roll/quick-roll';

/** Espaço da barra como o template o desenha. */
interface SlotView {
  key: string;
  item: QuickbarItem | null;
}

/**
 * Barra de baixo da mesa: as Quickbars da conta (QUICKBAR_COUNT barras de 10 espaços, montadas à
 * mão). Qualquer objeto da mesa arrastado até um espaço (`QUICKBAR_DRAG_TYPE`) fica nele; arrastar
 * um espaço até outro troca os dois; o clique direito tem Configurar/Abrir/Tirar da barra. O clique
 * (ou as teclas 1–0) faz o que o objeto pede (`activated`, tratado pela página da mesa). As setas
 * ao lado do "Rolar" trocam a barra à mostra. À esquerda, o papel e quem está agindo (o "Agindo"
 * decide de quem são as tags na rolagem). À direita, a rolagem básica (QuickRoll).
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-action-bar',
  imports: [CdkOverlayOrigin, CdkConnectedOverlay, MatIconModule, MatMenuModule, MatTooltipModule, QuickRoll],
  templateUrl: './action-bar.html',
})
export class ActionBar {
  readonly session = inject(TableSessionService);
  private readonly mixer = inject(SoundMixerService);
  private readonly blobs = inject(BlobUrlService);
  private readonly snackBar = inject(MatSnackBar);

  /** Pedido para abrir a configuração de uma automação. */
  readonly opened = output<string>();
  /** Um espaço foi usado (clique). */
  readonly activated = output<QuickbarAction>();

  readonly barCount = QUICKBAR_COUNT;

  /** Espaço acionado recentemente (para o efeito visual). */
  readonly flashing = signal<number | null>(null);

  /** Espaços da barra à mostra, com a tecla de cada um. */
  readonly slots = computed<SlotView[]>(() =>
    this.session.quickbarSlots().map((item, i) => ({ key: i === 9 ? '0' : String(i + 1), item })),
  );

  /** O mestre cria ações nos espaços vazios (a guilda não tem ações: ela só usa o "Rolar"). */
  readonly canCreate = computed(() => this.session.role() === 'gm' && this.session.actor()?.kind !== 'guild');

  /** Dica do espaço vazio. */
  readonly emptyHint = computed(() =>
    this.canCreate() ? `Arraste algo da mesa para cá, ou clique para criar uma ação de ${this.actorLabel()}` : 'Arraste algo da mesa para cá',
  );

  /** Rótulo de quem está agindo. */
  readonly actorLabel = computed(() => {
    const actor = this.session.actor();
    if (actor) return actor.name;
    if (this.session.role() !== 'gm') return 'Sem personagem';
    return this.following() ? 'Nenhum token' : 'Ações gerais';
  });

  // --- Mestre: escolher quem age -------------------------------------------

  readonly selection = ACT_SELECTION;
  /** O mestre está seguindo o token selecionado (senão, a escolha é fixa). */
  readonly following = computed(() => this.session.gmActing() === ACT_SELECTION);
  /** Personagens, NPCs e guildas da mesa, para o mestre agir como eles. */
  readonly actingOptions = computed(() => this.session.entries().filter((e) => hasSheet(e.kind) || e.kind === 'guild'));

  /** Ícone e cor do tipo da ficha (personagem, NPC, guilda). */
  metaOf(entry: TableEntry): { icon: string; color: string } {
    return TABLE_ENTRY_META[entry.kind];
  }

  // --- Desenho dos espaços --------------------------------------------------

  /** Imagem do token (fichas e guildas com imagem). */
  imageOf(item: QuickbarItem): string | null {
    const entry = item.entry;
    if (!entry || (!hasSheet(entry.kind) && entry.kind !== 'guild')) return null;
    return this.blobs.url(this.session.avatarBlobId(entry));
  }

  /** Som da barra tocando agora (ícone aceso). */
  playing(item: QuickbarItem): boolean {
    return item.action.kind === 'sound' && this.mixer.isPlaying(item.action.entry.id);
  }

  /** Dica do espaço com objeto: nome, tecla e o que o clique faz. */
  tooltipOf(slot: SlotView): string {
    if (!slot.item) return this.emptyHint();
    const what = { use: 'usar', open: 'abrir', sound: 'tocar/parar', fx: 'armar o efeito' }[slot.item.action.kind];
    return `${slot.item.label} (${slot.key}) · clique: ${what} · clique direito: opções`;
  }

  // --- Clique ------------------------------------------------------------------

  /** Usa o espaço (ou, vazio e no mestre, cria uma ação de quem age já nele). */
  trigger(index: number): void {
    const item = this.slots()[index]?.item;
    if (!item) {
      if (!this.canCreate()) return;
      const owner = this.session.actor()?.id;
      const created = this.session.addEntry('automation', owner ? { ownerEntryId: owner } : {});
      this.session.setQuickbarSlot(index, { kind: 'entry', id: created.id });
      this.opened.emit(created.id);
      return;
    }
    this.flashing.set(index);
    setTimeout(() => this.flashing.set(null), 350);
    this.activated.emit(item.action);
  }

  // --- Clique direito: opções do espaço ---------------------------------------

  private readonly menuTrigger = viewChild.required<MatMenuTrigger>('slotMenuTrigger');
  /** Posição do menu (onde o mouse estava) e o espaço dele. */
  readonly menuAt = signal({ x: 0, y: 0 });
  readonly menuSlot = signal<number | null>(null);
  /** Item do espaço com o menu aberto. */
  readonly menuItem = computed(() => {
    const index = this.menuSlot();
    return index === null ? null : (this.slots()[index]?.item ?? null);
  });
  /** O menu pode "Configurar" (automação que a conta edita). */
  readonly menuCanConfigure = computed(() => {
    const action = this.menuItem()?.action;
    return action?.kind === 'use' && this.session.canEdit(action.entry);
  });

  /** O menu pode "Abrir" (fichas, Lore, itens da mesa). */
  readonly menuCanOpen = computed(() => this.menuItem()?.action.kind === 'open');

  openMenu(event: MouseEvent, index: number): void {
    event.preventDefault();
    if (!this.slots()[index]?.item) return;
    this.menuSlot.set(index);
    this.menuAt.set({ x: event.clientX, y: event.clientY });
    this.menuTrigger().openMenu();
  }

  configure(): void {
    const action = this.menuItem()?.action;
    if (action?.kind === 'use') this.opened.emit(action.entry.id);
  }

  useFromMenu(): void {
    const item = this.menuItem();
    if (item) this.activated.emit(item.action);
  }

  unpin(): void {
    const index = this.menuSlot();
    if (index !== null) this.session.setQuickbarSlot(index, null);
  }

  // --- Arrastar e soltar ------------------------------------------------------

  /** Espaço sob o arraste (realce). */
  readonly dropTarget = signal<number | null>(null);
  /** Espaço de onde saiu o arraste, quando ele começou na própria barra (soltar = trocar). */
  private dragFrom: number | null = null;

  onSlotDragStart(event: DragEvent, index: number): void {
    const ref = this.session.activeQuickbarRefs()[index];
    if (!ref || !this.slots()[index]?.item || !event.dataTransfer) return;
    this.dragFrom = index;
    event.dataTransfer.setData(QUICKBAR_DRAG_TYPE, JSON.stringify(ref));
    event.dataTransfer.effectAllowed = 'copyMove';
  }

  onDragEnd(): void {
    this.dragFrom = null;
    this.dropTarget.set(null);
  }

  onDragOver(event: DragEvent, index: number): void {
    if (!event.dataTransfer?.types.includes(QUICKBAR_DRAG_TYPE)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = this.dragFrom === null ? 'copy' : 'move';
    this.dropTarget.set(index);
  }

  onDragLeave(index: number): void {
    if (this.dropTarget() === index) this.dropTarget.set(null);
  }

  /** Soltou num espaço: de outro espaço = troca; de fora = põe (substitui o que havia). */
  onDrop(event: DragEvent, index: number): void {
    const raw = event.dataTransfer?.getData(QUICKBAR_DRAG_TYPE);
    this.dropTarget.set(null);
    if (!raw) return;
    event.preventDefault();
    const from = this.dragFrom;
    this.dragFrom = null;
    if (from !== null) {
      this.session.moveQuickbarSlot(from, index);
      return;
    }
    let ref: QuickbarRef;
    try {
      ref = JSON.parse(raw) as QuickbarRef;
    } catch {
      return;
    }
    if (!this.session.setQuickbarSlot(index, ref)) {
      this.snackBar.open('Você não pode pôr isso na sua barra.', undefined, { duration: 3000 });
    }
  }

  // --- Rolagem básica (ação padrão, sempre disponível) ---------------------

  /** Painel "Rolar dados" aberto (na sessão: o menu do botão direito do mapa também o abre). */
  readonly rollOpen = this.session.quickRollOpen;
  /** Painel acima do botão, alinhado à direita (abaixo, se não couber). */
  readonly rollPositions: ConnectedPosition[] = [
    { originX: 'end', originY: 'top', overlayX: 'end', overlayY: 'bottom', offsetY: -10 },
    { originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 10 },
  ];

  /** Clique fora fecha o painel (o próprio botão já alterna). */
  onRollOutside(event: MouseEvent, button: HTMLElement): void {
    if (!button.contains(event.target as Node)) this.rollOpen.set(false);
  }
}
