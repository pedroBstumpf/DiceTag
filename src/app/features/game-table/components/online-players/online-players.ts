import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TableRole } from '../../../../core/models/table-session.model';
import { RoomIdentity } from '../../services/table-room';
import { TableSessionService } from '../../services/table-session.service';
import { VoiceService } from '../../services/voice.service';
import { PingLevel, pingLevel, pingText } from '../../utils/ping';

/** Cor do ponto do ping (classes completas: o Tailwind as encontra aqui). */
const PING_DOT: Record<PingLevel | 'local', string> = {
  good: 'bg-emerald-400',
  fair: 'bg-yellow-400',
  poor: 'bg-red-500',
  unknown: 'bg-slate-500',
  local: 'bg-emerald-400',
};

/**
 * Quem está na mesa agora: um card pequeno por pessoa (inicial, nome e "Mestre" no dono), no
 * canto inferior esquerdo. A lista é `session.people`: sempre com você, mesmo sozinho; na mesa
 * online, a do servidor (mensagem `presence`), que muda quando alguém entra ou sai; na mesa
 * local, só você. O botão de baixo recolhe a lista até sobrar só a contagem (vale só nesta sessão).
 *
 * **Voz (mesa online, `VoiceService`):** ao lado da contagem, o botão do microfone desta tela
 * (desligado ao entrar) e o menu com o volume das vozes e a escolha do microfone. Nos cards, o
 * anel acende em quem está falando e quem está com o microfone ligado ganha o ícone, que também
 * silencia a pessoa só para mim. Câmeras ficam para depois (SPEC §6.2, item 7).
 *
 * **Ping (mesa online):** o ponto no canto do círculo fica verde, amarelo ou vermelho pelo ping
 * que o servidor mede (`utils/ping.ts`); a dica mostra o valor em ms.
 *
 * **Opções do jogador (mestre, mesa online):** os três pontos em cada jogador abrem o menu; hoje,
 * "Expulsar da sessão" (cai na hora e só volta quando a sala fechar). Opções novas entram nele.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-online-players',
  imports: [MatIconModule, MatMenuModule, MatTooltipModule],
  templateUrl: './online-players.html',
})
export class OnlinePlayers {
  readonly session = inject(TableSessionService);
  readonly voice = inject(VoiceService);

  /** Lista aberta (padrão) ou recolhida só na contagem. */
  readonly expanded = signal(true);
  /** Conta desta tela, marcada com "(você)". */
  readonly myId = computed(() => this.session.online()?.userId ?? this.session.accountId() ?? 'local');
  /** Dica do botão do microfone: o motivo, se a voz não funciona neste navegador. */
  readonly micTooltip = computed(() => {
    if (this.voice.unsupported) return this.voice.unsupported;
    if (this.voice.starting()) return 'Ligando o microfone…';
    return this.voice.mic() ? 'Desligar microfone' : 'Ligar microfone (os outros na mesa vão ouvir você)';
  });

  /** Primeira letra do nome, para o círculo do card. */
  initialOf(name: string): string {
    return name.trim().charAt(0).toUpperCase() || '?';
  }

  isSpeaking(userId: string): boolean {
    return this.voice.speaking().has(userId);
  }

  hasMic(userId: string): boolean {
    return this.voice.micUsers().has(userId);
  }

  isMuted(userId: string): boolean {
    return this.voice.mutedForMe().has(userId);
  }

  // --- Opções do jogador (mestre) -----------------------------------------------------

  /** O mestre (mesa online, fora da visão do streamer) tem as opções de cada jogador. */
  canManage(person: RoomIdentity): boolean {
    return !!this.session.online() && !this.session.spectator() && this.session.role() === 'gm' && person.role !== 'gm' && person.userId !== this.myId();
  }

  /** Tira o jogador desta sessão, depois de confirmar (ele só volta quando a sala fechar). */
  kick(person: RoomIdentity): void {
    const text = `Expulsar ${person.name} desta sessão? A conexão cai na hora e só volta quando todos saírem da mesa. ${person.name} continua na mesa para a próxima sessão.`;
    if (confirm(text)) this.session.kickFromSession(person.userId);
  }

  // --- Ping ---------------------------------------------------------------------------

  /** Nível do ping da pessoa; na mesa local não há servidor (só "conectado"). */
  pingLevelOf(person: RoomIdentity): PingLevel | 'local' {
    return this.session.online() ? pingLevel(person.ping) : 'local';
  }

  /** Cor do ponto no canto do círculo. */
  pingDot(person: RoomIdentity): string {
    return PING_DOT[this.pingLevelOf(person)];
  }

  /** Dica do círculo: qualidade e valor do ping (mesa local: nada). */
  pingTooltip(person: RoomIdentity): string {
    return this.session.online() ? pingText(person.ping) : '';
  }

  /** Anel do círculo: dourado no mestre; aceso (mais grosso e com brilho) em quem está falando. */
  avatarRing(role: TableRole, speaking: boolean): string {
    if (speaking) return 'ring-2 ring-astral-300 shadow-[0_0_10px_var(--color-astral-400)]';
    return role === 'gm' ? 'ring-1 ring-astral-400' : 'ring-1 ring-white/15';
  }
}
