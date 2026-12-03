import {
  CharacterSheet,
  CharacterStudy,
  CharacterTheme,
  SHEET_MAX_LEVEL,
  SHEET_MAX_THEME_TAGS,
  STUDY_SN_PER_LEVEL,
  ThemeTag,
} from '../../../core/models/table-session.model';

/**
 * Estudos e Treinos ligados a Aspectos e Defeitos — funções puras, sem Angular (o servidor usa as
 * mesmas em `server/src/realtime/rolls.ts`).
 *
 * - Estudo ligado (`tagId`): usar a tag numa rolagem já treina; SN = |nível| × 6. Ao completar, o
 *   Aspecto sobe um nível (até 6) ou o Defeito perde um de ônus (−1 completo: o Defeito some e o
 *   card do estudo fica vazio). O SA que passar do SN fica para o próximo nível.
 * - Estudo livre (Aspecto novo): SN do mestre; ao completar, o Aspecto nasce no nível 1 no tema da
 *   mesma posição do estudo, e o estudo passa a ficar ligado a ele.
 */

// --- Vínculo e SN --------------------------------------------------------------

/** Tag que o estudo treina, com onde ela está. */
export interface StudyLink {
  tag: ThemeTag;
  /** É um Defeito (nível negativo). */
  flaw: boolean;
  themeIndex: number;
}

/** Aspecto ou Defeito ligado ao estudo (null = estudo livre ou tag que não existe mais). */
export function linkedTagOf(study: CharacterStudy, themes: readonly CharacterTheme[]): StudyLink | null {
  if (!study.tagId) return null;
  for (let themeIndex = 0; themeIndex < themes.length; themeIndex++) {
    const theme = themes[themeIndex];
    const tag = theme.tags.find((t) => t.id === study.tagId);
    if (tag) return { tag, flaw: false, themeIndex };
    const flaw = theme.flaws.find((t) => t.id === study.tagId);
    if (flaw) return { tag: flaw, flaw: true, themeIndex };
  }
  return null;
}

/** Nome do estudo: ligado, o nome atual da tag (renomear o Aspecto renomeia o estudo); livre, o próprio. */
export function studyName(study: CharacterStudy, themes: readonly CharacterTheme[]): string {
  return linkedTagOf(study, themes)?.tag.text ?? study.text;
}

/** SN do estudo: ligado, |nível| × 6; livre, o definido pelo mestre (0 = sem SN). */
export function studyGoal(study: CharacterStudy, themes: readonly CharacterTheme[]): number {
  const link = linkedTagOf(study, themes);
  return link ? Math.abs(link.tag.level) * STUDY_SN_PER_LEVEL : study.sn;
}

/** O estudo treina um Aspecto já no nível máximo (não treina mais). */
export function studyMaxed(study: CharacterStudy, themes: readonly CharacterTheme[]): boolean {
  const link = linkedTagOf(study, themes);
  return !!link && !link.flaw && link.tag.level >= SHEET_MAX_LEVEL;
}

/** Ids das tags treinadas por algum estudo (vínculo válido): usar uma delas já treina. */
export function trainedTagIds(sheet: CharacterSheet): Set<string> {
  return new Set(sheet.studies.flatMap((s) => linkedTagOf(s, sheet.themes)?.tag.id ?? []));
}

// --- Treino ----------------------------------------------------------------------

/** O que mudou na ficha ao treinar (vira aviso no chat). */
export type StudyEvent =
  | { kind: 'aspect-up'; name: string; level: number }
  | { kind: 'flaw-down'; name: string; level: number }
  | { kind: 'flaw-gone'; name: string }
  | { kind: 'aspect-new'; name: string }
  | { kind: 'theme-full'; name: string };

/** Troca (ou tira, com `null`) uma tag de um tema; devolve os temas novos. */
function withTag(themes: CharacterTheme[], link: StudyLink, next: ThemeTag | null): CharacterTheme[] {
  const list = link.flaw ? 'flaws' : 'tags';
  return themes.map((theme, i) =>
    i !== link.themeIndex
      ? theme
      : { ...theme, [list]: next ? theme[list].map((t) => (t.id === link.tag.id ? next : t)) : theme[list].filter((t) => t.id !== link.tag.id) },
  );
}

