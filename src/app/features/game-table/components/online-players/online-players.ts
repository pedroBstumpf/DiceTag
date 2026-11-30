import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TableSessionService } from '../../services/table-session.service';

/**
 * Quem está na mesa agora: um card pequeno por pessoa (inicial, nome e "Mestre" no dono), no
 * canto inferior esquerdo, onde depois ficarão as câmeras (inclusive a sua). A lista é
 * `session.people`: sempre com você, mesmo sozinho; na mesa online, a do servidor (mensagem
 * `presence`), que muda quando alguém entra ou sai; na mesa local, só você.
 * O botão de baixo recolhe a lista até sobrar só a contagem (vale só nesta sessão).
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-online-players',
  imports: [MatIconModule, MatTooltipModule],
  template: `
    @let people = session.people();
    @if (people.length) {
      <section aria-label="Pessoas na mesa" class="flex flex-col items-start gap-1.5">
        @if (expanded()) {
          <ul class="flex flex-col items-start gap-1">
            @for (p of people; track p.userId) {
              <li class="glass-sm flex h-8 max-w-52 items-center gap-2 rounded-lg pl-1 pr-2.5 animate-fade-in">
                <!-- Inicial com o ponto de "conectado"; o mestre tem o anel dourado -->
                <span
                  class="relative grid size-6 shrink-0 place-items-center rounded-full bg-ink-700 text-[11px] font-semibold text-slate-100 ring-1"
                  [class]="p.role === 'gm' ? 'ring-astral-400' : 'ring-white/15'"
                  aria-hidden="true"
                >
                  {{ initialOf(p.name) }}
                  <span class="absolute -bottom-0.5 -right-0.5 size-2 rounded-full bg-emerald-400 ring-2 ring-ink-900"></span>
                </span>
                <span class="min-w-0 truncate text-xs text-slate-100">{{ p.name }}</span>
                @if (p.role === 'gm') {
                  <span class="inscription shrink-0 text-[9px] text-astral-300">Mestre</span>
                }
                @if (p.userId === myId()) {
                  <span class="shrink-0 text-[10px] text-slate-600">(você)</span>
                }
              </li>
            }
          </ul>
        }
        <button
          type="button"
          class="glass-sm flex h-7 items-center gap-1.5 rounded-lg px-2 text-xs text-slate-300 transition-colors hover:text-white"
          [attr.aria-expanded]="expanded()"
          [matTooltip]="expanded() ? 'Esconder quem está na mesa' : 'Mostrar quem está na mesa'"
          matTooltipPosition="right"
          (click)="expanded.set(!expanded())"
        >
          <mat-icon class="!size-4 !text-[16px]">group</mat-icon>
          <span><span class="tabular-nums">{{ people.length }}</span> na mesa</span>
          <mat-icon class="!size-4 !text-[16px]">{{ expanded() ? 'expand_more' : 'expand_less' }}</mat-icon>
        </button>
      </section>
    }
  `,
})
export class OnlinePlayers {
  readonly session = inject(TableSessionService);

  /** Lista aberta (padrão) ou recolhida só na contagem. */
  readonly expanded = signal(true);
  /** Conta desta tela, marcada com "(você)". */
  readonly myId = computed(() => this.session.online()?.userId ?? this.session.accountId() ?? 'local');

  /** Primeira letra do nome, para o círculo do card. */
  initialOf(name: string): string {
    return name.trim().charAt(0).toUpperCase() || '?';
  }
}
