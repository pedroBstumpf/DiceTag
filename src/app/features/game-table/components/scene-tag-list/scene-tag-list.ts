import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { SCENE_TAG_MAX_LEVEL, SCENE_TAG_MIN_LEVEL, SCENE_TAG_NAME_MAX, SceneTag } from '../../../../core/models/table-session.model';
import { TableSessionService } from '../../services/table-session.service';
import { SCENE_TAG_ICON } from '../../utils/system-components';
import { LevelDiamond } from '../level-diamond/level-diamond';

/** Ícone dos Rótulos de Cena (definido com os Componentes de Sistema; reexportado aqui para quem já o usa). */
export { SCENE_TAG_ICON };

/**
 * Lista dos Rótulos de Cena da cena aberta (janela aberta pelo botão da barra esquerda): as
 * condições da cena, com nome e nível de 1 a 12, que entram na janela de rolagem de quem está
 * nela (bônus, penalidade ou fora). Mestre: cria (nome + nível, Enter), renomeia, muda o nível no
 * losango e exclui. Jogador: a mesma lista, só leitura. O nome vai no `change` (ao sair do campo).
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-scene-tag-list',
  imports: [MatIconModule, MatTooltipModule, LevelDiamond],
  templateUrl: './scene-tag-list.html',
  host: { class: 'flex h-full flex-col' },
})
export class SceneTagList {
  readonly session = inject(TableSessionService);

  protected readonly nameMax = SCENE_TAG_NAME_MAX;
  protected readonly maxLevel = SCENE_TAG_MAX_LEVEL;
  protected readonly icon = SCENE_TAG_ICON;

  readonly isGm = computed(() => this.session.role() === 'gm');
  /** Nome da cena aberta (null = nenhuma cena: não há onde guardar os rótulos). */
  readonly sceneName = computed(() => this.session.activeScene()?.name ?? null);

  // --- Novo rótulo (mestre) --------------------------------------------------

  /** Nome digitado e nível escolhido para o próximo rótulo. */
  readonly draftName = signal('');
  readonly draftLevel = signal(SCENE_TAG_MIN_LEVEL);

  /** Cria o rótulo com o nome e o nível do formulário e limpa o nome (o nível fica, para criar vários iguais). */
  add(): void {
    if (this.session.addSceneTag(this.draftName(), this.draftLevel())) this.draftName.set('');
  }

  // --- Edição (mestre) -------------------------------------------------------

  /** Novo nome (vazio volta ao anterior). */
  rename(tag: SceneTag, input: HTMLInputElement): void {
    const name = input.value.trim();
    if (!name) {
      input.value = tag.name;
      return;
    }
    if (name !== tag.name) this.session.updateSceneTag(tag.id, { name });
  }

  setLevel(tag: SceneTag, level: number): void {
    if (level !== tag.level) this.session.updateSceneTag(tag.id, { level });
  }

  remove(tag: SceneTag): void {
    this.session.removeSceneTag(tag.id);
  }
}
