import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, ElementRef, inject, input, signal, untracked, viewChild } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RouterLink } from '@angular/router';
import { NPC_TOKEN_SHEET, ROLL_OUTCOMES, RollResult, TABLE_ENTRY_META, TableEntry, hasSheet } from '../../core/models/table-session.model';
import { WORLD_ITEM_META } from '../../core/models/world-item.model';
import { OnlineTable, OnlineTablesService } from '../../core/services/online-tables.service';
import { FloatingWindow } from '../../shared/components/floating-window/floating-window';
import { WindowManagerService } from '../../shared/services/window-manager.service';
import { DocumentEditor } from '../worldbuild/components/document-editor/document-editor';
import { ImageViewer } from '../worldbuild/components/image-viewer/image-viewer';
import { ItemCard } from '../worldbuild/components/item-card/item-card';
import { RaceCard } from '../worldbuild/components/race-card/race-card';
import { TimelineEditor } from '../worldbuild/components/timeline-editor/timeline-editor';
import { WorldNpcSheet } from '../worldbuild/directives/world-npc-sheet.directive';
import { WorldbuildService } from '../worldbuild/services/worldbuild.service';
import { ActionBar } from './components/action-bar/action-bar';
import { CharacterSheetView } from './components/character-sheet/character-sheet';
import { GuildSheetView } from './components/guild-sheet/guild-sheet';
import { EntryWindow } from './components/entry-window/entry-window';
import { EquippedItemWindow, parseEquippedWindow } from './components/equipped-item-window/equipped-item-window';
import { OnlinePlayers } from './components/online-players/online-players';
import { ChallengeBars } from './components/challenge-bars/challenge-bars';
import { DROP_WINDOW, DropWindow } from './components/drop-window/drop-window';
import { DropDocumentWindow } from './components/drop-document-window/drop-document-window';
import { isDocumentDrop } from './state/drops';
import { itemSources } from './components/sheet-inventory/sheet-inventory';
import { inventoryRow } from './utils/inventory';
import { TableItemWindow } from './components/table-item-window/table-item-window';
import { MapStage } from './components/map-stage/map-stage';
import { MapMenuTarget, PresentRequest, TokenMenu } from './components/token-menu/token-menu';
import { MapMenu } from './components/map-menu/map-menu';
import { SceneBar } from './components/scene-bar/scene-bar';
import { SidePanel, sidePanelTabsFor } from './components/side-panel/side-panel';
import { ImmersiveRails } from './components/immersive-rails/immersive-rails';
import { TABLE_TOOLS, ToolBar, toolAllowed } from './components/tool-bar/tool-bar';
import { TokenWindow } from './components/token-window/token-window';
import { BlobUrlService } from '../../shared/services/blob-url.service';
import { BlobReader } from '../../core/services/blob-reader';
import { SheetStore } from '../../core/services/sheet-store';
import { SoundMixerService } from './services/sound-mixer.service';
import { AmbientSoundService } from './services/ambient-sound.service';
import { QuickbarAction } from './utils/quickbar-slots';
import { VoiceService } from './services/voice.service';
import { STREAMER_COLUMNS, StreamerOverlay } from './components/streamer-overlay/streamer-overlay';
import { StreamerPanel } from './components/streamer-panel/streamer-panel';
import { SkillList } from './components/skill-list/skill-list';
import { SkillReminder } from './components/skill-reminder/skill-reminder';
import { SKILL_ICON } from './components/skill-card/skill-card';
import { SCENE_TAG_ICON, SceneTagList } from './components/scene-tag-list/scene-tag-list';
import { ScrollMirror } from './directives/scroll-mirror.directive';
import { ShowcaseMirror } from './services/showcase-mirror.service';
import { SKILL_REMINDER_MS, TableSessionService, tokenSheetPlacement } from './services/table-session.service';
import { formatModifier } from './utils/dice';

/** O que uma janela da mesa está exibindo. */
interface WindowContent {
  title: string;
  icon: string;
  color: string;
  /** Tipo de conteúdo, usado para escolher o componente. */
  type:
    | 'entry'
    | 'sheet'
    | 'guild'
    | 'token'
    | 'equipped'
    | 'table-item'
    | 'drop'
    | 'drop-document'
    | 'document'
    | 'timeline'
    | 'image'
    | 'item'
    | 'npc'
    | 'race'
    | 'streamer'
    | 'skills'
    | 'scene-tags';
}

