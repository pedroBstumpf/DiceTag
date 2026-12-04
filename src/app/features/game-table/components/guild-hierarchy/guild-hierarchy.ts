import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatTooltipModule } from '@angular/material/tooltip';
import { GUILD_RANK_MAX_MEMBERS, GuildMember, GuildRank } from '../../../../core/models/guild.model';
import { TABLE_ENTRY_META, TableEntry } from '../../../../core/models/table-session.model';
import { ServerAccountService } from '../../../../core/services/server-account.service';
import { newId } from '../../../../core/utils/id';
import { LibraryPicker } from '../../../../shared/components/library-picker/library-picker';
import { BlobUrlService } from '../../../../shared/services/blob-url.service';
import { TableSessionService } from '../../services/table-session.service';
import { HierarchyRemoval, addMember, addRank, liveMembers, moveRank, removeMember, removeRank, updateMember, updateRank } from '../../utils/guild-hierarchy';

/** Card pronto para desenhar: imagem e nome vêm da ficha (personagem/NPC) ou do próprio card (imagem). */
interface MemberView {
  member: GuildMember;
  entry?: TableEntry;
  name: string;
  blobId?: string;
  icon: string;
  color: string;
}

/**
 * Aba Hierarquia da guilda: um organograma de cima para baixo. Cada linha tem o cargo à esquerda
 * (texto livre: "Rei", "Capitão", "Soldado"…) e até GUILD_RANK_MAX_MEMBERS cards: personagens e NPCs
 * da mesa ou imagens enviadas. As regras da lista moram em `utils/guild-hierarchy.ts`.
 * Pôr alguém aqui não dá acesso à guilda (isso é a lista de Membros, do mestre).
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-guild-hierarchy',
  imports: [MatIconModule, MatMenuModule, MatTooltipModule],
  templateUrl: './guild-hierarchy.html',
  host: { class: 'block' },
})
export class GuildHierarchy {
  private readonly session = inject(TableSessionService);
  private readonly account = inject(ServerAccountService);
  private readonly dialog = inject(MatDialog);
  readonly blobs = inject(BlobUrlService);

  /** Id da entrada da guilda. */
  readonly guildId = input.required<string>();
  /** Pedido para abrir a ficha de um card (personagem ou NPC). */
  readonly openEntry = output<string>();

  readonly maxMembers = GUILD_RANK_MAX_MEMBERS;

  private readonly entry = computed(() => this.session.entryById().get(this.guildId()));
  readonly canEdit = computed(() => this.session.canEditGuild(this.guildId()));
  readonly ranks = computed<GuildRank[]>(() => {
    const entry = this.entry();
    return entry?.kind === 'guild' ? this.session.guildOf(entry).hierarchy : [];
  });

  /** Cards de cada linha, já resolvidos (fichas excluídas somem). */
  readonly views = computed(() => {
    const byId = this.session.entryById();
    const ids = new Set(byId.keys());
    return new Map(this.ranks().map((rank) => [rank.id, liveMembers(rank, ids).map((m) => this.viewOf(m, byId.get(m.entryId ?? '')))]));
  });

  /** Personagens e NPCs da mesa que podem entrar na hierarquia (o jogador só tem os que vê). */
  readonly characters = computed(() => this.session.entries().filter((e) => e.kind === 'character'));
  readonly npcs = computed(() => this.session.entries().filter((e) => e.kind === 'npc'));

  /** Mesa online, e quem olha é o dono do app: a biblioteca de arquivos está disponível. */
  readonly canUseLibrary = computed(() => !!this.session.online() && this.account.isOwner());

  membersOf(rank: GuildRank): MemberView[] {
    return this.views().get(rank.id) ?? [];
  }

  /** Imagem do card de uma ficha (a do token, que é a da ficha). */
  imageOf(entry: TableEntry): string | undefined {
    return this.session.tokenOf(entry).blobId;
  }

  private viewOf(member: GuildMember, entry: TableEntry | undefined): MemberView {
    if (entry) {
      const meta = TABLE_ENTRY_META[entry.kind];
      return { member, entry, name: entry.name, blobId: this.imageOf(entry), icon: meta.icon, color: meta.color };
    }
    return { member, name: member.name ?? '', blobId: member.blobId, icon: 'image', color: 'text-slate-400' };
  }

  // --- Linhas ----------------------------------------------------------------

  private save(hierarchy: GuildRank[]): void {
    this.session.updateGuild(this.guildId(), { hierarchy });
  }

  private saveRemoval(removal: HierarchyRemoval): void {
    // Cards de imagem removidos têm a imagem apagada: aí o Ctrl+Z da ficha não volta a remoção
    if (removal.blobIds.length) this.session.withoutSheetHistory(() => this.save(removal.hierarchy));
    else this.save(removal.hierarchy);
    this.session.removeGuildImages(removal.blobIds);
  }

  addRank(): void {
    this.save(addRank(this.ranks(), newId()));
  }

  renameRank(rank: GuildRank, title: string): void {
    this.save(updateRank(this.ranks(), rank.id, title));
  }

  moveRank(rank: GuildRank, delta: -1 | 1): void {
    const ranks = this.ranks();
    const next = moveRank(ranks, rank.id, delta);
    if (next !== ranks) this.save(next);
  }

  removeRank(rank: GuildRank): void {
    const label = rank.title.trim() || 'sem cargo';
    if (rank.members.length && !confirm(`Excluir a linha "${label}" e os ${rank.members.length} cards dela?`)) return;
    this.saveRemoval(removeRank(this.ranks(), rank.id));
  }

  // --- Cards -----------------------------------------------------------------

  isFull(rank: GuildRank): boolean {
    return rank.members.length >= GUILD_RANK_MAX_MEMBERS;
  }

  /** A ficha já está nesta linha? (não se repete) */
  inRank(rank: GuildRank, entry: TableEntry): boolean {
    return rank.members.some((m) => m.entryId === entry.id);
  }

  addEntry(rank: GuildRank, entry: TableEntry): void {
    const ranks = this.ranks();
    const next = addMember(ranks, rank.id, { id: newId(), entryId: entry.id });
    if (next !== ranks) this.save(next);
  }

  async onImagePicked(rank: GuildRank, input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    input.value = '';
    if (file?.type.startsWith('image/')) await this.addImage(rank, file);
  }

  async pickFromLibrary(rank: GuildRank): Promise<void> {
    const file = (await LibraryPicker.pick(this.dialog, 'imagens')).at(0);
    if (file) await this.addImage(rank, file);
  }

  /** Envia a imagem e põe o card (se a linha encheu enquanto enviava, a imagem é apagada). */
  private async addImage(rank: GuildRank, file: File): Promise<void> {
    const member = await this.session.guildImageMember(file);
    if (!member) return;
    const ranks = this.ranks();
    const next = addMember(ranks, rank.id, member);
    if (next === ranks) this.session.removeGuildImages(member.blobId ? [member.blobId] : []);
    else this.save(next);
  }

  renameMember(rank: GuildRank, member: GuildMember, name: string): void {
    if ((member.name ?? '') !== name) this.save(updateMember(this.ranks(), rank.id, member.id, name));
  }

  removeMember(rank: GuildRank, member: GuildMember): void {
    this.saveRemoval(removeMember(this.ranks(), rank.id, member.id));
  }

  open(view: MemberView): void {
    if (view.entry) this.openEntry.emit(view.entry.id);
  }
}
