import { DestroyRef, Directive, ElementRef, computed, effect, inject, input, untracked } from '@angular/core';
import { ShowcaseMirror } from '../services/showcase-mirror.service';
import { TableSessionService } from '../services/table-session.service';

/**
 * Áreas roláveis do conteúdo de uma janela, em ordem: as que têm rolagem própria pelas classes do
 * Tailwind (`overflow-y-auto`, `overflow-auto`, `overflow-y-scroll`). Pela estrutura, e não pelo
 * tamanho, para a mesma área ter o mesmo número nas duas abas (que têm tamanhos diferentes).
 */
function scrollAreas(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>('[class*="overflow-y-auto"], [class*="overflow-auto"], [class*="overflow-y-scroll"]')];
}

/** Rolagem como fração (0 = topo, 1 = fim): as duas abas têm alturas diferentes. */
function ratioOf(el: HTMLElement): number {
  const room = el.scrollHeight - el.clientHeight;
  return room > 0 ? el.scrollTop / room : 0;
}

/** Tentativas (quadros) de achar a área rolável na visão do streamer enquanto o conteúdo desenha. */
const APPLY_FRAMES = 20;

/**
 * Espelha a rolagem do conteúdo de uma janela no Modo Streamer (`ShowcaseMirror`):
 * - na aba do mestre, ouve a rolagem de qualquer área dentro do elemento (captura) e manda a fração;
 * - na visão do streamer, aplica a fração recebida à mesma área (pela ordem, `scrollAreas`).
 * Uso: `<div [appScrollMirror]="id da janela">` em volta do conteúdo.
 */
@Directive({ selector: '[appScrollMirror]' })
export class ScrollMirror {
  /** Id da janela cujo conteúdo está dentro do elemento. */
  readonly windowId = input.required<string>({ alias: 'appScrollMirror' });

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly mirror = inject(ShowcaseMirror, { optional: true });
  private readonly session = inject(TableSessionService);
  private frame = 0;
  private pending: HTMLElement | null = null;
  /** Visão do streamer: rolagem recebida desta janela e a aba dela (trocar de aba redesenha: aplica de novo). */
  private readonly received = computed(() => {
    const id = this.windowId();
    return { areas: this.mirror?.scrolls().get(id), tab: this.mirror?.tabs().get(id) };
  });

  constructor() {
    // Aba do mestre: rolagem em qualquer área do conteúdo (no máximo uma mensagem por quadro)
    const onScroll = (event: Event): void => {
      if (!this.mirror?.source() || !(event.target instanceof HTMLElement)) return;
      this.pending = event.target;
      if (this.frame) return;
      this.frame = requestAnimationFrame(() => {
        this.frame = 0;
        const el = this.pending;
        const index = el ? scrollAreas(this.host).indexOf(el) : -1;
        if (el && index >= 0) this.mirror?.publishScroll(this.windowId(), index, ratioOf(el));
      });
    };
    this.host.addEventListener('scroll', onScroll, { capture: true, passive: true });

    // Visão do streamer: aplica a rolagem recebida (e de novo quando a aba da ficha muda)
    effect(() => {
      const { areas } = this.received();
      if (areas && this.session.spectator()) untracked(() => this.apply(areas, APPLY_FRAMES));
    });

    inject(DestroyRef).onDestroy(() => {
      this.host.removeEventListener('scroll', onScroll, { capture: true });
      cancelAnimationFrame(this.frame);
    });
  }

  /** Aplica as frações às áreas; se alguma ainda não existe (conteúdo desenhando), tenta no próximo quadro. */
  private apply(areas: ReadonlyMap<number, number>, tries: number): void {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      const list = scrollAreas(this.host);
      let missing = false;
      for (const [index, ratio] of areas) {
        const el = list.at(index);
        if (!el) {
          missing = true;
          continue;
        }
        el.scrollTop = ratio * Math.max(0, el.scrollHeight - el.clientHeight);
      }
      if (missing && tries > 1) this.apply(areas, tries - 1);
    });
  }
}