/**
 * Aplica `gain` SA (de `studyGain`) aos estudos treinados nesta rolagem: os de `trained` pelo id do
 * estudo ou pelo id da tag ligada (uma vez por estudo; estudo sem texto não treina). Completa e
 * muda os níveis em laço enquanto o SA alcançar o SN. `newTagId` dá o id do Aspecto novo (quem chama
 * gera: a função não sorteia). Sem mudança: a mesma ficha e nenhum evento.
 */
export function trainSheetStudies(
  sheet: CharacterSheet,
  trained: ReadonlySet<string>,
  gain: number,
  newTagId: (studyId: string) => string,
): { sheet: CharacterSheet; events: StudyEvent[] } {
  if (!gain) return { sheet, events: [] };
  let themes = sheet.themes;
  const events: StudyEvent[] = [];

  const studies = sheet.studies.map((study, index) => {
    if (!study.text.trim()) return study;
    const link = linkedTagOf(study, themes);
    if (!trained.has(study.id) && !(link && trained.has(link.tag.id))) return study;
    if (studyMaxed(study, themes)) return study;
    const sa = Math.max(0, study.sa + gain);
    if (sa === study.sa) return study;

    let current: CharacterStudy = { ...study, sa };
    // Só um ganho completa: a falha crítica (−1) nunca sobe nível nem cria Aspecto
    while (gain > 0) {
      const goal = studyGoal(current, themes);
      if (goal <= 0 || current.sa < goal) break;
      const now = linkedTagOf(current, themes);

      if (!now) {
        // Estudo livre completo: o Aspecto nasce no tema da mesma posição
        const name = current.text.trim();
        const theme = themes.at(index);
        if (!theme || theme.tags.length >= SHEET_MAX_THEME_TAGS) {
          events.push({ kind: 'theme-full', name });
          break;
        }
        const tag: ThemeTag = { id: newTagId(study.id), text: name, level: 1 };
        themes = themes.map((t, i) => (i === index ? { ...t, tags: [...t.tags, tag] } : t));
        current = { ...current, sa: current.sa - goal, tagId: tag.id };
        events.push({ kind: 'aspect-new', name });
        continue;
      }

      const name = now.tag.text.trim();
      const level = now.tag.level + 1;
      if (now.flaw && level >= 0) {
        // Defeito −1 completo: some da ficha, e o card do estudo fica vazio
        themes = withTag(themes, now, null);
        current = { id: study.id, text: '', sa: 0, sn: 0 };
        events.push({ kind: 'flaw-gone', name });
        break;
      }
      if (!now.flaw && now.tag.level >= SHEET_MAX_LEVEL) break;
      themes = withTag(themes, now, { ...now.tag, level });
      current = { ...current, sa: current.sa - goal };
      events.push(now.flaw ? { kind: 'flaw-down', name, level } : { kind: 'aspect-up', name, level });
    }
    return current;
  });

  if (studies.every((s, i) => s === sheet.studies[i])) return { sheet, events: [] };
  return { sheet: { ...sheet, themes, studies }, events };
}

// --- Avisos ------------------------------------------------------------------------

/** Aviso do chat de cada mudança, um por linha. */
export function studyEventsText(events: readonly StudyEvent[]): string {
  return events
    .map((e) => {
      switch (e.kind) {
        case 'aspect-up':
          return `⭐ ${e.name} subiu para o nível ${e.level}!`;
        case 'flaw-down':
          return `⭐ Defeito ${e.name} diminuiu para −${Math.abs(e.level)}!`;
        case 'flaw-gone':
          return `⭐ Defeito ${e.name} superado!`;
        case 'aspect-new':
          return `⭐ Novo Aspecto: ${e.name} (nível 1)!`;
        case 'theme-full':
          return `⚠ ${e.name} completou, mas o tema já tem ${SHEET_MAX_THEME_TAGS} Aspectos.`;
      }
    })
    .join('\n');
}
