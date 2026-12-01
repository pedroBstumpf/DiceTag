import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, effect, ElementRef, inject, untracked, viewChild } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TableSessionService } from '../../services/table-session.service';
import { typingText } from '../../utils/typing';
import { RollCard } from '../roll-card/roll-card';

/**
 * Aba Chat do painel da mesa: mensagens digitadas e resultados das rolagens,
 * em ordem, como num chat comum (guardados com a mesa, até MAX_CHAT_MESSAGES).
 * Cada rolagem aparece como um `RollCard` (resultado, dados, modificadores e Poder Final).
 * Enter envia; Shift+Enter quebra a linha.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-chat-panel',
  imports: [DatePipe, MatIconModule, MatTooltipModule, RollCard],
  host: { class: 'flex h-full min-h-0 flex-col' },
  template: `
    <!-- Mensagens -->
    <div #list class="min-h-0 flex-1 overflow-y-auto p-3">
      @for (m of session.chat(); track m.id) {
        @if (m.roll) {
          <!-- Rolagem: resultado no topo, dados no centro, modificadores (personagem x itens) embaixo -->
          <app-roll-card class="mb-2 block" [message]="m" />
        } @else {
          <!-- Texto -->
          <div class="mb-2 px-1">
            <div class="flex items-baseline gap-1.5 text-xs">
              <strong [class]="m.role === 'gm' ? 'text-violet-300' : 'text-astral-300'">{{ m.author }}</strong>
              <time class="text-[10px] text-slate-500">{{ m.at | date: 'HH:mm' }}</time>
            </div>
            <p class="whitespace-pre-wrap break-words text-sm leading-snug text-slate-200">{{ m.text }}</p>
          </div>
        }
      } @empty {
        <div class="flex h-full flex-col items-center justify-center gap-2 px-4 text-center text-slate-500">
          <mat-icon class="!size-8 !text-[32px] text-slate-600">forum</mat-icon>
          <p class="text-sm">Nenhuma mensagem ainda.</p>
          <p class="text-xs">As rolagens das ações também aparecem aqui.</p>
        </div>
      }
    </div>

    <!-- Quem está digitando (mesa online): linha de altura fixa, para o chat não pular quando o aviso aparece -->
    @if (session.online()) {
      <p class="h-5 shrink-0 truncate px-3 text-[11px] italic leading-5 text-slate-400" aria-live="polite">{{ typingText() }}</p>
    }

    <!-- Escrever -->
    <footer class="flex shrink-0 items-end gap-1 border-t border-white/5 p-2">
      @if (session.role() === 'gm' && session.chat().length) {
        <button type="button" class="grid size-9 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-white/10 hover:text-red-300" matTooltip="Limpar chat" (click)="clear()">
          <mat-icon class="!text-[18px]">delete_sweep</mat-icon>
        </button>
      }
      <textarea
        #input
        rows="1"
        class="max-h-28 min-h-9 min-w-0 flex-1 resize-none rounded-lg bg-ink-950/70 px-3 py-2 text-sm text-slate-100 outline-none ring-1 ring-white/5 placeholder:text-slate-500 focus:ring-astral-400/50"
        [placeholder]="session.role() === 'gm' ? 'Mensagem como Mestre…' : 'Mensagem…'"
        (keydown.enter)="onEnter($event, input)"
        (input)="session.notifyTyping()"
      ></textarea>
      <button type="button" class="grid size-9 shrink-0 place-items-center rounded-lg text-astral-300 hover:bg-astral-500/15" matTooltip="Enviar (Enter)" (click)="send(input)">
        <mat-icon class="!text-[20px]">send</mat-icon>
      </button>
    </footer>
  `,
})
export class ChatPanel {
  readonly session = inject(TableSessionService);
  private readonly list = viewChild.required<ElementRef<HTMLElement>>('list');

  constructor() {
    // Nova mensagem: rola até o fim (depois de desenhar a mensagem)
    effect(() => {
      this.session.chat().length;
      untracked(() => requestAnimationFrame(() => this.scrollToEnd()));
    });
  }

  /** "Ana está digitando…" (vazio = ninguém; você não aparece). */
  typingText(): string {
    return typingText(this.session.chatTypists(), 'digitando');
  }

  /** Enter envia; Shift+Enter quebra a linha. */
  onEnter(event: Event, input: HTMLTextAreaElement): void {
    if ((event as KeyboardEvent).shiftKey) return;
    event.preventDefault();
    this.send(input);
  }

  send(input: HTMLTextAreaElement): void {
    this.session.sendChat(input.value);
    input.value = '';
    input.focus();
  }

  clear(): void {
    if (confirm('Apagar todas as mensagens e rolagens do chat desta mesa?')) this.session.clearChat();
  }

  private scrollToEnd(): void {
    const el = this.list().nativeElement;
    el.scrollTop = el.scrollHeight;
  }
}
