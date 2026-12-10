import { ChangeDetectionStrategy, Component, Injector, afterNextRender, computed, effect, inject, input, output, untracked, viewChild } from '@angular/core';
import { MatDividerModule } from '@angular/material/divider';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule, MatMenuTrigger } from '@angular/material/menu';
import { NPC_TOKEN_SHEET, SCENE_LAYERS, SCENE_LAYER_META, SceneLayer } from '../../../../core/models/table-session.model';
import { TableSessionService } from '../../services/table-session.service';
import { layerOf } from '../../state/layers';
import { PresentedPart } from '../../state/presentation';
import { isTokenLocked, transformOf } from '../../state/tokens';

/** O que recebeu o botão direito: um token ou um item no chão, e o ponto do clique (px da janela). */
export type MapMenuTarget = { kind: 'token'; placementId: string; x: number; y: number } | { kind: 'drop'; dropId: string; x: number; y: number };

/** Pedido do menu para mostrar (ou parar de mostrar) uma parte da ficha aos jogadores. */
export interface PresentRequest {
  sheetId: string;
  part: PresentedPart;
}

/**
 * Menu de botão direito do mapa (token ou item no chão), aberto no ponto do clique.
 * Token, para quem o edita: trazer para a frente / enviar para trás, travar, transformação
 * (espelhos, girar 90°, redefinir). Mestre na mesa online: atribuir a um jogador, mostrar a ficha
 * ou o inventário a todos (e abrir a loja do NPC). Item no chão (mestre): frente / trás.
 * Mestre, nos dois: mover para outra camada (Mapa, Tokens ou Mestre).
 * As ações vão direto à sessão; "mostrar" sai para a página, que abre a janela e a apresenta.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-token-menu',
  imports: [MatDividerModule, MatIconModule, MatMenuModule],
  templateUrl: './token-menu.html',
})
export class TokenMenu {
  readonly session = inject(TableSessionService);
  private readonly injector = inject(Injector);

  /** Alvo do botão direito (null = menu fechado). */
  readonly target = input<MapMenuTarget | null>(null);
  /** O menu fechou (a página limpa o alvo). */
  readonly closed = output();
  /** Mostrar ou parar de mostrar a ficha / o inventário aos jogadores. */
  readonly present = output<PresentRequest>();

  private readonly trigger = viewChild.required(MatMenuTrigger);

  // --- O alvo ----------------------------------------------------------------

  readonly token = computed(() => {
    const target = this.target();
    return target?.kind === 'token' ? this.session.resolvedTokenById(target.placementId) : null;
  });
  readonly dropId = computed(() => {
    const target = this.target();
    return target?.kind === 'drop' ? target.dropId : null;
  });

  /** A conta edita o token (frente/trás, trava, transformação). */
  readonly canEdit = computed(() => {
    const token = this.token();
    return !!token && this.session.canEdit(token.entry);
  });
  /** Mestre na mesa online: atribuir e mostrar aos jogadores. */
  readonly gmOnline = computed(() => this.session.role() === 'gm' && this.session.online() !== null && !this.session.spectator());
  readonly locked = computed(() => {
    const token = this.token();
    return !!token && isTokenLocked(token.placement);
  });
  readonly transformed = computed(() => {
    const token = this.token();
    if (!token) return false;
    const t = transformOf(token.placement);
    return t.flipX || t.flipY || t.rotation !== 0;
  });
  /** Ficha que a janela mostra: personagem = a entrada; NPC = a ficha própria do token. */
  readonly sheetId = computed(() => {
    const token = this.token();
    if (!token) return '';
    return token.entry.kind === 'npc' ? NPC_TOKEN_SHEET + token.placement.id : token.entry.id;
  });
  readonly isNpc = computed(() => this.token()?.entry.kind === 'npc');
  /** Jogador a quem a ficha está atribuída (personagem: dono; NPC: quem controla). */
  readonly assignedTo = computed(() => {
    const entry = this.token()?.entry;
    return (entry?.kind === 'npc' ? entry.controllerUserId : entry?.ownerUserId) ?? null;
  });
  readonly shopOpen = computed(() => !!this.token()?.placement.inventoryPublic);

  // --- Camadas (só o mestre) ---------------------------------------------------

  readonly layers = SCENE_LAYERS;
  readonly isGm = computed(() => this.session.role() === 'gm');
  /** Camada atual do alvo (token ou item no chão). */
  readonly currentLayer = computed<SceneLayer | null>(() => {
    const token = this.token();
    if (token) return layerOf(token.placement);
    const dropId = this.dropId();
    const drop = dropId ? this.session.dropById(dropId)?.drop : undefined;
    return drop ? layerOf(drop) : null;
  });

  layerLabel(layer: SceneLayer): string {
    return SCENE_LAYER_META[layer].label;
  }

  /** Leva o alvo para a camada escolhida. */
  moveToLayer(layer: SceneLayer): void {
    const token = this.token();
    const dropId = this.dropId();
    if (token) this.session.setTokenLayer(token.placement.id, layer);
    else if (dropId) this.session.setDropLayer(dropId, layer);
  }

  constructor() {
    // Alvo novo: posiciona a âncora no ponto do clique e abre o menu depois de desenhá-la lá
    effect(() => {
      if (!this.target()) return;
      untracked(() =>
        afterNextRender({ write: () => (this.hasItems() ? this.trigger().openMenu() : this.closed.emit()) }, { injector: this.injector }),
      );
    });
  }

  /** Há o que mostrar (jogador sem permissão sobre o token não ganha menu vazio). */
  hasItems(): boolean {
    return (
      this.canEdit() || (this.token() !== null && (this.gmOnline() || this.isGm())) || (this.dropId() !== null && this.session.canManageDrops())
    );
  }

  /** Gira a imagem mais 90° no sentido horário. */
  rotate90(): void {
    const token = this.token();
    if (token) this.session.rotateTokenTo(token.placement.id, transformOf(token.placement).rotation + 90);
  }

  /** Atribui a ficha do token a um jogador (null = ninguém / só o mestre). */
  assign(userId: string | null): void {
    const token = this.token();
    if (token) this.session.assignEntry(token.entry.id, userId);
  }

  /** A parte da ficha está sendo mostrada aos jogadores agora. */
  isPresented(part: PresentedPart): boolean {
    return this.session.presentedOf(this.sheetId())?.part === part;
  }
}
