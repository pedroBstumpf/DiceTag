import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { SKILL_ICON } from '../skill-card/skill-card';

/**
 * Lembrete das Habilidades dos Aspectos usados numa rolagem: o ícone da lista e os nomes delas.
 * Só lembra que elas existem (ainda não entram na conta). Usado no painel "Rolar" e, ao usar uma
 * Automação, acima da barra de ações.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-skill-reminder',
  imports: [MatIconModule],
  host: { class: 'block', role: 'status' },
  template: `
    <div class="flex items-start gap-2 rounded-lg bg-astral-500/10 px-2.5 py-2 ring-1 ring-astral-400/40">
      <mat-icon class="!size-5 shrink-0 !text-[20px] text-astral-300">{{ icon }}</mat-icon>
      <div class="min-w-0 leading-tight">
        <p class="sheet-label !text-astral-300">{{ names().length > 1 ? 'Habilidades deste aspecto' : 'Habilidade deste aspecto' }}</p>
        <p class="mt-0.5 font-book text-sm text-star-300">{{ names().join(' · ') }}</p>
      </div>
    </div>
  `,
})
export class SkillReminder {
  protected readonly icon = SKILL_ICON;
  readonly names = input.required<string[]>();
}
