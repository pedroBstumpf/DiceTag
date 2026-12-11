import { ChangeDetectionStrategy, Component, booleanAttribute, computed, inject, input, output, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { SCENE_LAYER_META, TableRole, TableTool } from '../../../../core/models/table-session.model';
import { TableSessionService } from '../../services/table-session.service';
import { DrawMenu } from '../draw-menu/draw-menu';
import { FogMenu } from '../fog-menu/fog-menu';
import { FxMenu } from '../fx-menu/fx-menu';
import { LevelsMenu } from '../levels-menu/levels-menu';
import { SYSTEM_COMPONENTS_ICON, SystemComponentId } from '../../utils/system-components';
import { SoundZoneMenu } from '../sound-zone-menu/sound-zone-menu';
import { SystemComponentsMenu } from '../system-components-menu/system-components-menu';

/** Definição de uma ferramenta exibida na barra. */
export interface ToolDef {
  id: TableTool;
  icon: string;
  label: string;
  /** Tecla de atalho. */
  key: string;
  /** Ainda não implementada (aparece desabilitada). */
  soon?: boolean;
  /** Só o mestre usa (escondida no papel de jogador). */
  gmOnly?: boolean;
}

/** Ferramentas da mesa, na ordem em que aparecem. */
export const TABLE_TOOLS: ToolDef[] = [
  { id: 'select', icon: 'arrow_selector_tool', label: 'Selecionar', key: 'V' },
  { id: 'pan', icon: 'pan_tool', label: 'Mover mapa', key: 'M' },
  { id: 'ruler', icon: 'straighten', label: 'Régua', key: 'R' },
  { id: 'ping', icon: 'my_location', label: 'Ping', key: 'P' },
  { id: 'draw', icon: 'draw', label: 'Desenhar', key: 'D' },
  { id: 'fog', icon: 'cloud', label: 'Névoa de guerra', key: 'F', gmOnly: true },
  { id: 'note', icon: 'sticky_note_2', label: 'Anotação no mapa', key: 'N' },
  { id: 'fx', icon: 'auto_awesome', label: 'Efeitos especiais', key: 'E' },
  { id: 'sound', icon: 'spatial_audio', label: 'Som ambiente', key: 'O', gmOnly: true },
];

/** A ferramenta está disponível no papel atual? (jogador não usa as do mestre, ex.: Névoa) */
export function toolAllowed(tool: ToolDef, role: TableRole): boolean {
  return !tool.soon && (!tool.gmOnly || role === 'gm');
}

/**
 * Barra de ferramentas (lateral esquerda da mesa):
 * ferramentas de mapa, Componentes de Sistema (as ferramentas próprias do sistema de regras, num
 * submenu: Habilidades da mesa, Rótulos de Cena e Barra de Desafio), camadas (mestre) e enquadrar o
 * mapa (a grade fica nas opções da cena; o zoom, na roda do mouse e nas teclas + e -).
 * Ferramentas com opções (ex.: Névoa) abrem um submenu ao lado da barra.
 * No modo imersivo (`compact`) vira uma faixa fina, translúcida até o mouse chegar, sem o botão de esconder.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-tool-bar',
  imports: [MatIconModule, MatTooltipModule, DrawMenu, FogMenu, FxMenu, LevelsMenu, SoundZoneMenu, SystemComponentsMenu],
  templateUrl: './tool-bar.html',
})
export class ToolBar {
  readonly session = inject(TableSessionService);
  /** Ícone da camada de trabalho (selo do botão de camadas). */
  readonly activeLayerIcon = computed(() => SCENE_LAYER_META[this.session.activeLayer()].icon);
  /** Faixa fina do modo imersivo (botões menores, sem "esconder"). */
  readonly compact = input(false, { transform: booleanAttribute });
  /** Ferramentas do papel atual (a Névoa some no papel de jogador). */
  readonly tools = computed(() => TABLE_TOOLS.filter((t) => !t.gmOnly || this.session.role() === 'gm'));

  /** Enquadrar o mapa (o zoom fica na roda do mouse e nas teclas + e -). */
  readonly fit = output();
  readonly hide = output();
  /** Abrir a lista de Habilidades da mesa (janela da página). */
  readonly skillsOpened = output();
  /** Abrir os Rótulos de Cena da cena aberta (janela da página). */
  readonly sceneTagsOpened = output();

  // --- Componentes de Sistema -----------------------------------------------------

  protected readonly systemIcon = SYSTEM_COMPONENTS_ICON;
  /** Submenu "Componentes de Sistema" aberto (só nesta barra). */
  readonly systemOpen = signal(false);

  /** Faz a ação do componente escolhido no submenu e o fecha. */
  runComponent(id: SystemComponentId): void {
    this.systemOpen.set(false);
    switch (id) {
      case 'skills':
        this.skillsOpened.emit();
        break;
      case 'scene-tags':
        this.sceneTagsOpened.emit();
        break;
      case 'challenge':
        this.addChallenge();
        break;
    }
  }

  /** Cria uma Barra de Desafio na cena aberta e já abre a configuração dela. */
  private addChallenge(): void {
    const challenge = this.session.addChallenge();
    if (challenge) this.session.challengeEditing.set(challenge.id);
  }
}
