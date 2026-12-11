import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { DROP_COLOR, DROP_SIZE, DroppedItem } from '../../../../../core/models/table-session.model';
import { WORLD_ITEM_META } from '../../../../../core/models/world-item.model';
import { WorldbuildService } from '../../../../worldbuild/services/worldbuild.service';
import { BlobUrlService } from '../../../../../shared/services/blob-url.service';
import { TableSessionService } from '../../../services/table-session.service';
import { isDocumentDrop } from '../../../state/drops';
import { hoverScale } from '../../../utils/drop-hover';
import { InventoryRow, inventoryRow, quantityOf } from '../../../utils/inventory';

/** Ícone do documento no chão sem imagem (o mesmo do documento na Lore). */
const DOCUMENT_ICON = WORLD_ITEM_META.document.icon;
/** Largura do documento no chão em relação à altura (formato de página, 3:4). */
const PAGE_RATIO = 0.75;

/** Ponteiro pressionado sobre um item no chão (corpo ou alça de redimensionar). */
export interface DropPointerDown {
  event: PointerEvent;
  drop: DroppedItem;
  mode: 'move' | 'resize';
}

/**
 * Camada dos itens largados no mapa (dentro do "mundo", abaixo da névoa e dos tokens).
 * Cada item é um losango com a imagem do cartão (ou o ícone de item), a borda na cor
 * escolhida e a quantidade; o documento é um token retangular em formato de página, com a imagem
 * do documento (ou o ícone); o hover mostra o nome e amplia o item (`hoverScale`). O selecionado ganha o anel azul e,
 * para quem pode mexer (mestre), a alça de redimensionar. Só avisa o ponteiro — mover,
 * redimensionar e abrir o cartão é roteado pelo map-stage.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-drops-layer',
  imports: [MatIconModule, MatTooltipModule],
  host: { class: 'pointer-events-none absolute left-0 top-0' },
  template: `
    @for (d of drops(); track d.id) {
      @let px = sizeOf(d);
      @let row = rowOf(d);
      @let color = d.color ?? defaultColor;
      @let doc = isDocument(d);
      @let w = widthOf(d, px);
      <!-- Mouse em cima: o item cresce até um tamanho legível na tela, por cima dos outros -->
      <div
        class="absolute transition-transform duration-150 ease-out"
        [class]="interactive() ? 'pointer-events-auto cursor-pointer' : 'pointer-events-none'"
        [style.left.px]="d.x - w / 2"
        [style.top.px]="d.y - px / 2"
        [style.width.px]="w"
        [style.height.px]="px"
        [style.transform]="transformOf(d, px)"
        [style.z-index]="hoveredId() === d.id ? 10 : null"
        [matTooltip]="row.name"
        matTooltipPosition="above"
        (pointerenter)="hoveredId.set(d.id)"
        (pointerleave)="hoveredId.set(null)"
        (pointerdown)="onDown($event, d, 'move')"
        (contextmenu)="onMenu($event, d)"
      >
        @if (doc) {
          <!-- Documento: token retangular (página) com a imagem do documento (ou o ícone), borda na cor escolhida -->
          <div
            class="absolute inset-0 overflow-hidden bg-ink-850"
            [style.border-radius.px]="ui(4)"
            [style.border-width.px]="ui(2)"
            [style.border-color]="color"
            [style.box-shadow]="'0 0 ' + ui(14) + 'px ' + color"
          >
            @if (blobs.url(row.blobId); as src) {
              <img [src]="src" alt="" draggable="false" class="pointer-events-none size-full select-none object-cover" />
            } @else {
              <mat-icon class="!grid size-full place-items-center" [style.color]="color" [style.font-size.px]="w * 0.5">{{ iconOf(d) }}</mat-icon>
            }
          </div>
        } @else {
          <!-- Losango com a imagem do item (ou o ícone), borda na cor escolhida -->
          <div
            class="absolute inset-[14%] rotate-45 overflow-hidden bg-ink-850"
            [style.border-width.px]="ui(2)"
            [style.border-color]="color"
            [style.box-shadow]="'0 0 ' + ui(14) + 'px ' + color"
          >
            @if (blobs.url(row.blobId); as src) {
              <img [src]="src" alt="" draggable="false" class="pointer-events-none size-full -rotate-45 scale-150 select-none object-cover" />
            } @else {
              <mat-icon class="!grid size-full -rotate-45 place-items-center" [style.color]="color" [style.font-size.px]="px * 0.36">{{ iconOf(d) }}</mat-icon>
            }
          </div>
        }

        <!-- Anel de seleção (retângulo no documento, losango no item) -->
        @if (selectedId() === d.id) {
          @if (doc) {
            <span
              class="pointer-events-none absolute border-astral-400 shadow-[0_0_12px_rgb(232_201_122/0.7)]"
              [style.inset.px]="ui(-5)"
              [style.border-radius.px]="ui(7)"
              [style.border-width.px]="ui(2.5)"
            ></span>
          } @else {
            <span
              class="pointer-events-none absolute inset-[6%] rotate-45 border-astral-400 shadow-[0_0_12px_rgb(232_201_122/0.7)]"
              [style.border-width.px]="ui(2.5)"
            ></span>
          }
        }

        <!-- Quantidade da pilha -->
        @if (quantityOf(d.item) > 1) {
          <span
            class="absolute rounded-full bg-ink-950/90 font-semibold leading-none tabular-nums text-amber-200 ring-1 ring-amber-300/50"
            [style.right.px]="0"
            [style.bottom.px]="0"
            [style.font-size.px]="legible(px * 0.22, 10)"
            [style.padding]="ui(2) + 'px ' + ui(5) + 'px'"
          >
            ×{{ quantityOf(d.item) }}
          </span>
        }

        <!-- Alça de redimensionar (item selecionado, só para quem pode mexer) -->
        @if (selectedId() === d.id && interactive() && editable()) {
          <span
            class="absolute cursor-nwse-resize rounded-sm border-white bg-astral-500"
            [style.width.px]="ui(12)"
            [style.height.px]="ui(12)"
            [style.right.px]="ui(-6)"
            [style.bottom.px]="ui(-6)"
            [style.border-width.px]="ui(1.5)"
            (pointerdown)="onDown($event, d, 'resize')"
          ></span>
        }
      </div>
    }
  `,
})
export class DropsLayer {
  private readonly session = inject(TableSessionService);
  private readonly worldbuild = inject(WorldbuildService);
  readonly blobs = inject(BlobUrlService);

  readonly drops = input.required<DroppedItem[]>();
  readonly scale = input.required<number>();
  readonly gridSize = input.required<number>();
  /** Itens recebem o ponteiro (ferramenta Selecionar). */
  readonly interactive = input(false);
  /** A conta pode mover/redimensionar os itens (mestre). */
  readonly editable = input(false);
  /** Item selecionado (anel e alça). */
  readonly selectedId = input<string | null>(null);
  /** Vista isométrica: transformação CSS que deixa o item "em pé" (vazio na 2D). */
  readonly upright = input('');

  readonly dropDown = output<DropPointerDown>();
  /** Botão direito num item (abre o menu de contexto; o do navegador nunca aparece sobre ele). */
  readonly dropMenu = output<{ event: MouseEvent; drop: DroppedItem }>();

  onMenu(event: MouseEvent, drop: DroppedItem): void {
    event.preventDefault();
    event.stopPropagation();
    this.dropMenu.emit({ event, drop });
  }

  readonly quantityOf = quantityOf;
  readonly defaultColor = DROP_COLOR;
  /** Item sob o mouse (cresce para ver o que é). */
  readonly hoveredId = signal<string | null>(null);

  /**
   * Transformação do item: "em pé" na isométrica e, com o mouse em cima, ampliado (`hoverScale`).
   * O selecionado com a alça (mestre) não cresce, para a alça não fugir do mouse.
   */
  transformOf(drop: DroppedItem, px: number): string | null {
    const grow = this.hoveredId() === drop.id && !(this.selectedId() === drop.id && this.editable());
    const zoom = grow ? hoverScale(px * this.scale()) : 1;
    return [this.upright(), zoom !== 1 ? `scale(${zoom})` : ''].filter(Boolean).join(' ') || null;
  }
  /** Originais dos itens (do mundo e da mesa), para nome e imagem. */
  private readonly sources = computed(() => ({ own: this.worldbuild.byId(), table: this.session.tableItemById() }));

  /** Lado do item em px do mundo (nunca menor que 28px na tela). */
  sizeOf(drop: DroppedItem): number {
    return Math.max((drop.size ?? DROP_SIZE) * this.gridSize(), 28 / this.scale());
  }

  /** Documento da Lore no chão (token retangular, não losango). */
  isDocument(drop: DroppedItem): boolean {
    return isDocumentDrop(drop);
  }

  /** Largura em px do mundo: o documento tem formato de página (mais estreito que alto); o item é quadrado. */
  widthOf(drop: DroppedItem, px: number): number {
    return isDocumentDrop(drop) ? px * PAGE_RATIO : px;
  }

  /** Ícone sem imagem: o de documento (pergaminho) ou o de item. */
  iconOf(drop: DroppedItem): string {
    return isDocumentDrop(drop) ? DOCUMENT_ICON : 'inventory_2';
  }

  /** O item como o cartão o mostra (personalização ou original). */
  rowOf(drop: DroppedItem): InventoryRow {
    return inventoryRow(drop.item, this.sources());
  }

  /** Tamanho em px do mundo que aparece com `screenPx` na tela. */
  ui(screenPx: number): number {
    return screenPx / this.scale();
  }

  /** Tamanho proporcional ao item, mas nunca menor que `minScreenPx` na tela. */
  legible(worldPx: number, minScreenPx: number): number {
    return Math.max(worldPx, minScreenPx / this.scale());
  }

  onDown(event: PointerEvent, drop: DroppedItem, mode: DropPointerDown['mode']): void {
    // Botão do meio continua movendo o mapa
    if (event.button !== 0) return;
    event.stopPropagation();
    // Arrastar: o item volta ao tamanho normal (cresce de novo na próxima vez que o mouse entrar)
    this.hoveredId.set(null);
    this.dropDown.emit({ event, drop, mode });
  }
}
