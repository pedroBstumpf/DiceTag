import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, output, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { DICE_KINDS, DiceKind, GUILD_DICE_KINDS, ROLL_OUTCOMES, RollConfig, SceneTag } from '../../../../core/models/table-session.model';
import { Tag } from '../../../../core/models/tag.model';
import { AutoFocus } from '../../../../shared/directives/auto-focus.directive';
import { SkillReminder } from '../skill-reminder/skill-reminder';
import { SheetTagOption, TableSessionService } from '../../services/table-session.service';
import { NEGATED_TAG_PREFIX, StatusPick, clampSpirit, formatModifier, maxSpirit, quickModifier, rollUsesTags } from '../../utils/dice';

/** Tags e defeitos de um tema (ou etiquetas de um item equipado), para agrupar no painel. */
interface ThemeGroup {
  theme: string;
  tags: SheetTagOption[];
}

/** Próximo sinal de uma escolha com três estados: fora → bônus (+) → penalidade (−) → fora. */
function cycleSign(map: ReadonlyMap<string, 1 | -1>, id: string): Map<string, 1 | -1> {
  const next = new Map(map);
  const sign = next.get(id);
  if (!sign) next.set(id, 1);
  else if (sign === 1) next.set(id, -1);
  else next.delete(id);
  return next;
}

/** Agrupa as tags pela origem (tema ou item), na ordem da ficha. */
function groupByTheme(tags: SheetTagOption[]): ThemeGroup[] {
  const groups = new Map<string, SheetTagOption[]>();
  for (const tag of tags) groups.set(tag.theme, [...(groups.get(tag.theme) ?? []), tag]);
  return [...groups].map(([theme, list]) => ({ theme, tags: list }));
}

