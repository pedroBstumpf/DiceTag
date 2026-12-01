import { DestroyRef, Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { WorldItem } from '../../../core/models/world-item.model';
import { WorldbuildService } from '../../worldbuild/services/worldbuild.service';
import { TableSessionService } from './table-session.service';

/** O que a aba do mestre manda à visão do streamer, no mesmo navegador. */
type MirrorMessage =
  /** Rolagem de uma área da janela: `index` = posição da área rolável, `ratio` = 0 (topo) a 1 (fim). */
  | { type: 'scroll'; id: string; index: number; ratio: number }
  /** Aba aberta numa ficha (personagem, NPC, guilda). */
  | { type: 'tab'; id: string; tab: string }
  /** Item do mundo como está agora na tela do mestre (documento sendo escrito, cartão sendo editado). */
  | { type: 'item'; item: WorldItem };

/**
 * Espelho da janela mostrada na transmissão (Modo Streamer), entre a aba do mestre e a visão do
 * streamer, que ficam no MESMO navegador (decisão do dono): um `BroadcastChannel` por mesa, que só
 * abas da mesma origem ouvem. Leva o que não passa pelo servidor, na hora:
 * - a rolagem de cada área da janela (o mestre desce a ficha, a transmissão desce junto);
 * - a aba aberta nas fichas;
 * - o item do mundo mostrado, a cada alteração (sem esperar o envio ao servidor, que é agrupado).
 * As fichas da mesa vão pelo servidor (a digitação delas, quando mostradas, sai sem esperar a pausa).
 *
 * A aba do mestre guarda a última rolagem e aba de cada janela e manda tudo quando a janela passa
 * a ser mostrada; a visão do streamer só aplica o que é da janela mostrada.
 */
@Injectable()
export class ShowcaseMirror {
  private readonly session = inject(TableSessionService);
  private readonly worldbuild = inject(WorldbuildService);
  private channel: BroadcastChannel | null = null;

  /** Esta aba manda (o mestre, fora da visão do streamer). */
  readonly source = computed(() => this.session.online()?.role === 'gm' && !this.session.spectator());
  /** Visão do streamer: rolagem de cada janela (índice da área → fração). */
  readonly scrolls = signal<ReadonlyMap<string, ReadonlyMap<number, number>>>(new Map());
  /** Visão do streamer: aba aberta em cada ficha. */
  readonly tabs = signal<ReadonlyMap<string, string>>(new Map());

  /** Aba do mestre: última rolagem e aba de cada janela (mandadas quando ela passa a ser mostrada). */
  private readonly lastScroll = new Map<string, Map<number, number>>();
  private readonly lastTab = new Map<string, string>();
  /** Item do mundo mostrado agora (muda só quando ele muda). */
  private readonly shownItem = computed(() => {
    const id = this.session.showcase()?.id;
    return id ? this.worldbuild.byId().get(id) : undefined;
  });

  constructor() {
    // Mestre: o item mostrado mudou na tela dele → vai para a transmissão
    effect(() => {
      const item = this.shownItem();
      if (item && this.source()) untracked(() => this.post({ type: 'item', item }));
    });
    // Mestre: uma janela passou a ser mostrada → manda a aba e a rolagem em que ela está
    effect(() => {
      const id = this.session.showcase()?.id;
      if (!id || !this.source()) return;
      untracked(() => {
        const tab = this.lastTab.get(id);
        if (tab) this.post({ type: 'tab', id, tab });
        for (const [index, ratio] of this.lastScroll.get(id) ?? []) this.post({ type: 'scroll', id, index, ratio });
      });
    });
    inject(DestroyRef).onDestroy(() => this.close());
  }

  /** Liga o espelho da mesa (aba do mestre e visão do streamer abrem o mesmo canal). */
  open(tableId: string): void {
    this.close();
    if (typeof BroadcastChannel === 'undefined') return;
    this.channel = new BroadcastChannel(`zehenia-vitrine:${tableId}`);
    this.channel.onmessage = (event: MessageEvent<MirrorMessage>) => this.receive(event.data);
  }

  /** Mestre: uma área da janela `id` rolou (guardado sempre; mandado se ela estiver na transmissão). */
  publishScroll(id: string, index: number, ratio: number): void {
    if (!this.source()) return;
    const areas = this.lastScroll.get(id) ?? new Map<number, number>();
    areas.set(index, ratio);
    this.lastScroll.set(id, areas);
    if (this.session.showcase()?.id === id) this.post({ type: 'scroll', id, index, ratio });
  }

  /** Mestre: a ficha da janela `id` trocou de aba. */
  publishTab(id: string, tab: string): void {
    if (!this.source()) return;
    this.lastTab.set(id, tab);
    if (this.session.showcase()?.id === id) this.post({ type: 'tab', id, tab });
  }

  // --- Internos -------------------------------------------------------------------------

  private receive(message: MirrorMessage): void {
    if (!this.session.spectator()) return;
    switch (message.type) {
      case 'scroll':
        this.scrolls.update((all) => new Map(all).set(message.id, new Map(all.get(message.id)).set(message.index, message.ratio)));
        return;
      case 'tab':
        this.tabs.update((all) => new Map(all).set(message.id, message.tab));
        return;
      case 'item':
        this.worldbuild.mirrorItem(message.item);
        return;
    }
  }

  private post(message: MirrorMessage): void {
    this.channel?.postMessage(message);
  }

  private close(): void {
    this.channel?.close();
    this.channel = null;
  }
}
