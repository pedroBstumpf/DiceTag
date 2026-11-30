import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { SHEET_MAX_LEVEL } from '../../../../core/models/table-session.model';

/**
 * Seletor de nível em losangos (padrão: 1 a 6), usado nas relações e nas tags
 * de tema da ficha. Clicar num losango define o nível; os anteriores acendem.
 * `negative` (defeitos): os mesmos losangos, em vermelho, valendo -1 a -6.
 * `reverse`: o primeiro losango fica à direita e o número à esquerda (ex.: abandono do objetivo,
 * que cresce do centro para a esquerda); o número aparece sem sinal.
 * `step`: quanto vale cada losango no número exibido (guilda: 2, de 2 a 12). O valor emitido e o
 * `value` recebido continuam em losangos (1 a 6).
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-level-pips',
  host: { class: 'inline-flex shrink-0 items-center gap-0.5', role: 'radiogroup', '[attr.aria-label]': 'label()' },
  template: `
    @if (reverse()) {
      <span class="mr-1 w-5 text-center text-xs font-semibold tabular-nums" [class]="negative() ? 'text-red-300' : 'text-star-300'">
        {{ size() * step() }}
      </span>
    }
    @for (n of levels(); track n) {
      <button
        type="button"
        role="radio"
        class="grid size-5 place-items-center"
        [attr.aria-checked]="n === size()"
        [attr.aria-label]="'Nível ' + shown(n)"
        [title]="'Nível ' + shown(n)"
        (click)="picked.emit(signed(n))"
      >
        <span class="size-2.5 rotate-45 transition-colors" [class]="pipClass(n)"></span>
      </button>
    }
    @if (!reverse()) {
      <span class="ml-1 w-5 text-center text-xs font-semibold tabular-nums" [class]="negative() ? 'text-red-300' : 'text-star-300'">
        {{ value() * step() }}
      </span>
    }
  `,
})
export class LevelPips {
  /** Nível atual (negativo quando `negative`). */
  readonly value = input.required<number>();
  readonly max = input(SHEET_MAX_LEVEL);
  /** Níveis negativos (defeitos): -1 a -max. */
  readonly negative = input(false);
  readonly label = input('Nível');
  /** Losangos da direita para a esquerda, com o número à esquerda. */
  readonly reverse = input(false);
  /** Quanto vale cada losango no número exibido (padrão 1). */
  readonly step = input(1);
  readonly picked = output<number>();

  readonly levels = computed(() => {
    const list = Array.from({ length: this.max() }, (_, i) => i + 1);
    return this.reverse() ? list.reverse() : list;
  });
  /** Quantos losangos acesos. */
  readonly size = computed(() => Math.abs(this.value()));

  /** Valor do losango n com o sinal do modo. */
  signed(n: number): number {
    return this.negative() ? -n : n;
  }

  /** Valor exibido do losango n (com o sinal e o `step`). */
  shown(n: number): number {
    return this.signed(n) * this.step();
  }

  pipClass(n: number): string {
    if (n > this.size()) return 'bg-white/10 ring-1 ring-white/20 hover:bg-white/25';
    return this.negative() ? 'bg-red-400 shadow-[0_0_6px_rgb(248_113_113)]' : 'bg-astral-300 shadow-[0_0_6px_rgb(232_201_122)]';
  }
}
