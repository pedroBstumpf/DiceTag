import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { Point } from '../../../../core/models/geometry.model';
import { ChatMessage, StreamerEvent } from '../../../../core/models/table-session.model';
import { StreamerView } from '../../services/table-room';
import { TableSessionService } from '../../services/table-session.service';
import { StreamerFocus, StreamerSnapshot, streamerFocuses, streamerSnapshot } from '../../state/streamer';
import { micUsers } from '../../utils/voice';
import { MapStage } from '../map-stage/map-stage';
import { RollCard } from '../roll-card/roll-card';

/**
 * Espaço das colunas da visão do streamer, em px: pessoas à esquerda, acontecimentos à direita.
 * O mapa enquadra e centraliza só no meio (a `GameTablePage` usa como `insets` do `MapStage`).
 */
export const STREAMER_COLUMNS = { left: 240, right: 400 };

/** Acontecimentos esperando a câmera (os mais antigos saem: a transmissão mostra o que é recente). */
const MAX_QUEUE = 4;
/** Cartões na coluna da direita ao mesmo tempo (o mais novo em cima). */
const MAX_FEED = 3;
/** Segundos a mais que um cartão fica na coluna, além do tempo da câmera. */
const FEED_EXTRA_SECONDS = 4;
/** Ícone da legenda de cada acontecimento. */
const FOCUS_ICONS: Record<StreamerEvent, string> = {
  rolls: 'casino',
  moves: 'directions_run',
  drops: 'inventory_2',
  down: 'skull',
  fx: 'auto_awesome',
  pings: 'my_location',
};

/** Cartão da coluna da direita: uma rolagem ou a legenda de um acontecimento. */
interface FeedItem {
  id: number;
  kind: StreamerEvent;
  label: string;
  message?: ChatMessage;
}