/** Prefixo do id das janelas "Token" (token:<id do token colocado>). */
const TOKEN_WINDOW = 'token:';
/** Id da janela do painel do Modo Streamer. */
const STREAMER_WINDOW = 'streamer';
/** Id da janela da lista de Habilidades da mesa. */
export const SKILLS_WINDOW = 'skills';
/** Id da janela dos Rótulos de Cena (da cena aberta). */
export const SCENE_TAGS_WINDOW = 'scene-tags';
/** Para onde o mestre pode mandar uma janela: a transmissão (Modo Streamer) ou a tela dos jogadores. */
type ShowTarget = 'stream' | 'players';
const STREAM_ONLY: readonly ShowTarget[] = ['stream'];
const STREAM_AND_PLAYERS: readonly ShowTarget[] = ['stream', 'players'];
/**
 * O que cada tipo de janela pode mostrar (não configurações). Aos jogadores, por enquanto, só as
 * fichas da mesa (o servidor entrega a ficha a eles); itens, documentos e mapas entram aqui depois.
 */
const SHOW_TARGETS: Partial<Record<WindowContent['type'], readonly ShowTarget[]>> = {
  sheet: STREAM_AND_PLAYERS,
  guild: STREAM_AND_PLAYERS,
  npc: STREAM_ONLY,
  item: STREAM_ONLY,
  document: STREAM_ONLY,
  timeline: STREAM_ONLY,
  image: STREAM_ONLY,
  race: STREAM_ONLY,
  'table-item': STREAM_ONLY,
  drop: STREAM_ONLY,
  'drop-document': STREAM_ONLY,
  equipped: STREAM_ONLY,
};
/** Janelas que podem ir à transmissão (a visão do streamer só exibe estas). */
const SHOWCASE_TYPES: ReadonlySet<WindowContent['type']> = new Set(
  (Object.keys(SHOW_TARGETS) as WindowContent['type'][]).filter((type) => SHOW_TARGETS[type]?.includes('stream')),
);

/** Tamanho inicial das janelas por tipo de conteúdo. */
const WINDOW_SIZES: Record<WindowContent['type'], { width: number; height: number }> = {
  entry: { width: 520, height: 480 },
  sheet: { width: 880, height: 700 },
  guild: { width: 880, height: 700 },
  token: { width: 460, height: 560 },
  equipped: { width: 420, height: 600 },
  'table-item': { width: 420, height: 600 },
  drop: { width: 420, height: 680 },
  'drop-document': { width: 720, height: 640 },
  document: { width: 720, height: 600 },
  timeline: { width: 620, height: 560 },
  image: { width: 720, height: 520 },
  item: { width: 420, height: 600 },
  npc: { width: 880, height: 700 },
  race: { width: 460, height: 680 },
  streamer: { width: 380, height: 640 },
  skills: { width: 760, height: 640 },
  'scene-tags': { width: 380, height: 460 },
};

/** Espaço ocupado por cada barra (para enquadrar o mapa na área livre). */
const PANEL_SPACE = { top: 56, left: 72, right: 328, bottom: 92 };
/** Modo imersivo: espaço das faixas finas de ícones em cada borda (8px da borda + a faixa + folga). */
const RAIL_SPACE = 52;
/** Modo imersivo: espaço da aba do painel da mesa aberta pela faixa direita (faixa + painel de 304px). */
const PEEK_SIDE_SPACE = 360;

