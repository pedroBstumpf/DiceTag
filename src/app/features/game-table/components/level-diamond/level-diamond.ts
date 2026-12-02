import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { MatTooltipModule } from '@angular/material/tooltip';
import { SHEET_MAX_LEVEL } from '../../../../core/models/table-session.model';
import { canStep, stepLevel } from '../../utils/level-step';

/**
 * Nível de um Aspecto ou Defeito da ficha: o número grande dentro de um losango.
 * Clicar na metade de cima sobe 1 nível; na de baixo, desce 1 (regra em `utils/level-step.ts`).
 * Cada metade acende em amarelo ao passar o mouse (ou com o foco do teclado); no limite, não responde.
 * `negative` (Defeito): losango vermelho, valores −1 a −max, e subir deixa o defeito mais forte.
 * `step`: quanto vale cada nível no número exibido (guilda: 2); o valor emitido continua em níveis guardados.
 * Dentro do `fieldset` desabilitado da ficha (só leitura), os botões não respondem nem acendem.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-level-diamond',
  imports: [MatTooltipModule],
  host: { class: 'relative inline-block size-9 shrink-0', role: 'group', '[attr.aria-label]': 'label() + ": " + shown()' },
  template: `
    <!-- Moldura e fundo -->
    <span class="absolute inset-0 [clip-path:polygon(50%_0,100%_50%,50%_100%,0_50%)]" [class]="negative() ? 'bg-red-400' : 'bg-astral-400'"></span>
    <span class="absolute inset-[2px] bg-ink-900 [clip-path:polygon(50%_0,100%_50%,50%_100%,0_50%)]"></span>

    <!-- Metade de cima: sobe -->
    <button
      type="button"
      class="absolute left-[2px] right-[2px] top-[2px] h-[calc(50%-2px)] outline-none transition-colors [clip-path:polygon(50%_0,100%_100%,0_100%)] enabled:hover:bg-amber-300/45 enabled:focus-visible:bg-amber-300/45 enabled:cursor-pointer"
      [disabled]="!canStep(1)"
      [attr.aria-label]="'Subir ' + label().toLowerCase()"
      matTooltip="Subir nível"
      matTooltipPosition="above"
      (click)="step1(1)"
    ></button>

    <!-- Metade de baixo: desce -->
    <button
      type="button"
      class="absolute bottom-[2px] left-[2px] right-[2px] h-[calc(50%-2px)] outline-none transition-colors [clip-path:polygon(0_0,100%_0,50%_100%)] enabled:hover:bg-amber-300/45 enabled:focus-visible:bg-amber-300/45 enabled:cursor-pointer"
      [disabled]="!canStep(-1)"
      [attr.aria-label]="'Baixar ' + label().toLowerCase()"
      matTooltip="Baixar nível"
      matTooltipPosition="below"
      (click)="step1(-1)"
    ></button>

    <!-- Número (não recebe o mouse: os cliques vão para as metades) -->
    <span
      class="pointer-events-none absolute inset-0 grid place-items-center font-display text-sm font-bold tabular-nums"
      [class]="negative() ? 'text-red-200' : 'text-star-300'"
      aria-hidden="true"
    >{{ shown() }}</span>
  `,
})
export class LevelDiamond {
  /** Nível guardado (negativo quando `negative`). */
  readonly value = input.required<number>();
  readonly max = input(SHEET_MAX_LEVEL);
  /** Defeito: losango vermelho, −1 a −max. */
  readonly negative = input(false);
  /** Quanto vale cada nível no número exibido (padrão 1; guilda 2). */
  readonly step = input(1);
  /** Nome do que tem o nível (ex.: "Nível do aspecto"), para leitores de tela. */
  readonly label = input('Nível');
  /** Novo nível guardado, depois de subir ou descer 1. */
  readonly picked = output<number>();

  /** Número exibido, com o sinal de menos tipográfico. */
  readonly shown = computed(() => String(this.value() * this.step()).replace('-', '−'));

  // --- Ações ---

  canStep(dir: 1 | -1): boolean {
    return canStep(this.value(), dir, this.max());
  }

  step1(dir: 1 | -1): void {
    if (!this.canStep(dir)) return;
    this.picked.emit(stepLevel(this.value(), dir, this.negative(), this.max()));
  }
}
