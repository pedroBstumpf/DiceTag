# Quickbars: várias barras montadas à mão, com qualquer objeto da mesa

Data: 2026-12-03 · Área: mesa de jogo (barra de baixo) · Status: proposta

## 1. Intenção

Hoje a barra de baixo (`ActionBar`) só mostra, sozinha, as automações de quem está agindo (`session.hotbar`), e
muda quando o mestre troca o "Agindo". O dono do projeto quer **acesso rápido a qualquer coisa da mesa**: cada pessoa
monta as próprias barras arrastando objetos para elas e alterna entre várias barras por setas ao lado do botão Rolar.

## 2. Objetivos

- **Várias barras por pessoa** (por conta, nesta mesa), **todas montadas à mão**. Nada entra sozinho (salvo a
  primeira barra inicial, ver §5.4).
- **Trocar de barra** com setas ▲▼ ao lado do botão Rolar; um número indica a barra visível.
- **Arrastar e soltar** qualquer objeto da mesa num espaço:
  | Objeto | Clique no espaço |
  |---|---|
  | Automação | usa a ação (`onActionUsed`) |
  | Ficha de personagem, NPC, guilda | abre a ficha (`open(id)`) |
  | Item ou documento da Lore (qualquer objeto do explorador) | abre no editor (`open(id)`) |
  | Item da mesa ("Itens da mesa") | abre a `TableItemWindow` (`open(id)`) |
  | Efeito especial (forma + cor) | deixa o efeito "na mão" (como o efeito de uma ação) |
  | Som | toca / para (só o mestre: o jogador não tem a aba Sons) |
- **Jogador só põe na barra o que já pode ver/abrir:** Lore só de pasta revelada, fichas que pode abrir, só as
  próprias automações, sem sons.
- As barras **acompanham a conta** (outro computador, outro navegador) e vão no backup da mesa.

## 3. Não objetivos

- Barras compartilhadas entre pessoas ou "barras do mestre para os jogadores".
- Barras por ficha (trocar o "Agindo" **não** troca mais a barra).
- Desfazer (Ctrl+Z) das mudanças na barra.
- Tokens específicos de NPC (`npc:<placement>`) na barra: entra a ficha da entrada.
- Arrastar objetos de dentro de janelas abertas (ex.: itens do inventário de uma ficha).

## 4. Anti-objetivos (falha mesmo se funcionar)

- Um jogador **receber** (no estado que chega ao navegador) as barras de outra pessoa, ou referências a objetos
  que não pode ver.
- A barra crescer e **tapar o mapa** (continua uma faixa só, do mesmo tamanho de hoje).
- Perder o que os jogadores têm hoje ao abrir a mesa pela primeira vez depois da mudança (por isso a barra inicial).

## 5. Desenho

### 5.1 Abordagens consideradas

1. **No servidor, no `TableState`, por conta** *(escolhida)*: segue a conta, entra no backup, o servidor confere e
   filtra. Custa um comando novo com esquema, regra e projeção.
2. **No navegador (`localStorage`)**: simples, sem servidor; perde-se ao trocar de máquina/limpar o navegador e não vai
   no backup. Descartada: o modo local está saindo (SPEC §6) e o resto da mesa já vive no servidor.
3. **Barras por ficha** (o "Agindo" troca as barras): descartada pelo dono do projeto.

### 5.2 Modelo (`core/models/table-session.model.ts`)

```ts
/** O que um espaço da Quickbar guarda: uma referência (o objeto continua no lugar dele). */
export type QuickbarRef =
  | { kind: 'entry'; id: string }        // automação, personagem, NPC, guilda, som (TableEntry)
  | { kind: 'lore'; id: string }         // item do mundo (explorador da Lore), qualquer tipo
  | { kind: 'tableItem'; id: string }    // TableState.items
  | { kind: 'fx'; fx: FxStyle };         // forma + cor

/** Uma barra: QUICKBAR_SLOTS espaços (null = vazio). */
export type Quickbar = (QuickbarRef | null)[];

export const QUICKBAR_COUNT = 5;   // barras por pessoa
export const QUICKBAR_SLOTS = 10;  // espaços por barra (teclas 1–9 e 0)

export interface TableState {
  // ...
  /** Quickbars de cada conta (userId → barras). Padrão: {}. O jogador recebe só as dele. */
  quickbars?: Record<string, Quickbar[]>;
}
```

- Dado novo **opcional**; `normalizeState` lê ausente como `{}` e corrige formas inválidas (barras a mais ou a menos,
  espaços a mais) sem descartar o resto.
- Constante de tipo de arraste nova, em `core/models` (o explorador do Worldbuild precisa dela sem importar a mesa):
  `QUICKBAR_DRAG_TYPE = 'application/x-dicetag-quickbar'`, com o JSON de um `QuickbarRef`.

