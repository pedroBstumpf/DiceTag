import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { Skill, SkillText } from '../../../../core/models/skill.model';
import { SkillTextPart, skillTextParts } from '../../utils/skills';

/** Ícone da lista de Habilidades (barra esquerda, janela, lembrete e fichas). */
export const SKILL_ICON = 'military_tech';

/** Um nível do card, pronto para exibir. */
interface LevelView {
  level: 1 | 2;
  effect: SkillTextPart[];
  counter: SkillTextPart[];
  /** É o nível em que a Habilidade vale no Aspecto (destacado). */
  active: boolean;
}

/**
 * Card de uma Habilidade, só leitura: nome, Nível 1 e Nível 2 (Efeito e Contra Efeito), com os
 * modificadores (`@+2`, `@x2`…) destacados em dourado. `level` destaca o nível em que ela vale no
 * Aspecto (null = nenhum: a lista mostra os dois iguais). Usado na lista (jogador) e nas fichas.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-skill-card',
  imports: [NgTemplateOutlet, MatIconModule],
  host: { class: 'block' },
  template: `
    <div class="mb-2 flex items-center gap-2">
      <mat-icon class="!size-5 shrink-0 !text-[20px] text-astral-300">{{ icon }}</mat-icon>
      <h3 class="min-w-0 flex-1 truncate font-book text-lg text-star-300">{{ skill().name }}</h3>
    </div>
    @for (lv of levels(); track lv.level) {
      <section class="mt-2 rounded-lg p-2 ring-1" [class]="lv.active ? 'bg-astral-500/10 ring-astral-400/40' : 'bg-white/[0.03] ring-white/5'">
        <h4 class="sheet-label mb-1" [class]="lv.active ? '!text-astral-300' : ''">Nível {{ lv.level }}{{ lv.active ? ' · em uso' : '' }}</h4>
        <p class="whitespace-pre-wrap text-xs leading-relaxed text-slate-200">
          <ng-container *ngTemplateOutlet="parts; context: { $implicit: lv.effect, empty: 'Sem efeito escrito.' }" />
        </p>
        <h5 class="sheet-label mb-0.5 mt-2 !text-red-300/80">Contra Efeito</h5>
        <p class="whitespace-pre-wrap text-xs leading-relaxed text-slate-300">
          <ng-container *ngTemplateOutlet="parts; context: { $implicit: lv.counter, empty: 'Sem contra efeito escrito.' }" />
        </p>
      </section>
    }

    <ng-template #parts let-list let-empty="empty">
      @for (part of asParts(list); track $index) {
        @if (part.mod) {
          <span class="rounded bg-astral-500/20 px-1 font-mono font-semibold text-astral-200 ring-1 ring-astral-400/40" title="Modificador sobre o Aspecto">{{ part.text }}</span>
        } @else {
          <span>{{ part.text }}</span>
        }
      } @empty {
        <span class="text-slate-600">{{ empty }}</span>
      }
    </ng-template>
  `,
})
export class SkillCard {
  protected readonly icon = SKILL_ICON;

  readonly skill = input.required<Skill>();
  /** Nível em que a Habilidade vale no Aspecto (null = só mostrar a Habilidade). */
  readonly level = input<1 | 2 | null>(null);

  readonly levels = computed<LevelView[]>(() => {
    const s = this.skill();
    const view = (level: 1 | 2, text: SkillText): LevelView => ({
      level,
      effect: skillTextParts(text.effect),
      counter: skillTextParts(text.counter),
      active: this.level() === level,
    });
    return [view(1, s.level1), view(2, s.level2)];
  });

  /** Tipagem do `let-` do template (o Angular entrega `any`). */
  asParts(list: SkillTextPart[]): SkillTextPart[] {
    return list;
  }
}
