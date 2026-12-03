import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TablePanelTab, TableSessionService } from '../../services/table-session.service';
import { sidePanelTabsFor } from '../side-panel/side-panel';

/**
 * Faixas finas do modo imersivo, só com ícones: no topo (cenas e sair do modo imersivo), à direita (as abas do
 * painel da mesa) e embaixo (barra de ações e quem está na mesa). A da esquerda é a própria barra de ferramentas,
 * compacta (`ToolBar` com `compact`).
 * Cada ícone abre só a peça dele (`session.peek`) e, clicado de novo, fecha; o modo imersivo continua ligado.
 * A página desenha as peças abertas; aqui ficam só os ícones.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-immersive-rails',
  imports: [MatIconModule, MatTooltipModule],
  templateUrl: './immersive-rails.html',
  // As faixas se posicionam na página (o host não ocupa espaço)
  host: { class: 'contents' },
})
export class ImmersiveRails {
  readonly session = inject(TableSessionService);

  /** Abas do painel da mesa que o papel vê (Sons e Ações só do mestre). */
  readonly tabs = computed(() => sidePanelTabsFor(this.session.role()));

  /** Mensagem nova no chat sem o chat à mostra (ponto dourado no ícone). */
  readonly chatUnread = computed(() => this.session.peek().side !== 'chat' && this.session.chatUnseen());

  /** Classe de um ícone da faixa: aceso (ouro sólido, como a ferramenta ligada) ou apagado. */
  buttonClass(active: boolean): string {
    return active ? 'bg-astral-400 text-ink-950 ring-1 ring-astral-500' : 'text-slate-300 hover:bg-white/10 hover:text-white';
  }

  /** A aba está aberta pela faixa direita? */
  tabOpen(tab: TablePanelTab): boolean {
    return this.session.peek().side === tab;
  }
}