### 5.3 Comando (`state/quickbar.ts` + spec)

- `setQuickbar { userId, bar, slots: Quickbar }`: grava a barra `bar` inteira (valor final) da conta `userId`.
  Pôr, tirar e reorganizar (arrastar de um espaço para outro) são **um comando só**: a barra nova completa. Não há
  conflito entre pessoas (cada uma só mexe nas suas). Igual ao atual = mesmo objeto.
- Ao criar a primeira barra de uma conta, as outras nascem vazias (`QUICKBAR_COUNT` barras de `QUICKBAR_SLOTS` nulls).
- Registrado em `TABLE_COMMANDS`; no servidor: esquema em `command-schemas.ts` (`strictObject`, `bar` 0–4,
  `slots` com no máximo 10, ids limitados como os outros, `fx` com o esquema de `FxStyle` que já existe) e regra
  em `command-rules.ts`.

### 5.4 Regras (puras, `state/quickbar.ts` ou `state/permissions.ts`, usadas pelos dois lados)

- `canPinToQuickbar(ref, state, viewer, canSeeLore)`:
  - mestre: tudo;
  - jogador: `entry` só se a entrada existe e ele pode abrir (fichas: `canOpenSheet`/as regras de visibilidade da
    projeção; automação: só as que a projeção já envia a ele, ou seja, as dos personagens dele e dos NPCs que
    controla); **som nunca**; `lore` só com
    `canSeeLoreItem`; `tableItem` sempre (todos veem); `fx` sempre.
- **Servidor, regra `setQuickbar`:** carimba `userId` = `ctx.viewer.userId` (ninguém grava nas barras de outro);
  recusa se algum espaço **novo** (que não estava na barra salva) não passar em `canPinToQuickbar` (espaços que já
  estavam continuam, para o jogador conseguir reorganizar mesmo depois de perder um acesso).
- **Projeção (`projectState`):** o jogador recebe `quickbars` só com a chave dele e, nas barras, os espaços que
  ele não pode mais ver viram `null` (o objeto foi escondido ou apagado). O mestre recebe tudo (é o único que recebe o
  comando cru); a tela dele mostra só as próprias barras.
- **Na tela**, um espaço cuja referência não existe mais (objeto apagado) aparece vazio. Não há limpeza automática no
  estado: a próxima gravação daquela barra já a deixa limpa.

### 5.5 Barra inicial (para ninguém perder o que tem hoje)

- Enquanto a conta **não tem** `quickbars` salvas, a barra 1 é **calculada** (não gravada): jogador = automações do
  primeiro personagem dele (`myCharacters()[0]`); mestre = as automações gerais (`automationsOf(null)`); até 10.
  As barras 2–5 começam vazias.
- A primeira mudança em qualquer barra grava antes a barra 1 como estava sendo mostrada (se a mudança for em outra
  barra, a sessão manda dois `setQuickbar`: primeiro o da barra 1, depois o da mudança). Daí em diante nada entra
  sozinho.

### 5.6 Sessão (`TableSessionService`)

- `myQuickbars = computed(...)`: as 5 barras da conta atual (`accountId`; na mesa local sem conta, a chave `local`),
  já com a barra inicial do §5.5.
- `activeQuickbar = signal(0)`: barra visível, **só na sessão** (não salva; abre na 1).
- `quickbarSlots = computed(...)`: os 10 espaços da barra visível, cada um resolvido para o que mostrar:
  `{ ref, icon, label, color?, image?, missing }`. Ícones: automação = `entry.icon ?? 'bolt'`; ficha = imagem do token
  ou ícone de `TABLE_ENTRY_META`; Lore = ícone do tipo do item do mundo; item da mesa = `inventory_2`; efeito = ícone
  de `FX_KINDS` pintado na cor; som = `music_note` (aceso enquanto toca).
- `setQuickbarSlot(bar, index, ref | null)` e `moveQuickbarSlot(bar, from, to)` (troca os dois) montam a barra nova e
  chamam `dispatch('setQuickbar', …)`.
- `hotbar` e o uso dele em `game-table.ts` (teclas 1–0) passam a usar a barra visível. As teclas 1–0 fazem o mesmo
  que o clique no espaço.
- **Efeito pela barra:** reaproveita o `armEffect` (vira genérico: recebe `FxStyle` + rótulo), então o efeito fica
  "na mão" para um lançamento e volta à ferramenta anterior, como o efeito de uma ação. Rótulo: "Bola de fogo · Fogo".
- **Som pela barra:** `SoundMixerService.toggle(entry)` (já manda o valor final online).

### 5.7 Interface

```
┌ Papel │ Agindo ▾ │ [1][2][3][4][5][6][7][8][9][0] │ ▲ │ 🎲 Rolar │ ▾ ┐
                                                     2/5
                                                     ▼
```

