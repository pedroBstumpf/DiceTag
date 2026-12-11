import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { DROP_COLOR, TOKEN_COLORS } from '../../../../core/models/table-session.model';
import { ColorPicker } from '../../../../shared/components/color-picker/color-picker';
import { BlobUrlService } from '../../../../shared/services/blob-url.service';
import { DocumentEditor } from '../../../worldbuild/components/document-editor/document-editor';
import { WorldbuildService } from '../../../worldbuild/services/worldbuild.service';
import { PickupCandidate, TableSessionService } from '../../services/table-session.service';

/**
 * Janela de um documento da Lore largado no mapa (duplo clique no documento): o texto inteiro,
 * só leitura para o jogador (mesmo fora das pastas reveladas: estar à vista no mapa basta) e
 * editável para o mestre, como qualquer documento. Embaixo, "Pegar com": os personagens que a
 * conta edita (o que age primeiro, depois os mais próximos); pegar cria uma página nas Anotações
 * do personagem, com uma cópia do texto e das imagens, e tira o documento do mapa. O mestre também
 * muda a cor da borda e tira o documento do mapa (o original continua na Lore).
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-drop-document-window',
  imports: [MatIconModule, MatTooltipModule, ColorPicker, DocumentEditor],
  host: { class: 'flex h-full flex-col' },
  template: `
    @if (drop(); as d) {
      <!-- Texto do documento (o editor mostra o título e o texto) -->
      <div class="min-h-0 flex-1">
        @if (doc()) {
          <app-document-editor [itemId]="d.item.itemId" [readonly]="!session.canManageDrops()" />
        } @else {
          <p class="py-10 text-center text-sm text-slate-500">Este documento foi excluído da Lore.</p>
        }
      </div>

      <!-- Pegar: vira uma página nas Anotações do personagem -->
      <footer class="shrink-0 border-t border-astral-500/30 bg-ink-900/60 px-3 py-2">
        <div class="flex flex-wrap items-center gap-1.5">
          <span class="mr-1 flex items-center gap-1 text-xs text-slate-400">
            <mat-icon class="!size-4 !text-[16px] text-amber-300">back_hand</mat-icon>
            Pegar com
          </span>
          @for (c of candidates(); track c.sheetId) {
            <button
              type="button"
              class="flex h-8 max-w-48 items-center gap-1.5 rounded-lg bg-white/5 px-2 text-sm text-slate-300 transition-colors hover:bg-amber-400/10 hover:text-white disabled:cursor-wait disabled:opacity-50"
              [matTooltip]="'Vira uma página nas Anotações de ' + c.name"
              [disabled]="!doc() || busy()"
              (click)="pickUp(c)"
            >
              @if (blobs.url(c.blobId); as src) {
                <img [src]="src" alt="" class="size-5 shrink-0 rounded-full object-cover object-top ring-1 ring-white/30" />
              } @else {
                <mat-icon class="!size-5 shrink-0 !text-[18px] text-astral-300">person</mat-icon>
              }
              <span class="min-w-0 truncate">{{ c.name }}</span>
            </button>
          } @empty {
            <span class="text-xs text-slate-500">Nenhum personagem seu pode pegar este documento.</span>
          }

          @if (session.canManageDrops()) {
            <span class="ml-auto flex items-center gap-1.5 text-xs text-slate-400">
              Borda
              <app-color-picker [value]="d.color ?? defaultColor" [palette]="palette" label="Cor da borda no mapa" (picked)="setColor($event)" />
            </span>
            <button type="button" class="flex items-center gap-1 rounded-md px-2 py-1 text-xs text-slate-400 hover:bg-white/5 hover:text-red-300" (click)="remove()">
              <mat-icon class="!size-4 !text-[16px]">delete</mat-icon>
              Tirar do mapa
            </button>
          }
        </div>
      </footer>
    }
  `,
})
export class DropDocumentWindow {
  readonly session = inject(TableSessionService);
  private readonly worldbuild = inject(WorldbuildService);
  private readonly snackBar = inject(MatSnackBar);
  readonly blobs = inject(BlobUrlService);

  /** Id do documento largado. */
  readonly dropId = input.required<string>();
  /** O documento saiu do mapa (pego ou removido): fechar a janela. */
  readonly closed = output();

  readonly drop = computed(() => this.session.dropById(this.dropId())?.drop ?? null);
  /** O documento da Lore (o jogador o recebe enquanto o vê no mapa). */
  readonly doc = computed(() => {
    const drop = this.drop();
    const item = drop ? this.worldbuild.byId().get(drop.item.itemId) : undefined;
    return item?.type === 'document' ? item : null;
  });
  readonly candidates = computed(() => {
    const drop = this.drop();
    return drop ? this.session.pickupCandidates(drop) : [];
  });
  /** Copiando as imagens para a página (os botões esperam). */
  readonly busy = signal(false);

  async pickUp(c: PickupCandidate): Promise<void> {
    this.busy.set(true);
    try {
      const name = await this.session.pickUpDocument(this.dropId(), c.sheetId);
      if (!name) return;
      this.snackBar.open(`${c.name} pegou "${name}": está nas Anotações.`, undefined, { duration: 3500 });
      this.closed.emit();
    } finally {
      this.busy.set(false);
    }
  }

  readonly defaultColor = DROP_COLOR;
  /** Paleta da borda: a cor padrão do item + as dos tokens. */
  readonly palette = [DROP_COLOR, ...TOKEN_COLORS];

  setColor(color: string): void {
    this.session.updateDrop(this.dropId(), { color });
  }

  remove(): void {
    this.session.removeDrop(this.dropId());
    this.closed.emit();
  }
}
