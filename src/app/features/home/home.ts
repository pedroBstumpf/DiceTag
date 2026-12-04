import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { ServerAccountService } from '../../core/services/server-account.service';
import { MAX_WORLDS } from '../../core/models/world.model';
import { OnlineTablesService } from '../../core/services/online-tables.service';
import { ServerWorldsService } from '../../core/services/server-worlds.service';
import { NewsService } from '../../core/services/news.service';
import { EmptyState } from '../../shared/components/empty-state/empty-state';
import { QuickActionsService } from '../tables/services/quick-actions.service';

/** Cartão de atalho exibido abaixo da capa. */
interface FeatureCard {
  icon: string;
  title: string;
  text: string;
  cta: string;
  run: () => void;
}

/**
 * Página inicial (landing): capa com a logo, atalhos principais
 * (mesas, worldbuild, mundos) e o mural de notícias e anúncios.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-home',
  imports: [RouterLink, DatePipe, MatButtonModule, MatIconModule, EmptyState],
  templateUrl: './home.html',
})
export class Home {
  private readonly account = inject(ServerAccountService);
  readonly actions = inject(QuickActionsService);
  readonly news = inject(NewsService);
  /** Mesas e mundos do dono (a barra lateral já busca as listas). */
  private readonly tables = inject(OnlineTablesService);
  private readonly worlds = inject(ServerWorldsService);

  /** Saudação personalizada quando logado. */
  readonly greeting = computed(() => {
    const name = this.account.user()?.name;
    return name ? `Bem-vindo de volta, ${name}.` : 'Sua mesa de RPG online, do mundo à rolagem.';
  });

  // --- Atalhos principais --------------------------------------------------
  readonly features = computed<FeatureCard[]>(() => [
    {
      icon: 'groups',
      title: 'Mesas de jogo',
      text: `Você tem ${this.tables.tables().length} mesa(s). Crie uma nova e chame seus amigos.`,
      cta: 'Criar mesa',
      run: () => this.actions.createTable(),
    },
    {
      icon: 'public',
      title: 'Worldbuild',
      text: 'Linhas do tempo, mapas, raças, NPCs e documentos — organizados em pastas do seu jeito.',
      cta: 'Abrir worldbuild',
      run: () => this.actions.openWorldbuild(),
    },
    {
      icon: 'travel_explore',
      title: 'Mundos',
      text: `Você tem ${this.worlds.worlds().length} de ${MAX_WORLDS} mundos. Cada mesa se passa em um deles.`,
      cta: 'Ver mundos',
      run: () => this.actions.openWorldbuild(),
    },
  ]);
}
