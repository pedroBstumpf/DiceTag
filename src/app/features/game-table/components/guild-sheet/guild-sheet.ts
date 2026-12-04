import { CdkConnectedOverlay, CdkOverlayOrigin, ConnectedPosition } from '@angular/cdk/overlay';
import { ChangeDetectionStrategy, Component, Injector, computed, inject, input, output, signal } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { GUILD_LEVEL_STEP, GuildAspect, GuildSheet, GuildTheme } from '../../../../core/models/guild.model';
import { Tag } from '../../../../core/models/tag.model';
import { CURRENCY, CharacterRelation, CharacterStudy, GOAL_STEPS, SHEET_MAX_LEVEL, TokenBar } from '../../../../core/models/table-session.model';
import { ServerAccountService } from '../../../../core/services/server-account.service';
import { newId } from '../../../../core/utils/id';
import { LibraryPicker } from '../../../../shared/components/library-picker/library-picker';
import { TagEditor } from '../../../../shared/components/tag-editor/tag-editor';
import { BlobUrlService } from '../../../../shared/services/blob-url.service';
import { readableTextOn } from '../../../../shared/utils/color';
import { handleUndoKeys } from '../../../../shared/utils/undo-keys';
import { WorldbuildService } from '../../../worldbuild/services/worldbuild.service';
import { TableSessionService } from '../../services/table-session.service';
import { ShowcaseMirror } from '../../services/showcase-mirror.service';
import { inventoryRow } from '../../utils/inventory';
import { typingText } from '../../utils/typing';
import { equippedWindowId } from '../equipped-item-window/equipped-item-window';
import { GuildHierarchy } from '../guild-hierarchy/guild-hierarchy';
import { LevelPips } from '../level-pips/level-pips';
import { LevelDiamond } from '../level-diamond/level-diamond';
import { QuickRoll } from '../quick-roll/quick-roll';
import { SheetInventory, itemSources } from '../sheet-inventory/sheet-inventory';
import { SheetNotes } from '../sheet-notes/sheet-notes';

/** Abas da ficha de guilda. */
type GuildTab = 'sheet' | 'inventory' | 'notes' | 'hierarchy';

const TABS: { id: GuildTab; icon: string; label: string }[] = [
  { id: 'sheet', icon: 'badge', label: 'Ficha' },
  { id: 'inventory', icon: 'backpack', label: 'Inventário' },
  { id: 'notes', icon: 'edit_note', label: 'Anotações' },
  { id: 'hierarchy', icon: 'account_tree', label: 'Hierarquia' },
];