/**
 * Diretor da visão do Modo Streamer (só na aba `/mesa-online/:id/transmissao`).
 *
 * - **Câmera:** acha o que acabou de acontecer (`streamerFocuses`, comparando cada estado com o
 *   anterior; efeitos e pings pelos eventos da sala), põe numa fila e mostra um de cada vez — o
 *   `MapStage` desliza e dá zoom até lá, segura `holdSeconds` e volta à vista base. Token andando
 *   é seguido: enquanto o mesmo grupo anda, a câmera acompanha e o tempo recomeça.
 * - **Direita:** rolagens (o cartão grande) e legendas dos outros acontecimentos, sem esperar a
 *   câmera; somem sozinhos.
 * - **Esquerda:** quem está na mesa, o mestre no topo, cada um com o quadrado onde ficará a câmera
 *   (por enquanto, a inicial) e o microfone ligado.
 *
 * Vista base: câmera `auto` = a vista que o mestre mandou mostrar ou o mapa inteiro; `follow` = o
 * token escolhido; `fixed` = a câmera não se move (os cartões aparecem igual).
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-streamer-overlay',
  imports: [MatIconModule, RollCard],
  host: { class: 'pointer-events-none absolute inset-0 z-10 block' },
  template: `
    <!-- Esquerda: o mestre no topo e os jogadores embaixo (o quadrado é o lugar da câmera) -->
    <aside class="absolute bottom-4 left-4 top-4 flex flex-col gap-3 overflow-hidden" [style.width.px]="columns.left - 32" aria-label="Pessoas na mesa">
      @for (p of people(); track p.userId) {
        <figure class="glass flex flex-col overflow-hidden rounded-xl shadow-xl shadow-black/40 animate-fade-in" [attr.data-user]="p.userId">
          <div class="relative grid aspect-video place-items-center bg-ink-950/80">
            <span
              class="grid size-14 place-items-center rounded-full bg-ink-700 font-display text-2xl text-star-300 ring-2"
              [class]="p.role === 'gm' ? 'ring-astral-400' : 'ring-white/15'"
              aria-hidden="true"
              >{{ initialOf(p.name) }}</span
            >
            <mat-icon class="absolute right-2 top-2 !size-4 !text-[16px] text-slate-600" aria-hidden="true">videocam_off</mat-icon>
          </div>
          <figcaption class="flex items-center gap-2 px-3 py-2">
            <span class="min-w-0 flex-1 truncate font-book text-base text-slate-100">{{ p.name }}</span>
            @if (p.role === 'gm') {
              <span class="inscription shrink-0 text-[10px] text-astral-300">Mestre</span>
            }
            @if (mics().has(p.userId)) {
              <mat-icon class="!size-4 shrink-0 !text-[16px] text-astral-300" aria-label="Microfone ligado">mic</mat-icon>
            }
          </figcaption>
        </figure>
      }
    </aside>

    <!-- Direita: rolagens e acontecimentos, o mais novo em cima -->
    <section class="absolute bottom-4 right-4 top-4 flex flex-col gap-3 overflow-hidden" [style.width.px]="columns.right - 32" aria-live="polite">
      @for (item of feed(); track item.id) {
        @if (item.message) {
          <app-roll-card class="glass block rounded-xl shadow-xl shadow-black/40 animate-fade-in" [message]="item.message" [large]="true" />
        } @else {
          <p class="glass flex items-center gap-3 rounded-xl px-5 py-3 font-display text-xl text-star-300 shadow-xl shadow-black/40 animate-fade-in">
            <mat-icon class="!size-6 shrink-0 !text-[24px] text-astral-300">{{ iconOf(item.kind) }}</mat-icon>
            <span class="min-w-0">{{ item.label }}</span>
          </p>
        }
      }
    </section>
  `,
})
export class StreamerOverlay {
  readonly session = inject(TableSessionService);
  /** Mapa da página (a câmera que este diretor move). */
  readonly map = input.required<MapStage>();

  readonly columns = STREAMER_COLUMNS;
  readonly settings = this.session.streamerSettings;
  /** Pessoas na mesa (a visão do streamer não está na lista); o servidor já põe o mestre primeiro. */
  readonly people = this.session.presence;
  readonly mics = computed(() => micUsers(this.session.voices()));
  /** Cartões da coluna da direita. */
  readonly feed = signal<readonly FeedItem[]>([]);

  // --- Câmera ---------------------------------------------------------------------------
  /** Acontecimento em que a câmera está agora. */
  private current: StreamerFocus | null = null;
  private queue: StreamerFocus[] = [];
  private holdTimer?: ReturnType<typeof setTimeout>;
  private readonly feedTimers = new Set<ReturnType<typeof setTimeout>>();
  private feedId = 0;
  private prev: StreamerSnapshot | null = null;
  /** Vista que o mestre mandou mostrar (base da câmera automática); null = mapa inteiro. */
  private baseView: StreamerView | null = null;

  /** Token seguido na câmera `follow` (posição; muda só quando ele anda). */
  private readonly followed = computed<Point | null>(
    () => {
      const { camera, followTokenId } = this.settings();
      if (camera !== 'follow' || !followTokenId) return null;
      const token = this.session.resolvedTokens().find((t) => t.placement.id === followTokenId);
      return token ? { x: token.placement.x, y: token.placement.y } : null;
    },
    { equal: (a, b) => a?.x === b?.x && a?.y === b?.y },
  );

  constructor() {
    // Cada estado novo: o que mudou desde o anterior vira acontecimento
    effect(() => {
      if (!this.session.loaded()) return;
      const state = this.session.tableState();
      const tokens = this.session.resolvedTokens();
      untracked(() => {
        const focuses = streamerFocuses(this.prev, state, tokens, this.settings());
        const sceneChanged = this.prev && this.prev.sceneId !== state.activeSceneId;
        this.prev = streamerSnapshot(state, tokens);
        if (sceneChanged) this.resetScene();
        this.show(focuses);
      });
    });

    // Efeito lançado e ping (chegam pelos eventos da sala): a câmera centraliza neles
    effect(() => {
      const fx = this.session.remoteFx();
      if (!fx) return;
      untracked(() => {
        if (this.settings().events.fx) this.show([{ kind: 'fx', at: midpoint(fx.from, fx.to), label: '' }]);
      });
    });
    effect(() => {
      const ping = this.session.remotePing();
      if (!ping) return;
      untracked(() => {
        if (this.settings().events.pings) this.show([{ kind: 'pings', at: ping, label: '' }]);
      });
    });

    // Vista mandada pelo mestre: vira a base da câmera
    effect(() => {
      const sent = this.session.streamerView();
      if (!sent) return;
      untracked(() => {
        this.baseView = sent.view;
        if (!this.current) this.goBase();
      });
    });

    // Mudou o modo da câmera ou o token seguido andou: volta à base (se nada estiver em foco)
    effect(() => {
      const camera = this.settings().camera;
      const followed = this.followed();
      untracked(() => {
        if (!this.current) this.goBase(camera, followed);
      });
    });

    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.holdTimer);
      this.feedTimers.forEach((t) => clearTimeout(t));
    });
  }

  iconOf(kind: StreamerEvent): string {
    return FOCUS_ICONS[kind];
  }

  /** Primeira letra do nome (o quadrado da câmera, enquanto não há vídeo). */
  initialOf(name: string): string {
    return name.trim().charAt(0).toUpperCase() || '?';
  }

  // --- Acontecimentos -------------------------------------------------------------------

  /** Cartões vão direto para a coluna; os que têm lugar no mapa vão para a câmera. */
  private show(focuses: StreamerFocus[]): void {
    for (const focus of focuses) {
      if (focus.message ? this.settings().showRolls : focus.label) this.addFeed(focus);
      if (focus.at) this.enqueue(focus);
    }
  }

  private addFeed(focus: StreamerFocus): void {
    const item: FeedItem = { id: ++this.feedId, kind: focus.kind, label: focus.label, message: focus.message };
    this.feed.update((list) => [item, ...list].slice(0, MAX_FEED));
    const timer = setTimeout(() => {
      this.feedTimers.delete(timer);
      this.feed.update((list) => list.filter((i) => i.id !== item.id));
    }, (this.settings().holdSeconds + FEED_EXTRA_SECONDS) * 1000);
    this.feedTimers.add(timer);
  }

  // --- Câmera ---------------------------------------------------------------------------

  private enqueue(focus: StreamerFocus): void {
    // O mesmo grupo de tokens andando: a câmera acompanha e o tempo recomeça
    if (focus.follow && this.current?.follow === focus.follow) {
      this.current = focus;
      this.point(focus);
      this.hold();
      return;
    }
    // Na fila, um movimento só por grupo (o mais recente)
    this.queue = [...this.queue.filter((q) => !focus.follow || q.follow !== focus.follow), focus].slice(-MAX_QUEUE);
    if (!this.current) this.next();
  }

  /** Câmera no próximo acontecimento (ou de volta à base quando a fila acaba). */
  private next(): void {
    clearTimeout(this.holdTimer);
    this.current = this.queue.shift() ?? null;
    if (!this.current) {
      this.goBase();
      return;
    }
    this.point(this.current);
    this.hold();
  }

  private point(focus: StreamerFocus): void {
    if (focus.at && this.settings().camera !== 'fixed') this.map().focusOn(focus.at);
  }

  private hold(): void {
    clearTimeout(this.holdTimer);
    this.holdTimer = setTimeout(() => this.next(), this.settings().holdSeconds * 1000);
  }

  /** Câmera na vista base do modo atual. */
  private goBase(camera = this.settings().camera, followed = this.followed()): void {
    if (camera === 'fixed') return;
    if (camera === 'follow' && followed) this.map().focusOn(followed);
    else if (this.baseView) this.map().showView(this.baseView);
    else this.map().overview();
  }

  /** Outra cena: a fila e a vista mandada eram da anterior. */
  private resetScene(): void {
    clearTimeout(this.holdTimer);
    this.queue = [];
    this.baseView = null;
    this.current = null;
  }
}

function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}
