import { TableRole } from '../../../core/models/table-session.model';

/**
 * Componentes de Sistema: ferramentas próprias de um sistema de regras (não do VTT em geral),
 * reunidas no botão "Componentes de Sistema" da barra de ferramentas e no grupo de mesmo nome do
 * menu de botão direito do mapa.
 *
 * Organizados por sistema: um sistema novo entra em `GAME_SYSTEM_COMPONENTS` com os componentes
 * dele, e a barra e o menu os mostram sem mudar. O que cada componente faz fica com quem o mostra
 * (a página abre as janelas; a barra cria a Barra de Desafio), pelo `id`.
 *
 * Hoje só há o Sistema Próprio, mostrado em todas as mesas (o campo `GameTable.system` é texto livre
 * e ainda não escolhe os componentes).
 *
 * Puro (sem Angular).
 */

// --- Definições ---------------------------------------------------------------------------

/** Ícone dos Rótulos de Cena (barra de ferramentas, janela e coluna da rolagem). */
export const SCENE_TAG_ICON = 'label';

/** Ícone do botão "Componentes de Sistema". */
export const SYSTEM_COMPONENTS_ICON = 'extension';

/** Componentes conhecidos (cada id tem a ação dele na barra e no menu). */
export type SystemComponentId = 'skills' | 'scene-tags' | 'challenge';

/** Um componente: ícone, nome e se só o mestre o usa. */
export interface SystemComponentDef {
  id: SystemComponentId;
  icon: string;
  label: string;
  /** Só o mestre (escondido no papel de jogador). */
  gmOnly?: boolean;
  /** Precisa de uma cena aberta (desativado sem ela). */
  needsScene?: boolean;
}

/** Um sistema de regras e os componentes dele, na ordem em que aparecem. */
export interface GameSystemComponents {
  id: string;
  name: string;
  components: readonly SystemComponentDef[];
}

/** Sistemas com componentes próprios. */
export const GAME_SYSTEM_COMPONENTS: readonly GameSystemComponents[] = [
  {
    id: 'proprio',
    name: 'Sistema Próprio',
    components: [
      { id: 'skills', icon: 'military_tech', label: 'Habilidades da mesa' },
      { id: 'scene-tags', icon: SCENE_TAG_ICON, label: 'Rótulos de Cena' },
      { id: 'challenge', icon: 'sports_score', label: 'Nova Barra de Desafio', gmOnly: true, needsScene: true },
    ],
  },
];

// --- Consultas ----------------------------------------------------------------------------

/** Os sistemas com os componentes que o papel usa (sistemas sem nenhum ficam de fora). */
export function systemComponentsFor(role: TableRole, systems: readonly GameSystemComponents[] = GAME_SYSTEM_COMPONENTS): GameSystemComponents[] {
  return systems
    .map((system) => ({ ...system, components: system.components.filter((c) => !c.gmOnly || role === 'gm') }))
    .filter((system) => system.components.length > 0);
}