/**
 * Ficha de guilda (janela da mesa), com modelo próprio (`TableEntry.guild`):
 * - Ficha: Membros (só o mestre escolhe quem faz parte), Básico (imagem e nome), Status (cinco
 *   barras e etiquetas), Relações, três Temas (aspectos de 2 a 12, um Defeito e um Objetivo),
 *   Equipados e Pesquisas e Construções;
 * - Inventário e Anotações: as mesmas peças da ficha de personagem (a guilda é vista como ficha);
 * - Hierarquia: o organograma da guilda (`GuildHierarchy`).
 * "Rolar pela guilda" abre a rolagem básica com a guilda como quem rola.
 *
 * Só membros e o mestre abrem a guilda (a janela não abre para os outros: `canOpenSheet`).
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-guild-sheet',
  imports: [
    CdkConnectedOverlay,
    CdkOverlayOrigin,
    MatIconModule,
    MatTooltipModule,
    TagEditor,
    LevelPips,
    LevelDiamond,
    QuickRoll,
    SheetInventory,
    SheetNotes,
    GuildHierarchy,
  ],
  templateUrl: './guild-sheet.html',
  host: {
    class: 'flex h-full flex-col outline-none',
    // Focável: clicar em qualquer ponto da guilda leva o Ctrl+Z / Ctrl+Y para ela
    tabindex: '-1',
    '(keydown)': 'onUndoKeys($event)',
  },
})
export class GuildSheetView {
  readonly session = inject(TableSessionService);
  private readonly injector = inject(Injector);
  readonly blobs = inject(BlobUrlService);
  readonly textOn = readableTextOn;
  private readonly account = inject(ServerAccountService);
  private readonly dialog = inject(MatDialog);
  private readonly worldbuild = inject(WorldbuildService);

  /** Id da entrada da guilda. */
  readonly guildId = input.required<string>();
  /** Pedido para abrir outra ficha ou item numa janela. */
  readonly openEntry = output<string>();

  // --- Dados ---------------------------------------------------------------

  readonly entry = computed(() => {
    const entry = this.session.entryById().get(this.guildId());
    return entry?.kind === 'guild' ? entry : null;
  });
  readonly guild = computed<GuildSheet | null>(() => {
    const entry = this.entry();
    return entry ? this.session.guildOf(entry) : null;
  });
  readonly canEdit = computed(() => this.session.canEditGuild(this.guildId()));
  readonly isGm = computed(() => this.session.role() === 'gm');

  readonly maxLevel = SHEET_MAX_LEVEL;
  readonly step = GUILD_LEVEL_STEP;
  readonly goalSteps = GOAL_STEPS;
  readonly currency = CURRENCY;

  // --- Abas ----------------------------------------------------------------

  readonly tabs = TABS;
  private readonly chosenTab = signal<GuildTab>('sheet');
  /** Espelho do Modo Streamer: a aba que o mestre abre vai para a transmissão. */
  private readonly mirror = inject(ShowcaseMirror, { optional: true });
  /** Aba aberta; na visão do streamer, a que o mestre abriu na guilda dele. */
  readonly tab = computed<GuildTab>(() => {
    const mirrored = this.session.spectator() ? this.mirror?.tabs().get(this.guildId()) : undefined;
    return TABS.find((t) => t.id === mirrored)?.id ?? this.chosenTab();
  });

  selectTab(tab: GuildTab): void {
    this.chosenTab.set(tab);
    this.mirror?.publishTab(this.guildId(), tab);
  }

  /** "Ana está editando esta ficha…" (mesa online). */
  readonly editors = computed(() => this.session.editorsOf(this.guildId()));
  editingText(editors: string[]): string {
    return typingText(editors, 'editando esta guilda');
  }

  // --- Desfazer e refazer --------------------------------------------------

  /** Ctrl+Z / Ctrl+Y na guilda: desfaz e refaz as alterações desta pessoa nela (`SheetStore`). */
  onUndoKeys(event: KeyboardEvent): void {
    const id = this.guildId();
    handleUndoKeys(event, this.injector, () => this.session.undoSheet(id), () => this.session.redoSheet(id));
  }

  // --- Rolar pela guilda ---------------------------------------------------

  readonly rollOpen = signal(false);
  readonly rollPositions: ConnectedPosition[] = [
    { originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 8 },
    { originX: 'end', originY: 'top', overlayX: 'end', overlayY: 'bottom', offsetY: -8 },
  ];

  onRollOutside(event: MouseEvent, button: HTMLElement): void {
    if (!button.contains(event.target as Node)) this.rollOpen.set(false);
  }

  // --- Membros (mestre) ----------------------------------------------------

  /** Contas que podem fazer parte: os jogadores da mesa e quem já é membro (mesmo sem personagem). */
  readonly memberOptions = computed(() => {
    const players = this.session.players();
    const known = new Set(players.map((p) => p.userId));
    const others = (this.entry()?.memberUserIds ?? []).filter((id) => !known.has(id)).map((userId) => ({ userId, label: 'Outra conta' }));
    return [...players, ...others];
  });

  isMember(userId: string): boolean {
    return !!this.entry()?.memberUserIds?.includes(userId);
  }

  toggleMember(userId: string): void {
    const current = this.entry()?.memberUserIds ?? [];
    const next = current.includes(userId) ? current.filter((id) => id !== userId) : [...current, userId];
    this.session.setGuildMembers(this.guildId(), next);
  }

  // --- Básico --------------------------------------------------------------

  rename(value: string): void {
    this.session.renameSheet(this.guildId(), value);
  }

  async onImagePicked(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    input.value = '';
    if (file?.type.startsWith('image/')) await this.session.setGuildImage(this.guildId(), file);
  }

  /** Mesa online, e quem olha é o dono do app: a biblioteca de arquivos está disponível. */
  readonly canUseLibrary = computed(() => !!this.session.online() && this.account.isOwner());

  async pickImageFromLibrary(): Promise<void> {
    const file = (await LibraryPicker.pick(this.dialog, 'imagens')).at(0);
    if (file) await this.session.setGuildImage(this.guildId(), file);
  }

  private update(patch: Partial<GuildSheet>): void {
    this.session.updateGuild(this.guildId(), patch);
  }

  // --- Status --------------------------------------------------------------

  /** Máximo das barras: só o mestre altera. */
  readonly canEditMax = computed(() => this.session.canEditStatusMax());

  stepBar(bar: TokenBar, delta: number): void {
    this.patchBar(bar.id, { value: Math.min(bar.max, Math.max(0, bar.value + delta)) });
  }

  setBarNumber(bar: TokenBar, field: 'value' | 'max', raw: string): void {
    if (field === 'max' && !this.canEditMax()) return;
    const n = Number(raw);
    if (raw !== '' && Number.isFinite(n)) this.patchBar(bar.id, { [field]: Math.max(0, Math.round(n)) });
  }

  percent(bar: TokenBar): number {
    return bar.max > 0 ? Math.min(100, Math.max(0, (bar.value / bar.max) * 100)) : 0;
  }

  setTags(tags: Tag[]): void {
    this.update({ tags });
  }

  private patchBar(id: string, patch: Partial<TokenBar>): void {
    this.update({ bars: (this.guild()?.bars ?? []).map((b) => (b.id === id ? { ...b, ...patch } : b)) });
  }

  // --- Relações ------------------------------------------------------------

  addRelation(): void {
    const relation: CharacterRelation = { id: newId(), name: '', level: 1, description: '' };
    this.update({ relations: [...(this.guild()?.relations ?? []), relation] });
  }

  updateRelation(id: string, patch: Partial<CharacterRelation>): void {
    this.update({ relations: (this.guild()?.relations ?? []).map((r) => (r.id === id ? { ...r, ...patch } : r)) });
  }

  removeRelation(id: string): void {
    this.update({ relations: (this.guild()?.relations ?? []).filter((r) => r.id !== id) });
  }

  // --- Temas ---------------------------------------------------------------

  updateTheme(id: string, patch: Partial<GuildTheme>): void {
    this.update({ themes: (this.guild()?.themes ?? []).map((t) => (t.id === id ? { ...t, ...patch } : t)) });
  }

  addAspect(theme: GuildTheme): void {
    this.updateTheme(theme.id, { tags: [...theme.tags, { id: newId(), text: '', level: 1 }] });
  }

  updateAspect(theme: GuildTheme, aspectId: string, patch: Partial<GuildAspect>): void {
    this.updateTheme(theme.id, { tags: theme.tags.map((a) => (a.id === aspectId ? { ...a, ...patch } : a)) });
  }

  removeAspect(theme: GuildTheme, aspectId: string): void {
    this.updateTheme(theme.id, { tags: theme.tags.filter((a) => a.id !== aspectId) });
  }

  updateFlaw(theme: GuildTheme, patch: Partial<GuildAspect>): void {
    this.updateTheme(theme.id, { flaw: { ...theme.flaw, ...patch } });
  }

  /** Clicar no último marcador aceso desmarca ele (permite voltar a 0). */
  setGoalProgress(theme: GuildTheme, value: number): void {
    this.updateTheme(theme.id, { goalProgress: value === theme.goalProgress ? value - 1 : value });
  }

  /** Marcadores vermelhos de abandono (chegam como -1…-5); clicar no último aceso desmarca ele. */
  setGoalAbandon(theme: GuildTheme, signed: number): void {
    const value = Math.abs(signed);
    this.updateTheme(theme.id, { goalAbandon: value === theme.goalAbandon ? value - 1 : value });
  }

  // --- Pesquisas e Construções ---------------------------------------------

  updateResearch(id: string, patch: Partial<CharacterStudy>): void {
    this.update({ researches: (this.guild()?.researches ?? []).map((s) => (s.id === id ? { ...s, ...patch } : s)) });
  }

  /** SA ou SN digitado (inteiro ≥ 0; texto inválido é ignorado; SN vazio = 0, sem definir). */
  setResearchNumber(id: string, field: 'sa' | 'sn', raw: string): void {
    const n = raw.trim() === '' ? 0 : Number(raw);
    if (Number.isFinite(n)) this.updateResearch(id, { [field]: Math.max(0, Math.round(n)) });
  }

  researchPercent(study: CharacterStudy): number {
    return study.sn > 0 ? Math.min(100, (study.sa / study.sn) * 100) : 0;
  }

  // --- Eiros e Equipados ---------------------------------------------------

  setEiros(raw: string): void {
    const n = Number(raw);
    if (raw.trim() !== '' && Number.isFinite(n)) this.update({ eiros: Math.max(0, Math.round(n)) });
  }

  readonly equipped = computed(() => {
    const sources = itemSources(this.worldbuild, this.session);
    return (this.guild()?.inventory ?? []).filter((i) => i.equipped).map((i) => inventoryRow(i, sources));
  });

  openEquipped(inventoryId: string): void {
    this.openEntry.emit(equippedWindowId(this.guildId(), inventoryId));
  }
}
