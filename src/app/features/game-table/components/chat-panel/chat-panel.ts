import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, ElementRef, inject, signal, untracked, viewChild } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ChatMessage } from '../../../../core/models/table-session.model';
import { RoomIdentity } from '../../services/table-room';
import { TableSessionService } from '../../services/table-session.service';
import { typingText } from '../../utils/typing';
import { RollCard } from '../roll-card/roll-card';

/**
 * Aba Chat do painel da mesa: mensagens digitadas e resultados das rolagens,
 * em ordem, como num chat comum (guardados com a mesa, até MAX_CHAT_MESSAGES).
 * Cada rolagem aparece como um `RollCard` (resultado, dados, modificadores e Poder Final).
 * Enter envia; Shift+Enter quebra a linha.
 *
 * **Mensagem privada (mesa online):** acima do campo, "Para" escolhe todos ou uma pessoa da mesa.
 * A privada só chega a quem enviou e a quem recebe (o servidor esconde dos outros, inclusive do
 * mestre) e aparece com fundo de pergaminho (amarelado) e "em particular para …".
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-chat-panel',
  imports: [DatePipe, MatIconModule, MatMenuModule, MatTooltipModule, RollCard],
  host: { class: 'flex h-full min-h-0 flex-col' },
  template: `
    <!-- Mensagens -->
    <div #list class="min-h-0 flex-1 overflow-y-auto p-3">
      @for (m of session.chat(); track m.id) {
        @if (m.roll) {
          <!-- Rolagem: resultado no topo, dados no centro, modificadores (personagem x itens) embaixo -->
          <app-roll-card class="mb-2 block" [message]="m" />
        } @else {
          <!-- Texto; a privada tem o fundo de pergaminho (amarelado) e diz para quem foi -->
          <div class="mb-2" [class]="m.to ? 'rounded-lg bg-pergaminho-200/15 px-2 py-1.5 ring-1 ring-pergaminho-300/30' : 'px-1'" [attr.data-private]="m.to ? 'true' : null">
            <div class="flex items-baseline gap-1.5 text-xs">
              <strong [class]="m.role === 'gm' ? 'text-violet-300' : 'text-astral-300'">{{ m.author }}</strong>
              @if (m.to) {
                <span class="flex items-center gap-0.5 self-center text-[10px] text-pergaminho-200">
                  <mat-icon class="!size-3 !text-[12px]" aria-hidden="true">lock</mat-icon>
                  em particular para {{ recipientLabel(m) }}
                </span>
              }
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
    <footer class="shrink-0 border-t border-white/5 p-2">
      <!-- Para quem (mesa online): todos ou uma pessoa da mesa, em particular -->
      @if (canWhisper()) {
        @let to = recipient();
        <div class="mb-1.5 flex items-center gap-1.5 px-1 text-[11px]">
          <span class="text-slate-500">Para</span>
          <span [matTooltip]="recipients().length ? '' : 'Ninguém mais na mesa agora'">
            <button
              type="button"
              class="flex h-6 items-center gap-1 rounded-md px-1.5 transition-colors disabled:opacity-50"
              [class]="to ? 'bg-pergaminho-200/15 text-pergaminho-100 ring-1 ring-pergaminho-300/30' : 'text-slate-200 hover:bg-white/10'"
              [disabled]="!recipients().length && !to"
              [matMenuTriggerFor]="toMenu"
              [attr.aria-label]="to ? 'Mensagem privada para ' + nameOf(to) + '. Trocar destino' : 'Mensagem para todos. Trocar destino'"
              data-chat="to"
            >
              <mat-icon class="!size-3.5 !text-[14px]" aria-hidden="true">{{ to ? 'lock' : 'groups' }}</mat-icon>
              <span>{{ to ? nameOf(to) + ' (privada)' : 'Todos' }}</span>
              <mat-icon class="!size-3.5 !text-[14px]" aria-hidden="true">expand_more</mat-icon>
            </button>
          </span>
        </div>
        <mat-menu #toMenu="matMenu" yPosition="above">
          <button mat-menu-item (click)="recipientId.set(null)">
            <mat-icon>groups</mat-icon>
            <span>Todos (pública)</span>
          </button>
          @for (p of recipients(); track p.userId) {
            <button mat-menu-item [attr.data-recipient]="p.userId" (click)="recipientId.set(p.userId)">
              <mat-icon>lock</mat-icon>
              <span>{{ nameOf(p) }} (privada)</span>
            </button>
          }
        </mat-menu>
      }
      <div class="flex items-end gap-1">
        @if (session.role() === 'gm' && session.chat().length) {
          <button type="button" class="grid size-9 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-white/10 hover:text-red-300" matTooltip="Limpar chat" (click)="clear()">
            <mat-icon class="!text-[18px]">delete_sweep</mat-icon>
          </button>
        }
        <textarea
          #input
          rows="1"
          class="max-h-28 min-h-9 min-w-0 flex-1 resize-none rounded-lg px-3 py-2 text-sm text-slate-100 outline-none ring-1 placeholder:text-slate-500 focus:ring-astral-400/50"
          [class]="recipient() ? 'bg-pergaminho-200/15 ring-pergaminho-300/40' : 'bg-ink-950/70 ring-white/5'"
          [placeholder]="placeholder()"
          (keydown.enter)="onEnter($event, input)"
          (input)="onInput()"
        ></textarea>
        <button type="button" class="grid size-9 shrink-0 place-items-center rounded-lg text-astral-300 hover:bg-astral-500/15" matTooltip="Enviar (Enter)" (click)="send(input)">
          <mat-icon class="!text-[20px]">send</mat-icon>
        </button>
      </div>
    </footer>
  `,
})
export class ChatPanel {
  readonly session = inject(TableSessionService);
  private readonly list = viewChild.required<ElementRef<HTMLElement>>('list');

  // --- Mensagem privada (mesa online) ---------------------------------------------------

  /** Conta desta tela. */
  private readonly myId = computed(() => this.session.online()?.userId);
  /** Mesa online, menos a visão do streamer: dá para escolher para quem vai a mensagem. */
  readonly canWhisper = computed(() => !!this.session.online() && !this.session.spectator());
  /** Quem pode receber uma privada: as outras pessoas na mesa agora. */
  readonly recipients = computed(() => this.session.people().filter((p) => p.userId !== this.myId()));
  /** Conta escolhida para a privada (null = todos). */
  readonly recipientId = signal<string | null>(null);
  /** Destino da privada; quem saiu da mesa deixa de valer (volta a ser para todos). */
  readonly recipient = computed(() => this.recipients().find((p) => p.userId === this.recipientId()) ?? null);
  readonly placeholder = computed(() => {
    const to = this.recipient();
    if (to) return `Mensagem privada para ${this.nameOf(to)}…`;
    return this.session.role() === 'gm' ? 'Mensagem como Mestre…' : 'Mensagem…';
  });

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
    // O destino continua escolhido depois de enviar (conversa em particular)
    this.session.sendChat(input.value, this.recipient() ?? undefined);
    input.value = '';
    input.focus();
  }

  /** "Digitando" só na mensagem pública (na privada, os outros não precisam saber). */
  onInput(): void {
    if (!this.recipient()) this.session.notifyTyping();
  }

  /** Nome de uma pessoa da mesa no chat: o mestre aparece como "Mestre", como nas mensagens dele. */
  nameOf(person: RoomIdentity): string {
    return person.role === 'gm' ? 'Mestre' : person.name;
  }

  /** Para quem foi a privada, do ponto de vista desta tela. */
  recipientLabel(message: ChatMessage): string {
    return message.to === this.myId() ? 'você' : (message.toName ?? 'alguém');
  }

  clear(): void {
    if (confirm('Apagar todas as mensagens e rolagens do chat desta mesa?')) this.session.clearChat();
  }

  private scrollToEnd(): void {
    const el = this.list().nativeElement;
    el.scrollTop = el.scrollHeight;
  }
}
