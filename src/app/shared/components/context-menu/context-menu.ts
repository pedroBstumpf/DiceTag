import { ChangeDetectionStrategy, Component, Injector, afterNextRender, effect, inject, input, output, untracked, viewChild } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { MatDividerModule } from '@angular/material/divider';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule, MatMenuTrigger } from '@angular/material/menu';

/** Ponto da tela (px da janela) onde o menu abre. */
export interface ContextMenuPoint {
  x: number;
  y: number;
}

/** Um item do menu de contexto: uma ação (`run`) ou um grupo com subitens (`children`). */
export interface ContextMenuItem {
  /** Identificador estável do item na lista (para o `track`). */
  id: string;
  /** Nome do ícone (Material Symbols). */
  icon: string;
  label: string;
  /** Dica à direita do nome (ex.: a tecla de atalho). */
  hint?: string;
  /** Item ligado agora (ex.: a ferramenta ativa): ícone dourado e preenchido. */
  active?: boolean;
  disabled?: boolean;
  /** Classe de cor do ícone (Tailwind completa, ex.: 'text-astral-300'). */
  iconClass?: string;
  /** Cor livre do ícone (CSS), quando não há classe pronta (ex.: a cor de um efeito). */
  iconColor?: string;
  /** Linha divisória antes deste item. */
  divider?: boolean;
  /** Subitens: passar o mouse (ou a seta →) abre o submenu ao lado. */
  children?: ContextMenuItem[];
  /** O que o clique faz (o menu fecha em seguida). */
  run?: () => void;
}

/**
 * Menu de contexto genérico (botão direito), aberto no ponto do clique: um retângulo como os
 * menus do Material, com ícone, nome, dica (atalho) e um nível de submenus abertos ao passar
 * o mouse. Quem usa monta a lista (`items`) e diz onde abrir (`at`; um objeto novo reabre);
 * o componente só desenha e chama o `run` do item escolhido. Lista vazia não abre nada.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-context-menu',
  imports: [NgTemplateOutlet, MatDividerModule, MatIconModule, MatMenuModule],
  templateUrl: './context-menu.html',
})
export class ContextMenu {
  private readonly injector = inject(Injector);

  /** Itens do menu (até um nível de subitens). */
  readonly items = input.required<ContextMenuItem[]>();
  /** Ponto do clique (null = fechado). Cada objeto novo abre o menu de novo. */
  readonly at = input<ContextMenuPoint | null>(null);
  /** O menu fechou (escolha, Esc ou clique fora): quem usa limpa o `at`. */
  readonly closed = output();

  private readonly trigger = viewChild.required(MatMenuTrigger);

  constructor() {
    // Ponto novo: a âncora vai para o clique e o menu abre depois de ela estar desenhada lá
    effect(() => {
      if (!this.at()) return;
      untracked(() =>
        afterNextRender(
          {
            write: () => {
              if (this.items().length) this.trigger().openMenu();
              else this.closed.emit();
            },
          },
          { injector: this.injector },
        ),
      );
    });
  }

  // --- Ícone de cada linha -----------------------------------------------------

  /** Classes do ícone: ligado = dourado e preenchido; senão, a cor do item (se tiver). */
  iconClass(item: ContextMenuItem): string {
    return item.active ? '!text-astral-300 icon-filled' : (item.iconClass ?? '');
  }

  /** Cor livre do ícone (o item ligado fica sempre dourado). */
  iconColor(item: ContextMenuItem): string | null {
    return item.active ? null : (item.iconColor ?? null);
  }
}