- **Setas ▲▼** numa coluna estreita entre os espaços e o Rolar, com o número da barra ("2/5") no meio. Botões de
  ícone com dica ("Barra anterior"/"Próxima barra"); dão a volta (da 5 para a 1). Rolar a roda do mouse sobre os
  espaços **não** troca (evita trocar sem querer).
- O **"Agindo"** fica: ele ainda decide de quem são as tags na rolagem e com que token um NPC age.
- **Espaço com objeto:** ícone/imagem + nome embaixo + número da tecla (como hoje). Dica: nome e o que o clique faz.
  `draggable`: arrastar para outro espaço troca os dois; arrastar para fora da barra e soltar não faz nada (tirar é
  pelo menu).
- **Clique direito** no espaço: menu com "Configurar" (só automação que a pessoa pode editar), "Abrir" (fichas,
  Lore, itens) e "Tirar da barra".
- **Espaço vazio:** realça ao passar um objeto arrastável por cima (borda dourada tracejada). Clique: o mestre cria
  uma automação de quem age e ela **já entra naquele espaço**; o jogador vê a dica "Arraste algo da mesa para cá".
- **Soltar algo que o jogador não pode pôr:** o espaço não aceita (sem realce) e, se soltar mesmo assim, aviso curto.
- Soltar num espaço ocupado **substitui** o que estava lá.
- **Visão do streamer:** não tem barra (como hoje).

### 5.8 De onde se arrasta (todas põem `QUICKBAR_DRAG_TYPE`, além do que já põem hoje)

- **Aba Fichas** (`SidePanel`): personagens, NPCs e guildas (hoje só personagem e NPC são arrastáveis, para o mapa;
  guilda passa a ser arrastável só para a barra).
- **Aba Ações** (`SidePanel`, mestre) e **aba Automações da ficha** (`CharacterSheet`, mestre e jogador).
- **Aba Sons** (`SoundList`, mestre).
- **Explorador da Lore** (`Explorer`, em `features/worldbuild`): qualquer item (não pastas). Em `readonly` (jogador),
  a linha passa a ser arrastável **só** para a barra (não move nada no explorador). Fora da mesa o tipo extra é
  inofensivo (ninguém o aceita).
- **"Itens da mesa"** (`SidePanel`): todos (hoje só o mestre arrasta, para o mapa; o jogador passa a arrastar só para a
  barra).
- **Efeitos** (`FxPicker`, no `FxMenu`): cada forma é arrastável e leva a forma com a **cor escolhida no momento**.
- O mapa continua aceitando só os tipos dele (`TOKEN_DRAG_TYPE`, `ITEM_DRAG_TYPE`): soltar um objeto da barra no mapa
  não faz nada.

## 6. Restrições

- CLAUDE.md §5: comando puro com valor final; esquema + regra no servidor; permissões em `state/`; projeção no
  servidor; dado novo opcional com padrão no `normalizeState`; `OnPush` com signals; arquivos de `state/` sem Angular.
- BACKEND_SECURITY.md: payload com `strictObject` e limites; `userId` carimbado pelo servidor.
- Camadas: o `Explorer` (worldbuild) só importa a constante de `core/models`.
- Orçamento do componente e do pacote inicial: a barra é lazy junto com a mesa; nada novo no inicial.

## 7. Documentação a atualizar

`docs/regras/fichas.md` (parágrafo da barra de baixo), `docs/regras/mesa-de-jogo.md` (atalhos 1–0, arrastes),
`docs/regras/mesa-online.md` (projeção das barras), `ARCHITECTURE.md` (linha "Ações e quem age"), `SPEC.md` §6.2 se a
feature estiver na fila, `docs/GUIA-DA-MESA.md` (como usar).

## 8. Decisões tomadas por mim (para conferir)

- 5 barras de 10 espaços; barra visível não é salva (abre sempre na 1).
- Barra inicial calculada (§5.5) até a primeira mudança.
- Reorganizar troca os dois espaços; soltar em ocupado substitui; tirar só pelo menu do clique direito.
- O jogador continua com o espaço que perdeu acesso só no estado do servidor; na tela dele, aparece vazio.
- Efeito da barra = um lançamento ("na mão"), não troca a forma/cor escolhida na ferramenta E.
- Guilda e "Itens da mesa" ficam arrastáveis para todos, mas só a barra aceita o que antes não ia ao mapa.

## 9. Fica para quem implementar

- Nome exato dos componentes/métodos novos e se a lógica de resolução dos espaços fica na sessão ou num `utils/`
  puro (preferir puro, com spec).
- O ícone de cada tipo de item do mundo (reaproveitar o que o `Explorer` já usa).
- Testes: spec do comando e das regras (`state/quickbar.spec.ts`), da projeção e da regra no servidor.
