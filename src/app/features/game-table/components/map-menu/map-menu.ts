import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, input, output, viewChild } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { TableTool } from '../../../../core/models/table-session.model';
import { ServerAccountService } from '../../../../core/services/server-account.service';
import { ContextMenu, ContextMenuItem, ContextMenuPoint } from '../../../../shared/components/context-menu/context-menu';
import { LibraryPicker } from '../../../../shared/components/library-picker/library-picker';
import { TableSessionService } from '../../services/table-session.service';
import { QuickbarAction } from '../../utils/quickbar-slots';
import { SYSTEM_COMPONENTS_ICON, SystemComponentId, systemComponentsFor } from '../../utils/system-components';
import { TABLE_TOOLS, toolAllowed } from '../tool-bar/tool-bar';

/** Ferramentas cujas opções aparecem ao lado da barra de ferramentas (escolhê-las pelo menu mostra a barra). */
const TOOLS_WITH_OPTIONS = new Set<TableTool>(['draw', 'fog', 'fx', 'sound']);

/**
 * Menu do botão direito no fundo do mapa (mestre e jogador), aberto no ponto do clique, com grupos
 * que abrem ao passar o mouse: Ferramentas (as da barra lateral, sem Enquadrar e Camadas),
 * Componentes de Sistema (os mesmos do submenu da barra: `utils/system-components.ts`),
 * Automações (os espaços da Quickbar à mostra e o "Rolar") e Mapa (enquadrar e, para o mestre, as
 * opções da cena aberta: grade, vista isométrica, camadas e trocar a imagem). Útil sobretudo no
 * modo imersivo. Token e item no chão têm o menu deles (`TokenMenu`).
 * Usa o `ContextMenu` genérico; o que só a página faz (enquadrar, abrir janelas, usar um espaço)
 * sai por eventos.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-map-menu',
  imports: [ContextMenu],
  template: `
    <app-context-menu [items]="items()" [at]="at()" (closed)="closed.emit()" />
    <!-- Seletor de imagem (oculto) para "Trocar imagem do mapa" -->
    <input #mapInput type="file" accept="image/*" hidden (change)="onMapPicked(mapInput)" />
  `,
})
export class MapMenu {
  private readonly session = inject(TableSessionService);
  private readonly dialog = inject(MatDialog);
  private readonly account = inject(ServerAccountService);

  /** Ponto do clique (null = fechado). */
  readonly at = input<ContextMenuPoint | null>(null);
  /** O menu fechou (a página limpa o ponto). */
  readonly closed = output();
  /** Enquadrar o mapa. */
  readonly fit = output();
  /** Abrir a lista de Habilidades da mesa. */
  readonly skillsOpened = output();
  /** Abrir os Rótulos de Cena da cena aberta. */
  readonly sceneTagsOpened = output();
  /** Usar um espaço da Quickbar (o mesmo que clicar nele na barra de baixo). */
  readonly activated = output<QuickbarAction>();

  private readonly mapInput = viewChild.required<ElementRef<HTMLInputElement>>('mapInput');
  /** Cena que vai receber a imagem escolhida no seletor. */
  private replaceTarget: string | null = null;

  /** Os grupos do menu ("Componentes de Sistema" só aparece se o papel usa algum). */
  readonly items = computed<ContextMenuItem[]>(() => {
    const groups: ContextMenuItem[] = [{ id: 'tools', icon: 'handyman', label: 'Ferramentas', children: this.toolItems() }];
    const components = this.componentItems();
    if (components.length) groups.push({ id: 'system', icon: SYSTEM_COMPONENTS_ICON, label: 'Componentes de Sistema', children: components });
    groups.push(
      { id: 'automations', icon: 'bolt', label: 'Automações', children: this.automationItems() },
      { id: 'map', icon: 'map', label: 'Mapa', children: this.mapItems() },
    );
    return groups;
  });

  // --- Ferramentas -----------------------------------------------------------

  /** As ferramentas do papel atual (Enquadrar e Camadas ficam em "Mapa"). */
  private readonly toolItems = computed<ContextMenuItem[]>(() => {
    const role = this.session.role();
    const current = this.session.tool();
    return TABLE_TOOLS.filter((t) => toolAllowed(t, role)).map((t) => ({
      id: t.id,
      icon: t.icon,
      label: t.label,
      hint: t.key,
      active: current === t.id,
      run: () => this.pickTool(t.id),
    }));
  });

  /** Liga a ferramenta; as que têm opções mostram a barra de ferramentas (onde as opções aparecem). */
  private pickTool(tool: TableTool): void {
    this.session.tool.set(tool);
    if (TOOLS_WITH_OPTIONS.has(tool)) this.session.showPanel('tools');
  }

  // --- Componentes de Sistema -------------------------------------------------------

  /** Os componentes de cada sistema do papel atual (um divisor entre sistemas). */
  private readonly componentItems = computed<ContextMenuItem[]>(() => {
    const tags = this.session.sceneTags().length;
    const noScene = !this.session.activeScene();
    return systemComponentsFor(this.session.role()).flatMap((system, s) =>
      system.components.map((c, i) => ({
        id: `${system.id}-${c.id}`,
        icon: c.icon,
        label: c.label,
        hint: c.id === 'scene-tags' && tags ? String(tags) : undefined,
        disabled: !!c.needsScene && noScene,
        divider: s > 0 && i === 0,
        run: () => this.runComponent(c.id),
      })),
    );
  });

  /** A ação de cada componente (a mesma do submenu da barra de ferramentas). */
  private runComponent(id: SystemComponentId): void {
    if (id === 'skills') this.skillsOpened.emit();
    else if (id === 'scene-tags') this.sceneTagsOpened.emit();
    else this.addChallenge();
  }

  /** Cria uma Barra de Desafio na cena aberta e já abre a configuração dela (como na barra lateral). */
  private addChallenge(): void {
    const challenge = this.session.addChallenge();
    if (challenge) this.session.challengeEditing.set(challenge.id);
  }

  // --- Automações --------------------------------------------------------------

  /** Os espaços com objeto da Quickbar à mostra (com a tecla de cada um) e o "Rolar dados". */
  private readonly automationItems = computed<ContextMenuItem[]>(() => {
    const items: ContextMenuItem[] = [];
    this.session.quickbarSlots().forEach((slot, i) => {
      if (!slot) return;
      items.push({
        id: `slot-${i}`,
        icon: slot.icon,
        label: slot.label,
        hint: i === 9 ? '0' : String(i + 1),
        iconClass: slot.fxColor ? undefined : slot.color,
        iconColor: slot.fxColor,
        run: () => this.activated.emit(slot.action),
      });
    });
    items.push({ id: 'roll', icon: 'casino', label: 'Rolar dados', iconClass: 'text-astral-300', divider: items.length > 0, run: () => this.openRoll() });
    return items;
  });

  /** Abre o painel "Rolar dados" da barra de ações (mostrando a barra, se estiver escondida). */
  private openRoll(): void {
    this.session.showPanel('actions');
    this.session.quickRollOpen.set(true);
  }

  // --- Mapa ----------------------------------------------------------------------

  /** Mesa online e quem olha é o dono do app: há a biblioteca de arquivos. */
  private readonly canUseLibrary = computed(() => !!this.session.online() && this.account.isOwner());

  /** Enquadrar (todos) e, para o mestre com uma cena aberta, as opções dela. */
  private readonly mapItems = computed<ContextMenuItem[]>(() => {
    const items: ContextMenuItem[] = [{ id: 'fit', icon: 'fit_screen', label: 'Enquadrar mapa', run: () => this.fit.emit() }];
    const scene = this.session.activeScene();
    if (this.session.role() !== 'gm' || !scene) return items;
    // Sem grade, tokens e paredes se movem livres
    items.push(
      {
        id: 'grid',
        icon: scene.showGrid ? 'grid_off' : 'grid_on',
        label: scene.showGrid ? 'Remover grade (movimento livre)' : 'Mostrar grade',
        divider: true,
        run: () => this.session.updateScene(scene.id, { showGrid: !scene.showGrid }),
      },
      { id: 'iso', icon: 'view_in_ar', label: 'Vista isométrica', active: !!scene.isometric, run: () => this.session.toggleIsometric() },
    );
    if (scene.isometric) {
      items.push({ id: 'levels', icon: 'layers', label: 'Camadas do mapa', hint: 'PgUp/PgDn', active: this.session.levelsOpen(), run: () => this.toggleLevels() });
    }
    items.push({
      id: 'image',
      icon: 'image',
      label: scene.blobId ? 'Trocar imagem do mapa' : 'Adicionar imagem do mapa',
      divider: true,
      run: () => this.pickMap(scene.id),
    });
    if (this.canUseLibrary()) {
      items.push({ id: 'library', icon: 'perm_media', label: 'Mapa da biblioteca', run: () => void this.pickFromLibrary(scene.id) });
    }
    return items;
  });

  /** Abre ou fecha o painel de camadas (ele aparece ao lado da barra de ferramentas). */
  private toggleLevels(): void {
    const open = !this.session.levelsOpen();
    this.session.levelsOpen.set(open);
    if (open) this.session.showPanel('tools');
  }

  /** Abre o seletor de imagem para trocar o mapa da cena (no clique: o navegador exige o gesto). */
  private pickMap(sceneId: string): void {
    this.replaceTarget = sceneId;
    this.mapInput().nativeElement.click();
  }

  async onMapPicked(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    input.value = '';
    const sceneId = this.replaceTarget;
    this.replaceTarget = null;
    if (file && sceneId) await this.session.setSceneMap(sceneId, file);
  }

  private async pickFromLibrary(sceneId: string): Promise<void> {
    // Nada escolhido = lista vazia
    const file = (await LibraryPicker.pick(this.dialog, 'imagens')).at(0);
    if (file) await this.session.setSceneMap(sceneId, file);
  }
}