/**
 * Painel da rolagem básica (botão "Rolar" da barra de ações): 2d12 ou 3d6 + um modificador
 * escolhido na hora, sem automação. No 2d12, pode somar as tags e defeitos dos temas, as etiquetas
 * dos itens equipados e as etiquetas de status da ficha de quem age (`session.actorSheetId`): cada etiqueta (de status ou
 * de item) vira bônus ou penalidade (clique alterna desligada → + → −). Os itens aparecem no chat, mas só
 * somam ao total com "Somar itens ao total" ligado (padrão: não). Aspectos mágicos somam o nível como
 * os demais e liberam o Custo: quanto de Espírito gastar, de 1 até o modificador total (o efeito é
 * narrativo). O 3d6 usa só o modificador fixo. Nada é salvo: ao abrir de novo, começa do zero.
 *
 * Os Rótulos de Cena (condições da cena aberta, os mesmos para todos) funcionam como as etiquetas
 * de status: cada clique soma o nível, subtrai ou tira da rolagem.
 *
 * Arranjo horizontal: no topo, o dado e o modificador; no meio, uma coluna por assunto (Temas,
 * Itens, Etiquetas, Rótulos de Cena, Estudos e Treinos; a vazia não aparece, e cada uma rola por dentro); na base,
 * o Custo de Espírito (sempre visível, liberado só com Aspecto mágico), o lembrete de Habilidades,
 * a fórmula e o botão Rolar. A largura acompanha o número de colunas, e em telas estreitas elas se empilham.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-quick-roll',
  imports: [MatIconModule, MatTooltipModule, AutoFocus, SkillReminder],
  templateUrl: './quick-roll.html',
  host: { class: 'block max-w-[calc(100vw-2rem)]', '(keydown.escape)': 'done.emit()' },
})
export class QuickRoll {
  private readonly session = inject(TableSessionService);
  private readonly snackBar = inject(MatSnackBar);

  /** Rolou ou foi fechado (quem abriu esconde o painel). */
  readonly done = output();

  /** A guilda rola 4d12 no lugar do 2d12 (faixas de resultado em dobro). */
  private readonly isGuild = computed(() => this.data()?.kind === 'guild');
  readonly diceKinds = computed(() => (this.isGuild() ? GUILD_DICE_KINDS : DICE_KINDS));
  /** Dado escolhido: começa no primeiro de quem rola e volta a ele se quem rola mudar. */
  readonly dice = linkedSignal<DiceKind>(() => this.diceKinds()[0]);
  /** Modificador fixo digitado. */
  readonly fixed = signal(0);
  /** O dado escolhido aceita etiquetas? (3d6: só o modificador fixo) */
  readonly usesTags = computed(() => rollUsesTags(this.dice()));

  /** Ficha que rola, no lugar de quem age na barra (ex.: "Rolar pela guilda", na janela da guilda). */
  readonly forSheet = input<string | null>(null);

  // --- Ficha de quem rola --------------------------------------------------

  private readonly sheetId = computed(() => this.forSheet() ?? this.session.actorSheetId());
  private readonly data = computed(() => {
    const id = this.sheetId();
    return id ? this.session.sheetData(id) : null;
  });
  /** Nome de quem rola (ficha de quem age ou o mestre/conta). */
  readonly author = computed(() => this.data()?.name ?? (this.session.role() === 'gm' ? 'Mestre' : 'Sem personagem'));

  /** Tags e defeitos dos temas, por tema (só temas com alguma tag). */
  readonly themeGroups = computed(() => groupByTheme(this.session.themeTagsOf(this.sheetId() ?? undefined)));
  /** Etiquetas dos itens equipados, por item (bônus ou penalidade do nível; sem nível, 1). */
  readonly itemGroups = computed(() => groupByTheme(this.session.itemTagsOf(this.sheetId() ?? undefined)));
  /** Etiquetas de status da ficha (as mesmas do token). */
  readonly statusTags = computed<Tag[]>(() => this.data()?.tags ?? []);
  /** Rótulos de Cena da cena aberta (os mesmos para todos os personagens; a guilda não está na cena). */
  readonly sceneTags = computed(() => (this.isGuild() ? [] : this.session.sceneTags()));
  /** Aspectos e Defeitos treinados por um estudo (usar já treina): ganham um ícone na coluna Temas. */
  readonly trainedTags = computed(() => this.session.trainedTagIdsOf(this.sheetId()));
  /** Estudos e Treinos do personagem (ligados sem modificador; acumulam SA ao rolar). */
  readonly studies = computed(() => this.session.studyTagsOf(this.sheetId() ?? undefined));
  private readonly studyPicks = signal(new Set<string>());

  isStudying(study: SheetTagOption): boolean {
    return this.studyPicks().has(study.id);
  }

  toggleStudy(study: SheetTagOption): void {
    this.studyPicks.update((set) => {
      const next = new Set(set);
      if (!next.delete(study.id)) next.add(study.id);
      return next;
    });
  }

  /** SA/SN atuais de um estudo (para mostrar o avanço no botão). */
  studyProgress(study: SheetTagOption): string {
    const s = this.data()?.sheet.studies.find((x) => x.id === study.id);
    return s ? `${s.sa}/${s.sn || '?'}` : '';
  }

  // --- Colunas (arranjo da janela) ------------------------------------------

  /** Quantas colunas aparecem: uma por assunto com conteúdo (0 no 3d6, que não usa etiquetas). */
  readonly columnCount = computed(() =>
    this.usesTags()
      ? [this.themeGroups(), this.itemGroups(), this.statusTags(), this.sceneTags(), this.studies()].filter((list) => list.length).length
      : 0,
  );
  /** Largura da janela pelo número de colunas (classes completas: o Tailwind lê o texto). */
  readonly widthClass = computed(() => ['w-80', 'w-80', 'w-[34rem]', 'w-[50rem]', 'w-[64rem]', 'w-[78rem]'][this.columnCount()]);
  /**
   * Colunas da grade: empilhadas no celular, duas a partir de `sm` e todas lado a lado a partir de `lg`
   * (com cinco, três no `lg` e as cinco só a partir de `xl`).
   */
  readonly gridClass = computed(
    () =>
      ['', '', 'sm:grid-cols-2', 'sm:grid-cols-2 lg:grid-cols-3', 'sm:grid-cols-2 lg:grid-cols-4', 'sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5'][
        this.columnCount()
      ],
  );

  // --- Escolhas (só desta rolagem) -----------------------------------------

  private readonly themePicks = signal(new Set<string>());
  private readonly statusPicks = signal(new Map<string, 1 | -1>());
  /** Rótulos de Cena escolhidos, com o sinal (mapa próprio: os ids não se misturam com os da ficha). */
  private readonly scenePicks = signal(new Map<string, 1 | -1>());

  /** Habilidades dos Aspectos ligados nesta rolagem (lembrete; o 3d6 não usa Aspectos). */
  readonly skillNames = computed(() => (this.usesTags() ? this.session.aspectSkillNames(this.sheetId(), this.themePicks()) : []));

  /** Dica do botão de um Aspecto/Defeito (com o aviso de treino, se um estudo o treina). */
  themeTip(tag: SheetTagOption): string {
    const base = tag.flaw ? 'Defeito' : tag.magic ? 'Aspecto mágico: libera o Custo de Espírito, na base da janela' : 'Tag';
    return this.trainedTags().has(tag.id) ? `${base} · treinado por um estudo: usar já treina` : base;
  }

  isPicked(tag: SheetTagOption): boolean {
    return this.themePicks().has(tag.id);
  }

  toggleTheme(tag: SheetTagOption): void {
    this.themePicks.update((set) => {
      const next = new Set(set);
      if (!next.delete(tag.id)) next.add(tag.id);
      return next;
    });
  }

  /**
   * Sinal de uma etiqueta de status ou de item equipado: 1 (bônus), −1 (penalidade) ou
   * 0 (fora da rolagem). Os ids não se misturam: os de item têm o prefixo `item:`.
   */
  statusSign(tag: { id: string }): number {
    return this.statusPicks().get(tag.id) ?? 0;
  }

  /** Clique na etiqueta (de status ou de item): desligada → bônus → penalidade → desligada. */
  cycleStatus(tag: { id: string }): void {
    this.statusPicks.update((map) => cycleSign(map, tag.id));
  }

  /** Sinal de um Rótulo de Cena: 1 (soma), −1 (subtrai) ou 0 (fora da rolagem). */
  sceneSign(tag: SceneTag): number {
    return this.scenePicks().get(tag.id) ?? 0;
  }

  /** Clique no Rótulo de Cena: fora → soma → subtrai → fora (como as Etiquetas). */
  cycleScene(tag: SceneTag): void {
    this.scenePicks.update((map) => cycleSign(map, tag.id));
  }

  /** Rótulos de Cena escolhidos, com o sinal do clique (o valor é o nível). */
  private scenePicked(): StatusPick[] {
    return this.sceneTags().flatMap((t) => {
      const sign = this.scenePicks().get(t.id);
      return sign ? [{ level: t.level, sign }] : [];
    });
  }

  /** Valor da etiqueta de status na rolagem (sem nível = 1). */
  statusValue(tag: Tag): number {
    return tag.level || 1;
  }

  /** Valor das etiquetas dos itens escolhidas (bônus ou penalidade, conforme o clique); aparece no chat. */
  readonly itemModifier = computed(() =>
    this.usesTags() ? quickModifier(0, [], this.signedPicks(this.itemGroups().flatMap((g) => g.tags))) : 0,
  );
  /** Somar os itens ao total? Padrão: não (só aparecem na rolagem). */
  readonly addItems = signal(false);

  /**
   * Modificador somado aos dados: fixo + temas + etiquetas de status + Rótulos de Cena (+ itens, se
   * ligado). 3d6: só o fixo.
   */
  readonly modifier = computed(() => {
    if (!this.usesTags()) return this.fixed();
    const levels = this.themeGroups()
      .flatMap((g) => g.tags)
      .filter((t) => this.themePicks().has(t.id))
      .map((t) => t.level);
    return quickModifier(this.fixed(), levels, this.conditionPicks()) + (this.addItems() ? this.itemModifier() : 0);
  });

  /** As condições escolhidas, com o sinal: etiquetas de status da ficha e Rótulos de Cena. */
  private conditionPicks(): StatusPick[] {
    return [...this.signedPicks(this.statusTags()), ...this.scenePicked()];
  }

  // --- Custo de Espírito (só com Aspecto mágico) ----------------------------

  /** A rolagem usa algum Aspecto mágico? Só então o Custo é liberado (2d12). */
  readonly hasMagic = computed(
    () => this.usesTags() && this.themeGroups().some((g) => g.tags.some((t) => t.magic && this.themePicks().has(t.id))),
  );
  /** Custo digitado (o que vale é limitado entre 1 e o modificador total). */
  private readonly spiritChoice = signal(1);
  /** Maior Custo: o modificador total da rolagem (no mínimo 1). */
  readonly spiritMax = computed(() => maxSpirit(this.modifier()));
  /** Espírito que a rolagem gasta: o Custo escolhido, com Aspecto mágico; senão 0. */
  readonly manaCost = computed(() => (this.hasMagic() ? clampSpirit(this.spiritChoice(), this.modifier()) : 0));
  /** Espírito atual de quem rola (null = sem ficha). */
  readonly mana = computed(() => this.session.manaOf(this.sheetId()));
  /** Falta Espírito para o Custo escolhido (a rolagem é recusada). */
  readonly manaShort = computed(() => !!this.session.manaShortfall(this.sheetId(), this.manaCost()));

  stepSpirit(delta: number): void {
    this.spiritChoice.set(clampSpirit(this.manaCost() + delta, this.modifier()));
  }

  /** Custo digitado (inteiro; texto inválido é ignorado). */
  setSpirit(raw: string): void {
    const n = Number(raw);
    if (raw.trim() !== '' && Number.isFinite(n)) this.spiritChoice.set(Math.round(n));
  }

  /** Ao sair do campo, mostra o Custo que vale (ex.: digitou 20 com modificador +7 → 7). */
  syncSpirit(input: HTMLInputElement): void {
    input.value = String(this.manaCost());
  }

  /** Etiquetas escolhidas (de status ou de item), com o sinal do clique. */
  private signedPicks(tags: { id: string; level?: number }[]): StatusPick[] {
    return tags.flatMap((t) => {
      const sign = this.statusPicks().get(t.id);
      return sign ? [{ level: t.level, sign }] : [];
    });
  }
  readonly formula = computed(() => this.dice() + formatModifier(this.modifier()));

  /**
   * O que foi escolhido, para o servidor somar com a ficha atual (mesa online): o fixo, as etiquetas
   * de status e os Rótulos de Cena vão como número; temas e itens vão pelos ids; o Custo, se há Aspecto mágico
   * (o servidor o limita ao modificador total que ele recalcula).
   */
  private serverConfig(): RollConfig {
    if (!this.usesTags()) return { dice: this.dice(), modifier: this.fixed() };
    const themes = this.themeGroups().flatMap((g) => g.tags).filter((t) => this.themePicks().has(t.id)).map((t) => t.id);
    const items = this.itemGroups().flatMap((g) => g.tags).flatMap((t) => {
      const sign = this.statusPicks().get(t.id);
      return sign ? [sign < 0 ? NEGATED_TAG_PREFIX + t.id : t.id] : [];
    });
    return {
      dice: this.dice(),
      modifier: quickModifier(this.fixed(), [], this.conditionPicks()),
      attributes: [...themes, ...items],
      addItems: this.addItems(),
      ...(this.hasMagic() && { spirit: this.manaCost() }),
    };
  }

  // --- Modificador fixo ----------------------------------------------------

  step(delta: number): void {
    this.fixed.update((v) => v + delta);
  }

  /** Valor digitado (inteiro; texto inválido é ignorado). */
  setFixed(raw: string): void {
    const n = Number(raw);
    if (raw.trim() !== '' && Number.isFinite(n)) this.fixed.set(Math.round(n));
  }

  formatLevel(level: number): string {
    return formatModifier(level) || '0';
  }

  // --- Rolar ---------------------------------------------------------------

  roll(): void {
    // Sem Espírito para o Custo escolhido: não rola (o painel continua aberto para ajustar)
    const shortfall = this.session.manaShortfall(this.sheetId(), this.manaCost());
    if (shortfall) {
      this.snackBar.open(shortfall, undefined, { duration: 4000 });
      return;
    }
    const studies = this.usesTags() ? this.studies().filter((s) => this.studyPicks().has(s.id)).map((s) => s.id) : [];
    const itemsAdded = this.usesTags() && this.addItems();
    const result = this.session.quickRoll(
      this.dice(),
      this.modifier(),
      this.sheetId(),
      this.itemModifier(),
      studies,
      itemsAdded,
      this.manaCost(),
      this.serverConfig(),
    );
    // Mesa online: o servidor sorteia e o resultado aparece no chat e no aviso da página
    if (!result) {
      this.done.emit();
      return;
    }
    const { author, roll, levelUps } = result;
    const mana = roll.mana ? ` · −${roll.mana} Espírito` : '';
    const text = `${author} · ${roll.dice}${formatModifier(roll.modifier)} = ${roll.total} — ${ROLL_OUTCOMES[roll.outcome].label}${mana}`;
    this.snackBar.open(text, undefined, { duration: 3500 });
    // Estudo que alcançou o SN: notificação em destaque (também vai para o chat)
    if (levelUps.length) this.snackBar.open(levelUps.join('\n'), 'OK', { duration: 8000 });
    this.done.emit();
  }
}
