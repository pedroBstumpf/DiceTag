import { ChangeDetectionStrategy, Component, ElementRef, Injector, afterNextRender, computed, inject, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Skill, SKILL_NAME_MAX, SKILL_TEXT_MAX, SkillText } from '../../../../core/models/skill.model';
import { TableSessionService } from '../../services/table-session.service';
import { skillModifiers, skillName } from '../../utils/skills';
import { SkillCard } from '../skill-card/skill-card';

/** Campo de texto de um nível. */
type SkillField = keyof SkillText;

/**
 * Lista de Habilidades da mesa (janela aberta pelo botão da barra esquerda). Uma por mesa.
 * Mestre: cria, edita (nome de uma palavra, Nível 1 e Nível 2 com Efeito e Contra Efeito) e exclui.
 * Jogador: os mesmos cards, só leitura (`SkillCard`). Textos vão no `change` (ao sair do campo),
 * não a cada tecla. Modificadores são escritos no texto (`@+2`, `@x2`…) e aparecem destacados.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-skill-list',
  imports: [MatIconModule, MatTooltipModule, SkillCard],
  templateUrl: './skill-list.html',
  host: { class: 'flex h-full flex-col' },
})
export class SkillList {
  readonly session = inject(TableSessionService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected readonly nameMax = SKILL_NAME_MAX;
  protected readonly textMax = SKILL_TEXT_MAX;
  protected readonly levels = [1, 2] as const;

  readonly isGm = computed(() => this.session.role() === 'gm');
  readonly query = signal('');

  /** Habilidades filtradas pela busca (nome ou textos, sem diferenciar acentos), em ordem alfabética. */
  readonly shown = computed(() => {
    const q = fold(this.query().trim());
    const list = [...this.session.skills()].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    if (!q) return list;
    return list.filter((s) => fold([s.name, s.level1.effect, s.level1.counter, s.level2.effect, s.level2.counter].join(' ')).includes(q));
  });

  // --- Edição (mestre) -------------------------------------------------------

  /** Cria uma Habilidade e já põe o foco no nome dela (com o texto selecionado, para trocar). */
  add(): void {
    this.query.set('');
    const skill = this.session.addSkill();
    if (!skill) return;
    afterNextRender(
      () => {
        const input = this.host.nativeElement.querySelector<HTMLInputElement>(`[data-skill-name="${skill.id}"]`);
        input?.scrollIntoView({ block: 'nearest' });
        input?.select();
      },
      { injector: this.injector },
    );
  }

  /** Tira os espaços enquanto digita (o nome é uma palavra só). */
  onNameInput(input: HTMLInputElement): void {
    const clean = skillName(input.value);
    if (clean !== input.value) input.value = clean;
  }

  rename(skill: Skill, input: HTMLInputElement): void {
    const name = skillName(input.value);
    if (!name) {
      input.value = skill.name;
      return;
    }
    if (name !== skill.name) this.session.updateSkill(skill.id, { name });
  }

  textOf(skill: Skill, level: 1 | 2): SkillText {
    return level === 1 ? skill.level1 : skill.level2;
  }

  setText(skill: Skill, level: 1 | 2, field: SkillField, value: string): void {
    const current = this.textOf(skill, level);
    if (current[field] === value) return;
    const text = { ...current, [field]: value };
    this.session.updateSkill(skill.id, level === 1 ? { level1: text } : { level2: text });
  }

  /** Modificadores lidos no texto (prévia para o mestre conferir a escrita). */
  modifiersOf(text: string): string[] {
    return skillModifiers(text).map((m) => m.op + String(m.value).replace('.', ','));
  }

  remove(skill: Skill): void {
    if (confirm(`Excluir a Habilidade "${skill.name}"? Ela sai de todas as fichas desta mesa.`)) this.session.removeSkill(skill.id);
  }
}

/** Minúsculas e sem acentos, para a busca. */
function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('pt-BR');
}
