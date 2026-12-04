import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ChatMessage, ROLL_OUTCOMES, RollOutcome, RollResult } from '../../../../core/models/table-session.model';
import { characterModifier, finalPower, formatModifier, powerBase, powerModifier } from '../../utils/dice';

/** Como cada resultado do 2d12 muda o modificador no Poder Final (dica do cartão). */
const POWER_RULES: Partial<Record<RollOutcome, string>> = {
  'critical-failure': 'Falha crítica: modificador negativo, no mínimo −2',
  failure: 'Falha: o modificador vira 1',
  partial: 'Sucesso parcial: metade do modificador, arredondada para cima',
  success: 'Sucesso: o modificador inteiro',
  'critical-success': 'Sucesso crítico: o dobro do modificador',
};

/**
 * Cartão de uma rolagem: resultado grande no topo, dados e total no centro e, embaixo, o
 * modificador do personagem e o dos itens equipados, separados por ícones, e o Poder Final em
 * destaque (só 2d12; regra em `finalPower`, `utils/dice.ts`). Usado no chat e, maior (`large`),
 * na visão do Modo Streamer.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-roll-card',
  imports: [DatePipe, MatIconModule, MatTooltipModule],
  template: `
    @let m = message();
    @if (m.roll; as roll) {
      @let o = outcome();
      @let big = large();
      <article class="flex flex-col items-center text-center ring-1" [class]="(big ? 'gap-3 rounded-xl px-6 pb-3 pt-5 ' : 'gap-2 rounded-lg px-2.5 pb-2 pt-3 ') + o.ring">
        <p class="font-display leading-tight tracking-wide" [class]="(big ? 'text-4xl ' : 'text-xl ') + o.text">{{ o.label }}</p>

        <!-- Dados rolados e total -->
        <div class="flex items-center justify-center gap-1.5">
          @for (d of roll.rolls; track $index) {
            <span
              class="grid place-items-center rounded-md bg-ink-950/70 font-semibold tabular-nums text-slate-100 ring-1 ring-white/10"
              [class]="big ? 'size-14 text-2xl' : 'size-9 text-base'"
              >{{ d }}</span
            >
          }
          <span class="px-0.5 text-slate-500">=</span>
          <span class="font-display tabular-nums text-star-300" [class]="big ? 'text-6xl' : 'text-3xl'">{{ roll.total }}</span>
        </div>

        <!-- Modificadores: etiquetas do personagem (com o fixo) e etiquetas dos itens equipados -->
        <div class="flex items-center justify-center gap-3 tabular-nums" [class]="big ? 'text-base' : 'text-xs'">
          <span class="flex items-center gap-1 text-astral-200" matTooltip="Modificador do personagem (fixo + tags, defeitos e etiquetas)">
            <mat-icon class="!size-4 !text-[16px] text-astral-300">person</mat-icon>
            {{ characterModifier() }}
          </span>
          @let added = roll.itemsAdded !== false;
          <span
            class="flex items-center gap-1"
            [class]="added ? 'text-emerald-200' : 'text-slate-300'"
            [matTooltip]="added ? 'Etiquetas dos itens equipados (somadas ao total)' : 'Etiquetas dos itens equipados (fora do total, somadas ao Poder Final)'"
          >
            <mat-icon class="!size-4 !text-[16px]" [class]="added ? 'text-emerald-300' : 'text-slate-500'">shield</mat-icon>
            {{ itemModifier() }}
          </span>
          @if (roll.mana) {
            <span class="flex items-center gap-1 text-violet-200" matTooltip="Espírito gasto (Custo escolhido para o Aspecto mágico)">
              <mat-icon class="icon-filled !size-4 !text-[16px] text-violet-300">auto_awesome</mat-icon>
              −{{ roll.mana }}
            </span>
          }
        </div>

        <!-- Poder Final (só 2d12): personagem + itens (sempre), ajustado pelo resultado -->
        @if (power(); as p) {
          <div class="flex items-center gap-2 rounded-lg bg-astral-400/10 px-3 py-1 ring-1 ring-astral-400/50" [matTooltip]="powerHint()">
            <span class="inscription text-astral-300" [class]="big ? 'text-xs' : 'text-[10px]'">Poder Final</span>
            <span class="font-display leading-none tabular-nums text-astral-300" [class]="big ? 'text-4xl' : 'text-2xl'">{{ p }}</span>
          </div>
        }

        <footer class="flex w-full items-center gap-1.5 border-t border-white/5 pt-1.5" [class]="big ? 'text-sm' : 'text-[11px]'">
          <mat-icon class="!size-3.5 !text-[14px] text-amber-300">{{ roll.icon }}</mat-icon>
          <span class="min-w-0 flex-1 truncate text-left text-slate-400">
            <strong class="text-star-300">{{ m.author }}</strong> · {{ roll.action }}
          </span>
          <span class="font-semibold uppercase tracking-wider text-slate-500">{{ roll.dice }}</span>
          @if (!big) {
            <time class="text-slate-500">{{ m.at | date: 'HH:mm' }}</time>
          }
        </footer>
      </article>
    }
  `,
})
export class RollCard {
  /** Mensagem do chat com a rolagem (sem `roll`, nada é mostrado). */
  readonly message = input.required<ChatMessage>();
  /** Versão grande, para a transmissão. */
  readonly large = input(false);

  private readonly roll = computed<RollResult | undefined>(() => this.message().roll);
  readonly outcome = computed(() => ROLL_OUTCOMES[this.roll()?.outcome ?? 'neutral']);

  /** Modificador do personagem: tudo menos os itens (fixo + tags dos temas + etiquetas de status). */
  readonly characterModifier = computed(() => {
    const roll = this.roll();
    return (roll && formatModifier(characterModifier(roll))) || '±0';
  });

  /** Modificador das etiquetas dos itens equipados (rolagens antigas: ±0). */
  readonly itemModifier = computed(() => formatModifier(this.roll()?.itemModifier ?? 0) || '±0');

  /** Poder Final como texto ("4", "−2"); null no 3d6, que não tem Poder Final. */
  readonly power = computed(() => {
    const roll = this.roll();
    const power = roll ? finalPower(roll) : null;
    if (power === null) return null;
    return power < 0 ? `−${Math.abs(power)}` : `${power}`;
  });

  /**
   * Dica do Poder Final: a regra do resultado e a conta, com os itens somados ao personagem
   * antes do ajuste ("personagem +4 + itens +2 = +6 → +12").
   */
  readonly powerHint = computed(() => {
    const roll = this.roll();
    if (!roll) return '';
    const modifier = powerBase(roll);
    const sign = (n: number) => formatModifier(n) || '±0';
    const sum = roll.itemModifier ? `personagem ${sign(characterModifier(roll))} + itens ${sign(roll.itemModifier)} = ` : '';
    const rule = modifier === 0 ? 'Modificador 0: valor fixo pelo resultado' : (POWER_RULES[roll.outcome] ?? '');
    return `${rule} (${sum}${sign(modifier)} → ${sign(powerModifier(modifier, roll.outcome))})`;
  });
}
