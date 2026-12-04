import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import {
  CHALLENGE_MAX_LEVEL,
  CHALLENGE_MIN_LEVEL,
  ChallengeBar,
  TableEntry,
} from '../../../../core/models/table-session.model';
import { BlobUrlService } from '../../../../shared/services/blob-url.service';
import { TableSessionService } from '../../services/table-session.service';
import { clampChallenge, progressAfterClick } from '../../state/challenges';

/** Arraste em andamento (mover ou redimensionar): só esta tela vê até soltar. */
interface ChallengeDrag {
  id: string;
  mode: 'move' | 'resize';
  /** Ponteiro e barra no início, e a área da tela (px) usada para converter em frações. */
  startX: number;
  startY: number;
  start: ChallengeBar;
  area: DOMRect;
  /** Barra como está sendo mostrada durante o arraste. */
  preview: ChallengeBar;
}

/** Grupo da lista de atribuição do painel de configuração. */
interface AssignableGroup {
  label: string;
  entries: TableEntry[];
}

/**
 * Barras de Desafio da cena aberta: faixas horizontais presas à tela, sobre o mapa e abaixo
 * das barras da mesa e das janelas. Cada uma mostra as fichas atribuídas (personagens, NPCs e
 * guildas, à esquerda), os losangos de avanço (no centro, tantos quanto o nível) e o nível (à direita).
 *
 * Só o mestre interage: arrasta pela alça, redimensiona pela borda direita (só a largura),
 * marca o avanço clicando nos losangos e configura título, nível e fichas atribuídas no painel da
 * engrenagem. Durante o arraste a posição fica só nesta tela; ao soltar vira um comando.
 * Os jogadores só veem.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-challenge-bars',
  imports: [MatIconModule, MatTooltipModule],
  templateUrl: './challenge-bars.html',
  host: { class: 'pointer-events-none absolute inset-0' },
})
export class ChallengeBars {
  readonly session = inject(TableSessionService);
  readonly blobs = inject(BlobUrlService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly minLevel = CHALLENGE_MIN_LEVEL;
  readonly maxLevel = CHALLENGE_MAX_LEVEL;

  readonly isGm = computed(() => this.session.role() === 'gm');
  private readonly drag = signal<ChallengeDrag | null>(null);

  /** Barras da cena, com a que está sendo arrastada na posição do arraste. */
  readonly bars = computed(() => {
    const drag = this.drag();
    return this.session.challenges().map((c) => (drag?.id === c.id ? drag.preview : c));
  });

  // --- Leitura -------------------------------------------------------------

  /** Losangos 0..nível-1 (o índice basta para acender os `progress` primeiros). */
  pips(bar: ChallengeBar): number[] {
    return Array.from({ length: bar.level }, (_, i) => i);
  }

  /**
   * O que o mestre pode atribuir a uma barra, em grupos: personagens, NPCs e guildas da mesa.
   * Grupo vazio não aparece.
   */
  readonly assignable = computed<AssignableGroup[]>(() => {
    const entries = this.session.entries();
    const groups: AssignableGroup[] = [
      { label: 'Personagens', entries: entries.filter((e) => e.kind === 'character') },
      { label: 'NPCs', entries: entries.filter((e) => e.kind === 'npc') },
      { label: 'Guildas', entries: entries.filter((e) => e.kind === 'guild') },
    ];
    return groups.filter((g) => g.entries.length > 0);
  });

  /** Fichas atribuídas (personagens, NPCs, guildas) que ainda existem na mesa e que esta tela recebe. */
  assignedOf(bar: ChallengeBar): TableEntry[] {
    const byId = this.session.entryById();
    return bar.characterIds.flatMap((id) => byId.get(id) ?? []);
  }

  /** Avatar da ficha: a imagem da guilda ou a do token (NPC do bestiário inclusive). */
  imageOf(entry: TableEntry): string | null {
    return this.blobs.url(this.session.avatarBlobId(entry));
  }

  assigned(bar: ChallengeBar, entryId: string): boolean {
    return bar.characterIds.includes(entryId);
  }

  pipClass(bar: ChallengeBar, index: number): string {
    return index < bar.progress
      ? 'bg-astral-300 shadow-[0_0_6px_rgb(232_201_122)]'
      : 'bg-white/10 ring-1 ring-white/25' + (this.isGm() ? ' group-hover:bg-white/25' : '');
  }

  // --- Ações do mestre ----------------------------------------------------

  clickPip(bar: ChallengeBar, index: number): void {
    if (this.isGm()) this.session.updateChallenge(bar.id, { progress: progressAfterClick(bar.progress, index) });
  }

  setLevel(bar: ChallengeBar, level: number): void {
    const next = Math.min(CHALLENGE_MAX_LEVEL, Math.max(CHALLENGE_MIN_LEVEL, level));
    if (next !== bar.level) this.session.updateChallenge(bar.id, { level: next });
  }

  /** Título ao sair do campo ou com Enter (evento `change`): um comando, não um por tecla. */
  setTitle(bar: ChallengeBar, event: Event): void {
    const trimmed = (event.target as HTMLInputElement).value.trim().slice(0, 100);
    if (trimmed !== bar.title) this.session.updateChallenge(bar.id, { title: trimmed });
  }

  /** Marca ou desmarca uma ficha (personagem, NPC ou guilda) na barra; vai a lista final. */
  toggleCharacter(bar: ChallengeBar, entryId: string): void {
    const characterIds = this.assigned(bar, entryId) ? bar.characterIds.filter((id) => id !== entryId) : [...bar.characterIds, entryId];
    this.session.updateChallenge(bar.id, { characterIds });
  }

  toggleEditing(bar: ChallengeBar): void {
    this.session.challengeEditing.update((id) => (id === bar.id ? null : bar.id));
  }

  remove(bar: ChallengeBar): void {
    this.session.challengeEditing.set(null);
    this.session.removeChallenge(bar.id);
  }

  // --- Arrastar e redimensionar ----------------------------------------------

  startDrag(event: PointerEvent, bar: ChallengeBar, mode: ChallengeDrag['mode']): void {
    if (!this.isGm() || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    const area = this.host.nativeElement.getBoundingClientRect();
    this.drag.set({ id: bar.id, mode, startX: event.clientX, startY: event.clientY, start: bar, area, preview: bar });
  }

  onDragMove(event: PointerEvent): void {
    const drag = this.drag();
    if (!drag) return;
    const dx = (event.clientX - drag.startX) / drag.area.width;
    const dy = (event.clientY - drag.startY) / drag.area.height;
    const { start } = drag;
    const moved = drag.mode === 'move' ? { ...start, x: start.x + dx, y: start.y + dy } : { ...start, width: start.width + dx };
    this.drag.set({ ...drag, preview: clampChallenge(moved) });
  }

  endDrag(): void {
    const drag = this.drag();
    if (!drag) return;
    this.drag.set(null);
    const { preview, start } = drag;
    if (drag.mode === 'move' && (preview.x !== start.x || preview.y !== start.y)) {
      this.session.updateChallenge(start.id, { x: preview.x, y: preview.y });
    } else if (drag.mode === 'resize' && preview.width !== start.width) {
      // A largura nova pode empurrar a barra para dentro da tela: vai junto
      this.session.updateChallenge(start.id, { width: preview.width, x: preview.x });
    }
  }
}
