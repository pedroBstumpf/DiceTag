import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { SoundZone } from '../../../../../core/models/table-session.model';

/** Área sendo desenhada (centro e raio, ainda sem id). */
export interface SoundZoneDraft {
  cx: number;
  cy: number;
  r: number;
}

/**
 * Camada das áreas de som ambiente (SVG, dentro do "mundo"), mostrada só ao mestre com a
 * ferramenta Som ambiente ligada. Cada área é um círculo em ouro translúcido, mais forte no centro
 * (como o volume), com o ponto do centro e o nome do som; a selecionada ganha contorno claro e a
 * alça do raio. Não recebe ponteiro: criar, selecionar, mover e mudar o raio são roteados pelo
 * map-stage.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-sound-zones-layer',
  host: { class: 'pointer-events-none absolute left-0 top-0' },
  template: `
    <svg class="absolute left-0 top-0 overflow-visible" width="1" height="1" fill="none">
      <defs>
        <!-- Ouro mais forte no centro e sumindo na borda: o mesmo desenho do volume -->
        <radialGradient id="sound-zone-fill">
          <stop offset="0%" stop-color="#d9b25f" stop-opacity="0.32" />
          <stop offset="100%" stop-color="#d9b25f" stop-opacity="0.03" />
        </radialGradient>
      </defs>

      @for (zone of zones(); track zone.id) {
        @let selected = zone.id === selectedId();
        <circle
          [attr.cx]="zone.cx"
          [attr.cy]="zone.cy"
          [attr.r]="zone.r"
          fill="url(#sound-zone-fill)"
          [attr.stroke]="selected ? '#f4ead3' : '#d9b25f'"
          [attr.stroke-width]="ui(selected ? 2.5 : 1.5)"
          [attr.stroke-dasharray]="selected ? null : dash()"
        />
        <!-- Centro (clicar aqui seleciona e arrasta a área) -->
        <circle [attr.cx]="zone.cx" [attr.cy]="zone.cy" [attr.r]="ui(7)" fill="#1f140d" [attr.stroke]="selected ? '#f4ead3' : '#d9b25f'" [attr.stroke-width]="ui(2)" />
        <circle [attr.cx]="zone.cx" [attr.cy]="zone.cy" [attr.r]="ui(2.5)" [attr.fill]="selected ? '#f4ead3' : '#d9b25f'" />
        <text
          [attr.x]="zone.cx"
          [attr.y]="zone.cy + ui(22)"
          text-anchor="middle"
          fill="#f4ead3"
          stroke="#1f140d"
          paint-order="stroke"
          [attr.stroke-width]="ui(3)"
          [attr.font-size]="ui(12)"
          font-family="Inter, sans-serif"
        >
          {{ nameOf(zone) }}
        </text>
        <!-- Alça do raio (só na selecionada) -->
        @if (selected) {
          <circle [attr.cx]="zone.cx + zone.r" [attr.cy]="zone.cy" [attr.r]="ui(6)" fill="#1f140d" stroke="#f4ead3" [attr.stroke-width]="ui(2)" />
        }
      }

      <!-- Área em construção -->
      @if (draft(); as d) {
        <circle [attr.cx]="d.cx" [attr.cy]="d.cy" [attr.r]="d.r" fill="url(#sound-zone-fill)" stroke="#f4ead3" [attr.stroke-width]="ui(2)" />
      }
    </svg>
  `,
})
export class SoundZonesLayer {
  readonly zones = input.required<readonly SoundZone[]>();
  readonly draft = input<SoundZoneDraft | null>(null);
  readonly selectedId = input<string | null>(null);
  readonly scale = input.required<number>();
  /** Nome de cada som da mesa (id → nome). */
  readonly names = input.required<ReadonlyMap<string, string>>();

  /** Tamanho em px do mundo que aparece com `screenPx` na tela. */
  ui(screenPx: number): number {
    return screenPx / this.scale();
  }

  dash(): string {
    return `${this.ui(8)} ${this.ui(5)}`;
  }

  nameOf(zone: SoundZone): string {
    return this.names().get(zone.entryId) ?? '';
  }
}