/**
 * Tela da mesa de jogo — a mais importante do app.
 *
 * O mapa ocupa a tela inteira e as barras flutuam sobre ele:
 * - topo: cenas/mapas         - esquerda: ferramentas
 * - direita: fichas, lore, sons, automações
 * - baixo: barra de ações (mestre/jogador)
 * Todas podem ser escondidas; no modo imersivo (tecla "\") viram faixas finas de ícones, e cada ícone
 * abre só a peça dele (`session.peek`).
 * Arquivos abrem em janelas que podem ser movidas, redimensionadas,
 * minimizadas e fixadas em qualquer ponto da tela.
 *
 * Rota /mesa-online/:id: o estado vem da sala do servidor (`TableSessionService.connect`); o papel é
 * o da conta e as rolagens são feitas no servidor.
 * Visão do Modo Streamer (rota /mesa-online/:id/transmissao, `streamer`): só o mapa, as Barras de
 * Desafio e o `StreamerOverlay` (câmera automática e cartões); sem barras, janelas nem atalhos.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-game-table',
  imports: [
    NgTemplateOutlet,
    RouterLink,
    MatButtonModule,
    MatIconModule,
    MatMenuModule,
    MatTooltipModule,
    FloatingWindow,
    MapStage,
    TokenMenu,
    MapMenu,
    SceneBar,
    ToolBar,
    SidePanel,
    ImmersiveRails,
    ActionBar,
    OnlinePlayers,
    ChallengeBars,
    StreamerOverlay,
    StreamerPanel,
    SkillList,
    SkillReminder,
    SceneTagList,
    ScrollMirror,
    EntryWindow,
    CharacterSheetView,
    GuildSheetView,
    TokenWindow,
    EquippedItemWindow,
    TableItemWindow,
    DropWindow,
    DropDocumentWindow,
    WorldNpcSheet,
    DocumentEditor,
    TimelineEditor,
    ImageViewer,
    ItemCard,
    RaceCard,
  ],
  providers: [
    TableSessionService,
    // As fichas da mesa leem e gravam pela sessão
    { provide: SheetStore, useExisting: TableSessionService },
    SoundMixerService,
    // Som ambiente: as áreas de som do mapa, tocadas pela posição dos tokens de quem ouve
    AmbientSoundService,
    // Voz da mesa online (microfone e vozes dos outros, pelo servidor)
    VoiceService,
    // Modo Streamer: rolagem, aba e itens da janela mostrada, entre a aba do mestre e a do streamer
    ShowcaseMirror,
    // Imagens da página: lidas pela sessão (navegador ou, na mesa online, o servidor)
    BlobUrlService,
    { provide: BlobReader, useExisting: TableSessionService },
    WindowManagerService,
  ],
  templateUrl: './game-table.html',
  host: {
    class: 'relative block h-dvh overflow-hidden',
    '(window:keydown)': 'onKeydown($event)',
    // Soltar WASD/setas encerra o movimento do token; perder o foco também
    '(window:keyup)': 'map()?.handleKeyUp($event)',
    '(window:blur)': 'map()?.stopKeyMove()',
    '(window:pagehide)': 'session.flush()',
  },
})
export class GameTablePage {
  readonly session = inject(TableSessionService);
  readonly windows = inject(WindowManagerService);
  private readonly onlineTables = inject(OnlineTablesService);
  private readonly worldbuild = inject(WorldbuildService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly mixer = inject(SoundMixerService);
  /** Criado com a página (não com os cards): as vozes tocam mesmo no modo imersivo. */
  private readonly voice = inject(VoiceService);
  private readonly mirror = inject(ShowcaseMirror);

  /** Id da mesa (parâmetro da rota /mesa-online/:id). */
  readonly id = input.required<string>();
  /**
   * Visão do Modo Streamer (dado da rota /mesa-online/:id/transmissao): só o mapa, com o que os
   * jogadores veem, câmera automática e nada para clicar. Muda; sem avisos na tela.
   */
  readonly streamer = input(false);
  /** Colunas da visão do streamer (a janela mostrada fica entre elas). */
  readonly streamerColumns = STREAMER_COLUMNS;

  /** Jogador: janelas mostradas pelo mestre já tratadas e as que este aviso abriu (controle interno). */
  private readonly presentedHere = new Set<string>();
  private readonly openedByPresent = new Set<string>();

  /** Mesa aberta (dados vindos do servidor), se já conferida, e o erro, se não abriu. */
  readonly table = signal<OnlineTable | null>(null);
  readonly tablesLoaded = signal(false);
  readonly onlineError = signal('');

  /** Mestre: único que edita a lore na mesa (o jogador só lê o que foi revelado). */
  readonly isGm = computed(() => this.session.role() === 'gm');

  protected readonly map = viewChild(MapStage);
  private readonly windowLayer = viewChild<ElementRef<HTMLElement>>('windowLayer');

  /** Área ocupada pelas barras visíveis (usada para enquadrar o mapa). */
  readonly insets = computed(() => {
    // Visão do streamer: pessoas à esquerda, acontecimentos à direita; o mapa fica no meio
    if (this.streamer()) return { top: 0, left: STREAMER_COLUMNS.left, right: STREAMER_COLUMNS.right, bottom: 0 };
    // Modo imersivo: só as faixas de ícones contam (o que elas abrem flutua sobre o mapa)
    if (this.session.immersive()) return { top: RAIL_SPACE, left: RAIL_SPACE, right: RAIL_SPACE, bottom: RAIL_SPACE };
    const p = this.session.panels();
    return {
      top: p.scenes ? PANEL_SPACE.top : 0,
      left: p.tools ? PANEL_SPACE.left : 0,
      right: p.side ? PANEL_SPACE.right : 0,
      bottom: p.actions ? PANEL_SPACE.bottom : 0,
    };
  });

  /** Onde fica a barra de ações (e o lembrete das Habilidades acima dela): a área livre entre as barras, em px. */
  readonly actionsArea = computed(() => {
    if (this.session.immersive()) {
      // Acima da faixa de baixo e fora da aba do painel aberta à direita
      return { bottom: RAIL_SPACE, left: RAIL_SPACE, right: this.session.peek().side ? PEEK_SIDE_SPACE : RAIL_SPACE };
    }
    const p = this.session.panels();
    return { bottom: 12, left: p.tools ? 60 : 0, right: p.side ? 316 : 0 };
  });

  /** Modo imersivo: a aba do painel da mesa aberta pela faixa direita (ícone e nome para o cabeçalho). */
  readonly peekTab = computed(() => sidePanelTabsFor(this.session.role()).find((t) => t.id === this.session.peek().side) ?? null);

  constructor() {
    // Som ambiente: criado com a página (toca mesmo sem a ferramenta aberta)
    inject(AmbientSoundService);

    // Mostrar aos jogadores: a janela que o mestre mostra abre na tela do jogador (uma vez: fechar
    // não a reabre) e fecha quando o mestre para. Tenta de novo quando a ficha chega no estado,
    // que pode vir depois do aviso (`content` lido aqui é rastreado).
    effect(() => {
      if (this.isGm() || this.streamer()) return;
      const ids = new Set(this.session.presented().map((p) => p.id));
      for (const id of [...this.presentedHere]) {
        if (ids.has(id)) continue;
        this.presentedHere.delete(id);
        if (this.openedByPresent.delete(id)) untracked(() => this.windows.close(id));
      }
      for (const id of ids) {
        if (this.presentedHere.has(id) || !this.content(id)) continue;
        this.presentedHere.add(id);
        untracked(() => {
          // Já aberta pelo próprio jogador: só traz para a frente (e não fecha quando o mestre parar)
          if (!this.windows.windows().some((w) => w.id === id)) this.openedByPresent.add(id);
          this.open(id);
        });
      }
    });

    // Lembrete das Habilidades (Automação usada): some sozinho depois de SKILL_REMINDER_MS
    effect((onCleanup) => {
      const reminder = this.session.skillReminder();
      if (!reminder) return;
      const timer = setTimeout(() => {
        if (untracked(this.session.skillReminder) === reminder) this.session.skillReminder.set(null);
      }, SKILL_REMINDER_MS);
      onCleanup(() => clearTimeout(timer));
    });
    // Abre a mesa quando o id muda (untracked: só o id dispara o efeito): confere a mesa no
    // servidor (mensagem clara se não abrir), abre o mundo dela e entra na sala
    effect((onCleanup) => {
      const id = this.id();
      let cancelled = false;
      onCleanup(() => (cancelled = true));
      untracked(() => this.openOnline(id, () => cancelled));
    });
    inject(DestroyRef).onDestroy(() => {
      this.session.flush();
      this.session.disconnect();
      this.worldbuild.closeOnline();
    });

    // O navegador bloqueou os sons da mesa até a pessoa interagir com a página
    effect(() => {
      if (this.mixer.blocked()) untracked(() => this.snackBar.open('Clique em qualquer lugar para ouvir os sons da mesa.', undefined, { duration: 6000 }));
    });
    effect(() => {
      if (this.voice.blocked()) untracked(() => this.snackBar.open('Clique em qualquer lugar para ouvir as vozes da mesa.', undefined, { duration: 6000 }));
    });
    // Microfone que não ligou (bloqueado, ocupado, ausente)
    effect(() => {
      const error = this.voice.error();
      if (error) untracked(() => this.snackBar.open(error, undefined, { duration: 6000 }));
    });

    // Avisos do mundo do servidor: item não salvo, envio recusado
    // (a visão do streamer não mostra avisos: eles apareceriam na transmissão)
    effect(() => {
      const notice = this.worldbuild.notice();
      if (notice && !this.streamer()) untracked(() => this.snackBar.open(notice.text, undefined, { duration: 4000 }));
    });

    // Avisos da sala do servidor: comando recusado, erro, conexão perdida de vez
    effect(() => {
      const notice = this.session.roomNotice();
      if (notice && !this.streamer()) untracked(() => this.snackBar.open(notice.text, undefined, { duration: 4000 }));
    });
    effect(() => {
      const problem = this.session.roomProblem();
      if (problem) untracked(() => this.snackBar.open(problem, 'OK', { duration: 10000 }));
    });
    // Rolagem feita pelo servidor: o mesmo aviso da rolagem local
    effect(() => {
      const message = this.session.serverRoll();
      if (message?.roll && !this.streamer()) untracked(() => this.snackBar.open(this.rollText(message.author, message.roll!), undefined, { duration: 3500 }));
    });

    // Fecha janelas "Token" e fichas de token de tokens removidos do mapa, e as de itens que saíram do chão
    effect(() => {
      const stale = this.windows.windows().filter((w) => {
        if (w.id.startsWith(DROP_WINDOW)) return !this.session.dropById(w.id.slice(DROP_WINDOW.length));
        const placementId = w.id.startsWith(TOKEN_WINDOW) ? w.id.slice(TOKEN_WINDOW.length) : tokenSheetPlacement(w.id);
        return placementId !== null && !this.session.resolvedTokenById(placementId);
      });
      if (stale.length) untracked(() => this.windows.closeMany(stale.map((w) => w.id)));
    });
  }

  /** Abre a mesa: busca os dados dela no servidor e conecta na sala. */
  private async openOnline(id: string, cancelled: () => boolean): Promise<void> {
    this.tablesLoaded.set(false);
    this.table.set(null);
    this.onlineError.set('');
    try {
      const table = await this.onlineTables.get(id);
      if (cancelled()) return;
      this.table.set(table);
      // A visão do streamer só lê o mundo (para desenhar os tokens), nunca grava
      const streamer = this.streamer();
      this.worldbuild.openOnline({ worldId: table.worldId, tableId: id, canEdit: table.role === 'gm' && !streamer });
      this.session.connect(id, { streamer });
      // Aba do mestre e visão do streamer, no mesmo navegador: o espelho da janela mostrada
      this.mirror.open(id);
    } catch (e) {
      if (cancelled()) return;
      this.onlineError.set(e instanceof Error ? e.message : 'Não foi possível abrir a mesa.');
    } finally {
      if (!cancelled()) this.tablesLoaded.set(true);
    }
  }

  // --- Janelas -------------------------------------------------------------

  /**
   * Descobre o que mostrar numa janela (arquivo/token da mesa ou item do mundo da mesa).
   * `trusted`: a visão do streamer mostrando o que o mestre escolheu (sem conferir a permissão de
   * quem olha: o servidor já mandou só o objeto mostrado).
   */
  content(id: string, trusted = false): WindowContent | null {
    // Painel do Modo Streamer (mestre, mesa online)
    if (id === STREAMER_WINDOW) {
      return this.isGm() && !this.streamer() ? { title: 'Modo Streamer', icon: 'live_tv', color: 'text-astral-300', type: 'streamer' } : null;
    }
    // Lista de Habilidades da mesa (todos abrem; só o mestre edita). A visão do streamer não tem janelas
    if (id === SKILLS_WINDOW) {
      return this.streamer() ? null : { title: 'Habilidades da mesa', icon: SKILL_ICON, color: 'text-astral-300', type: 'skills' };
    }
    // Rótulos de Cena da cena aberta (todos abrem; só o mestre edita)
    if (id === SCENE_TAGS_WINDOW) {
      return this.streamer() ? null : { title: 'Rótulos de Cena', icon: SCENE_TAG_ICON, color: 'text-astral-300', type: 'scene-tags' };
    }
    if (id.startsWith(TOKEN_WINDOW)) {
      const token = this.session.resolvedTokenById(id.slice(TOKEN_WINDOW.length));
      return token ? { title: `Token: ${token.name}`, icon: 'token', color: TABLE_ENTRY_META[token.entry.kind].color, type: 'token' } : null;
    }
    // Item largado no mapa (o jogador só abre os que vê)
    if (id.startsWith(DROP_WINDOW)) {
      const dropId = id.slice(DROP_WINDOW.length);
      const drop = this.session.dropById(dropId)?.drop;
      if (!drop || !(trusted || this.session.canSeeDrop(dropId))) return null;
      // Documento da Lore no chão: abre o texto (jogador: só leitura, mesmo em pasta não revelada)
      if (isDocumentDrop(drop)) {
        const meta = WORLD_ITEM_META.document;
        const doc = this.worldbuild.byId().get(drop.item.itemId);
        return { title: doc?.name ?? 'Documento', icon: meta.icon, color: meta.color, type: 'drop-document' };
      }
      const name = inventoryRow(drop.item, itemSources(this.worldbuild, this.session)).name;
      return { title: name, icon: 'inventory_2', color: 'text-amber-300', type: 'drop' };
    }
    // Item do inventário de uma ficha (lista "Equipados" da aba Ficha)
    const equipped = parseEquippedWindow(id);
    if (equipped) {
      const item = this.session.inventoryOf(equipped.sheetId).find((i) => i.id === equipped.inventoryId);
      if (!item || !(trusted || this.session.canOpenSheet(equipped.sheetId))) return null;
      const name = inventoryRow(item, itemSources(this.worldbuild, this.session)).name;
      return { title: name, icon: 'inventory_2', color: 'text-amber-300', type: 'equipped' };
    }
    // Ficha própria de um token de NPC (cópia individual)
    const placementId = tokenSheetPlacement(id);
    if (placementId) {
      const token = this.session.resolvedTokenById(placementId);
      if (!token || !(trusted || this.session.canOpenSheet(id))) return null;
      return { title: `${token.name} (token)`, icon: 'smart_toy', color: TABLE_ENTRY_META.npc.color, type: 'sheet' };
    }
    const entry = this.session.entryById().get(id);
    // Guilda: só os membros e o mestre abrem (e todos, em só leitura, enquanto o mestre a mostra)
    if (entry?.kind === 'guild') {
      if (!(trusted || this.session.canEditGuild(entry.id) || this.session.presentedOf(entry.id))) return null;
      const meta = TABLE_ENTRY_META.guild;
      return { title: entry.name, icon: meta.icon, color: meta.color, type: 'guild' };
    }
    // Sons não abrem janela: são controlados direto no mixer da aba Sons.
    // NPC do painel só abre para quem o edita (os jogadores veem NPCs pelos tokens).
    if (entry && entry.kind !== 'sound' && (trusted || !hasSheet(entry.kind) || this.session.canOpenSheet(entry.id))) {
      const meta = TABLE_ENTRY_META[entry.kind];
      // Personagem e NPC abrem a ficha completa (abas); automação, a janela de configuração
      const type = hasSheet(entry.kind) ? 'sheet' : 'entry';
      return { title: entry.name, icon: entry.icon ?? meta.icon, color: meta.color, type };
    }
    // Item criado na mesa por um jogador (aba Lore; visível aos jogadores)
    const tableItem = this.session.tableItemById().get(id);
    if (tableItem) {
      if (!(trusted || this.session.canSeeLoreItem(id))) return null;
      return { title: tableItem.name, icon: 'inventory_2', color: 'text-amber-300', type: 'table-item' };
    }
    // Itens do mundo da mesa: o jogador só abre os que estão em pastas reveladas nesta mesa
    const item = this.worldbuild.byId().get(id);
    if (item && item.type !== 'folder' && (trusted || this.session.canSeeLoreItem(item.id))) {
      const meta = WORLD_ITEM_META[item.type];
      return { title: item.name, icon: meta.icon, color: meta.color, type: item.type };
    }
    return null;
  }

  open(id: string): void {
    const content = this.content(id);
    // Sem permissão (ex.: jogador clicando numa referência a um item que o mestre não revelou): não abre
    if (!content) {
      if (this.worldbuild.byId().has(id)) this.snackBar.open('Este item não foi revelado para os jogadores.');
      return;
    }
    const type = content.type;
    const el = this.windowLayer()?.nativeElement;
    this.windows.open(id, { width: el?.clientWidth ?? 1200, height: el?.clientHeight ?? 800 }, WINDOW_SIZES[type]);
  }

  /** Fecha a janela; se ela estava na transmissão ou na tela dos jogadores, para de mostrar. */
  closeWindow(id: string): void {
    this.windows.close(id);
    if (this.session.showcase()?.id === id) this.session.setShowcase(null);
    if (this.isGm() && this.session.presentedOf(id)) this.session.setPresented(id, false);
  }

  // --- Modo Streamer: mostrar uma janela na transmissão ----------------------------------

  /** O mestre pode mostrar janelas deste tipo (na transmissão e/ou aos jogadores; não configurações). */
  canShowcase(type: WindowContent['type']): boolean {
    return this.isGm() && !this.streamer() && !!SHOW_TARGETS[type]?.length;
  }

  /** O tipo de janela pode ir à tela dos jogadores. */
  canPresent(type: WindowContent['type']): boolean {
    return !!SHOW_TARGETS[type]?.includes('players');
  }

  /** A janela está sendo mostrada aos jogadores agora. */
  isPresented(id: string): boolean {
    return !!this.session.presentedOf(id);
  }

  /** A janela está no ar em algum destino (o botão da barra de título acende). */
  isShown(id: string): boolean {
    return this.isShowcased(id) || this.isPresented(id);
  }

  /** Mostra a janela inteira aos jogadores (ou para, se já estava). */
  togglePresented(id: string): void {
    this.session.setPresented(id, !this.isPresented(id), this.showcaseSheetOf(id));
  }

  /**
   * Menu do token: mostra aos jogadores a ficha ou só o inventário (ou para, se já mostrava essa
   * parte). Abre a janela também na tela do mestre, para ele ver o que está mostrando.
   */
  presentSheet({ sheetId, part }: PresentRequest): void {
    if (this.session.presentedOf(sheetId)?.part === part) {
      this.session.setPresented(sheetId, false);
      return;
    }
    this.open(sheetId);
    this.session.setPresented(sheetId, true, sheetId, part);
  }

  // --- Menu de botão direito do mapa ------------------------------------------------------

  /** Token ou item no chão que recebeu o botão direito (null = menu fechado). */
  readonly menuTarget = signal<MapMenuTarget | null>(null);

  onTokenMenu({ placementId, x, y }: { placementId: string; x: number; y: number }): void {
    this.menuTarget.set({ kind: 'token', placementId, x, y });
  }

  onDropMenu({ dropId, x, y }: { dropId: string; x: number; y: number }): void {
    this.menuTarget.set({ kind: 'drop', dropId, x, y });
  }

  /** Ponto do botão direito no fundo do mapa (null = menu de ferramentas, automações e mapa fechado). */
  readonly backgroundMenuAt = signal<{ x: number; y: number } | null>(null);

  /** A janela está sendo mostrada na transmissão agora. */
  isShowcased(id: string): boolean {
    return this.session.showcase()?.id === id;
  }

  /** Mostra a janela na transmissão (ou para, se já estava). */
  toggleShowcase(id: string): void {
    this.session.setShowcase(this.isShowcased(id) ? null : id, this.showcaseSheetOf(id));
  }

  /** Ficha da mesa que a janela exibe (a visão do streamer precisa recebê-la inteira); itens do mundo: nenhuma. */
  private showcaseSheetOf(id: string): string | undefined {
    const equipped = parseEquippedWindow(id);
    if (equipped) return equipped.sheetId;
    if (tokenSheetPlacement(id)) return id;
    const kind = this.session.entryById().get(id)?.kind;
    return kind === 'character' || kind === 'npc' || kind === 'guild' ? id : undefined;
  }

  /** Visão do streamer: a janela que o mestre está mostrando (null = nenhuma, ou sem o que mostrar). */
  readonly showcaseView = computed(() => {
    const shown = this.streamer() ? this.session.showcase() : null;
    const content = shown ? this.content(shown.id, true) : null;
    return shown && content && SHOWCASE_TYPES.has(content.type) ? { id: shown.id, ...content } : null;
  });

  /**
   * Duplo clique num token: quem pode editá-lo abre a janela "Token" (opções; a ficha abre por lá
   * ou pelo painel lateral). Quem não pode (jogador × NPC que não controla) abre a ficha própria do
   * token, se o mestre deixou a ficha ou o inventário públicos.
   */
  openToken(placementId: string): void {
    const entry = this.session.resolvedTokenById(placementId)?.entry;
    if (!entry) return;
    if (this.session.canEdit(entry)) {
      this.open(TOKEN_WINDOW + placementId);
      return;
    }
    const sheetId = entry.kind === 'npc' ? NPC_TOKEN_SHEET + placementId : entry.id;
    if (this.session.canOpenSheet(sheetId)) this.open(sheetId);
  }

  /** Clique num item no chão: abre o cartão dele (com "Pegar"). */
  openDrop(dropId: string): void {
    this.open(DROP_WINDOW + dropId);
  }

  /** Aviso vindo do mapa (ex.: item que não pôde ser largado). */
  notify(message: string): void {
    this.snackBar.open(message, undefined, { duration: 3000 });
  }

  /** Id do item largado a partir do id da janela. */
  dropOf(windowId: string): string {
    return windowId.slice(DROP_WINDOW.length);
  }

  /** Ficha e item da janela de item equipado (o tipo 'equipped' garante que o id é válido). */
  equippedOf(windowId: string): { sheetId: string; inventoryId: string } {
    return parseEquippedWindow(windowId) ?? { sheetId: '', inventoryId: '' };
  }

  /** Id do token colocado a partir do id da janela "Token". */
  placementOf(windowId: string): string {
    return windowId.slice(TOKEN_WINDOW.length);
  }

  // --- Ações ---------------------------------------------------------------

  /**
   * Uma ação foi usada na barra inferior: rola, registra no chat e, se tiver efeito,
   * o deixa no mouse. O aviso resume o resultado (o detalhe fica no chat).
   */
  onActionUsed(entry: TableEntry, sheetId?: string): void {
    const use = this.session.useAction(entry, sheetId);
    // Recusada antes de rolar (ex.: falta Espírito para o Custo do Aspecto mágico)
    if ('refused' in use) {
      this.snackBar.open(use.refused, undefined, { duration: 4000 });
      return;
    }
    // Mesa online: o resultado chega do servidor (aviso em `serverRoll`); aqui só o efeito armado
    if ('sent' in use) {
      if (use.armed) this.snackBar.open('Rolando no servidor… arraste no mapa para lançar o efeito', undefined, { duration: 3500 });
      return;
    }
    const { author, roll, armed, levelUps } = use;
    const text = this.rollText(author, roll);
    this.snackBar.open(armed ? `${text} · arraste no mapa para lançar o efeito` : text, undefined, { duration: 3500 });
    // Estudo que alcançou o SN: notificação em destaque (também vai para o chat)
    if (levelUps.length) this.snackBar.open(levelUps.join('\n'), 'OK', { duration: 8000 });
  }

  /** Resumo de uma rolagem para o aviso na tela (o detalhe fica no chat). */
  private rollText(author: string, roll: RollResult): string {
    const formula = roll.dice + formatModifier(roll.modifier);
    const mana = roll.mana ? ` · −${roll.mana} Espírito` : '';
    return `${author} · ${roll.action}: ${formula} = ${roll.total} — ${ROLL_OUTCOMES[roll.outcome].label}${mana}`;
  }

  /** Atalhos de teclado da mesa (ignorados enquanto se digita). */
  onKeydown(event: KeyboardEvent): void {
    // A visão do streamer não tem atalhos (nada ali muda a mesa)
    if (this.streamer()) return;
    const target = event.target as HTMLElement;
    if (target.closest('input, textarea, [contenteditable="true"]')) return;

    // Ctrl+Z desfaz a última ação do mapa na cena; Ctrl+Y ou Ctrl+Shift+Z refaz (fora de campos de texto)
    const key = event.key.toLowerCase();
    if ((event.ctrlKey || event.metaKey) && !event.altKey && (key === 'z' || key === 'y')) {
      const redo = key === 'y' || event.shiftKey;
      if (redo ? this.session.redo() : this.session.undo()) event.preventDefault();
      return;
    }
    // Ctrl+C / Ctrl+V: copia o token ou item no chão selecionado / cola uma cópia sob o mouse (inclusive em outra cena)
    if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && this.copyPaste(event.key.toLowerCase())) {
      event.preventDefault();
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return;

    // Teclas que dependem da seleção/ferramenta do mapa (Delete, Esc…)
    if (this.map()?.handleKey(event)) {
      event.preventDefault();
      return;
    }

    // Ferramentas do mestre (Névoa, paredes) não têm atalho no papel de jogador
    const tool = TABLE_TOOLS.find((t) => t.key.toLowerCase() === key && toolAllowed(t, this.session.role()));

    if (tool) this.session.tool.set(tool.id);
    else if (key === 'w' && this.isGm()) this.startWalls();
    else if (key === '\\') this.session.toggleImmersive();
    else if (key === '=' || key === '+') this.map()?.zoomBy(1.2);
    else if (key === '-') this.map()?.zoomBy(1 / 1.2);
    else if (/^[0-9]$/.test(key)) this.useSlot(key === '0' ? 9 : Number(key) - 1);
    else return;

    event.preventDefault();
  }

  /**
   * Ctrl+C copia os tokens selecionados (o principal é a referência ao colar) ou, no mestre, o item
   * no chão selecionado; Ctrl+V cola o que foi copiado por último. Texto selecionado na página tem
   * prioridade (o Ctrl+C copia o texto, como sempre). Retorna true se tratou a tecla.
   */
  private copyPaste(key: string): boolean {
    if (key === 'c') {
      if (window.getSelection()?.toString()) return false;
      const what = this.copySelection();
      if (!what) return false;
      this.snackBar.open(`${what}: Ctrl+V cola sob o mouse.`, undefined, { duration: 2000 });
      return true;
    }
    const map = this.map();
    return key === 'v' && !!map && (map.pasteTokens() || map.pasteDrop());
  }

  /** Copia a seleção do mapa (tokens ou item no chão). Retorna o aviso ou null se não copiou nada. */
  private copySelection(): string | null {
    const dropId = this.session.selectedDropId();
    if (dropId) return this.session.copyDrop(dropId) ? 'Item copiado' : null;
    const primary = this.session.selectedTokenId();
    if (!primary) return null;
    const ids = [primary, ...[...this.session.selectedTokenIds()].filter((id) => id !== primary)];
    const count = this.session.copyTokens(ids);
    if (!count) return null;
    return count === 1 ? 'Token copiado' : `${count} tokens copiados`;
  }

  /** Atalho W: ferramenta Névoa já no modo "Parede — linha". */
  private startWalls(): void {
    this.session.tool.set('fog');
    this.session.wallMode.set('line');
  }

  /** Teclas 1–0: o mesmo que clicar no espaço da Quickbar à mostra. */
  private useSlot(index: number): void {
    const slot = this.session.quickbarSlots()[index];
    if (slot) this.activateSlot(slot.action);
  }

  /** Clique num espaço da Quickbar: usa a ação, abre a janela, toca/para o som ou arma o efeito. */
  activateSlot(action: QuickbarAction): void {
    switch (action.kind) {
      case 'use':
        this.onActionUsed(action.entry);
        return;
      case 'open':
        this.open(action.id);
        return;
      case 'sound':
        void this.mixer.toggle(action.entry);
        return;
      case 'fx':
        this.session.armFx(action.fx, action.label);
        this.snackBar.open(`${action.label}: arraste no mapa para lançar`, undefined, { duration: 2500 });
        return;
    }
  }
}
