import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import {
  STREAMER_EVENTS,
  STREAMER_MAX_HOLD,
  STREAMER_MIN_HOLD,
  StreamerCamera,
  StreamerEvent,
  StreamerSettings,
} from '../../../../core/models/table-session.model';
import { TableSessionService } from '../../services/table-session.service';
import { MapStage } from '../map-stage/map-stage';

/** Opções de câmera do painel. */
const CAMERAS: readonly { id: StreamerCamera; label: string; icon: string; hint: string }[] = [
  { id: 'auto', label: 'Automática', icon: 'motion_photos_auto', hint: 'Vai até cada acontecimento e volta à vista geral (ou à que você mandou mostrar).' },
  { id: 'follow', label: 'Seguir token', icon: 'my_location', hint: 'Acompanha um token; os acontecimentos aparecem e a câmera volta a ele.' },
  { id: 'fixed', label: 'Parada', icon: 'videocam', hint: 'A câmera não se move; as rolagens e legendas aparecem igual.' },
];

/**
 * Painel do Modo Streamer (janela da mesa online, só o mestre): abre a visão do streamer numa aba
 * nova e controla o que ela faz. A configuração fica gravada na mesa (`setStreamer`) e chega à aba
 * do streamer pelo estado; "Mostrar o que estou vendo" manda a vista atual do mestre pela sala.
 * Fichas, itens, documentos e mapas vão à transmissão pelo botão de TV da barra de cada janela
 * (`GameTablePage.toggleShowcase`); aqui fica só o "Parar de mostrar".
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-streamer-panel',
  imports: [MatButtonModule, MatIconModule],
  host: { class: 'block h-full overflow-y-auto' },
  template: `
    @let s = settings();
    <div class="flex flex-col gap-4 p-4 text-sm">
      <p class="text-slate-300">
        A visão do streamer mostra só o mapa, com o que os jogadores veem, e leva a câmera até o que acontece. Abra-a e
        capture a janela dela no OBS. Ela fica muda: o som da transmissão sai desta aba.
      </p>
      <button mat-flat-button type="button" (click)="openTab()">
        <mat-icon>open_in_new</mat-icon>
        Abrir a visão do streamer
      </button>

      <!-- Janela mostrada na transmissão (botão de TV na barra de cada ficha, item, documento ou mapa) -->
      <section class="flex flex-col gap-2 rounded-lg bg-ink-950/40 p-3 ring-1 ring-white/5">
        <h3 class="sheet-label">Mostrar uma ficha ou item</h3>
        <p class="text-xs text-slate-400">
          Abra a ficha, o item, o documento ou o mapa e clique no botão
          <mat-icon class="!size-4 align-middle !text-[16px] text-astral-300" aria-hidden="true">live_tv</mat-icon>
          na barra da janela: ele aparece no meio da transmissão, só para ler. Clique de novo para tirar.
        </p>
        @if (session.showcase()) {
          <button mat-stroked-button type="button" (click)="session.setShowcase(null)">
            <mat-icon>cancel_presentation</mat-icon>
            Parar de mostrar a janela
          </button>
        }
      </section>

      <div class="divider-gem"><i></i></div>

      <!-- Câmera -->
      <section class="flex flex-col gap-2" aria-labelledby="streamer-camera">
        <h3 id="streamer-camera" class="sheet-label">Câmera</h3>
        <div class="grid grid-cols-3 gap-1.5" role="group" aria-labelledby="streamer-camera">
          @for (c of cameras; track c.id) {
            <button
              type="button"
              class="flex flex-col items-center gap-1 rounded-lg px-2 py-2 text-xs ring-1 transition-colors"
              [class]="s.camera === c.id ? 'bg-astral-400 text-ink-950 ring-astral-500' : 'text-slate-300 ring-white/10 hover:bg-white/5'"
              [attr.aria-pressed]="s.camera === c.id"
              (click)="update({ camera: c.id })"
            >
              <mat-icon class="!size-5 !text-[20px]">{{ c.icon }}</mat-icon>
              {{ c.label }}
            </button>
          }
        </div>
        <p class="text-xs text-slate-600">{{ cameraHint() }}</p>
        @if (s.camera === 'follow') {
          <label class="flex flex-col gap-1">
            <span class="sheet-label">Token seguido</span>
            <select class="sheet-input" (change)="chooseToken($event)">
              <option value="" [selected]="!s.followTokenId">Escolha um token da cena</option>
              @for (t of tokens(); track t.id) {
                <option [value]="t.id" [selected]="t.id === s.followTokenId">{{ t.name }}</option>
              }
            </select>
          </label>
        }
      </section>

      <!-- Acontecimentos -->
      <section class="flex flex-col gap-2" aria-labelledby="streamer-events">
        <h3 id="streamer-events" class="sheet-label">A câmera vai até</h3>
        @for (e of events; track e.id) {
          <label class="flex items-center gap-2 text-slate-200">
            <input type="checkbox" class="size-4 accent-astral-400" [checked]="s.events[e.id]" (change)="toggleEvent(e.id, $event)" />
            {{ e.label }}
          </label>
        }
        <label class="mt-1 flex items-center gap-2 text-slate-200">
          <input type="checkbox" class="size-4 accent-astral-400" [checked]="s.showRolls" (change)="toggleRolls($event)" />
          Mostrar o cartão de cada rolagem na tela
        </label>
      </section>

      <!-- Tempo em cada acontecimento -->
      <label class="flex flex-col gap-1">
        <span class="sheet-label">Tempo em cada acontecimento: {{ s.holdSeconds }} s</span>
        <input
          type="range"
          class="accent-astral-400"
          [min]="minHold"
          [max]="maxHold"
          step="1"
          [value]="s.holdSeconds"
          (change)="setHold($event)"
        />
      </label>

      <div class="divider-gem"><i></i></div>

      <!-- Vista mandada pelo mestre -->
      <section class="flex flex-col gap-2">
        <button mat-stroked-button type="button" (click)="showMyView()">
          <mat-icon>visibility</mat-icon>
          Mostrar ao streamer o que estou vendo
        </button>
        <button mat-button type="button" (click)="session.sendStreamerView(null)">
          <mat-icon>zoom_out_map</mat-icon>
          Voltar à vista geral
        </button>
        <p class="text-xs text-slate-600">Na câmera automática, a vista mandada fica como base até você voltar à vista geral.</p>
      </section>
    </div>
  `,
})
export class StreamerPanel {
  readonly session = inject(TableSessionService);
  /** Mesa online aberta (para o endereço da visão do streamer). */
  readonly tableId = input.required<string>();
  /** Mapa desta tela (a vista que "Mostrar o que estou vendo" manda). */
  readonly map = input<MapStage>();

  readonly cameras = CAMERAS;
  readonly events = STREAMER_EVENTS;
  readonly minHold = STREAMER_MIN_HOLD;
  readonly maxHold = STREAMER_MAX_HOLD;
  readonly settings = this.session.streamerSettings;
  readonly cameraHint = computed(() => CAMERAS.find((c) => c.id === this.settings().camera)?.hint ?? '');
  /** Tokens da cena aberta (para seguir um). */
  readonly tokens = computed(() => this.session.resolvedTokens().map((t) => ({ id: t.placement.id, name: t.name })));

  openTab(): void {
    window.open(`/mesa-online/${encodeURIComponent(this.tableId())}/transmissao`, '_blank');
  }

  update(patch: Partial<StreamerSettings>): void {
    this.session.setStreamerSettings({ ...this.settings(), ...patch });
  }

  toggleEvent(id: StreamerEvent, event: Event): void {
    this.update({ events: { ...this.settings().events, [id]: (event.target as HTMLInputElement).checked } });
  }

  toggleRolls(event: Event): void {
    this.update({ showRolls: (event.target as HTMLInputElement).checked });
  }

  setHold(event: Event): void {
    this.update({ holdSeconds: (event.target as HTMLInputElement).valueAsNumber });
  }

  chooseToken(event: Event): void {
    const id = (event.target as HTMLSelectElement).value;
    const { followTokenId: _old, ...rest } = this.settings();
    this.session.setStreamerSettings(id ? { ...rest, followTokenId: id } : rest);
  }

  showMyView(): void {
    const map = this.map();
    if (map) this.session.sendStreamerView(map.currentView());
  }
}
