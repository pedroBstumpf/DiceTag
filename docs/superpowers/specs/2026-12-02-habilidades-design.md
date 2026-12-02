# Habilidades da mesa e Aspectos — desenho

Partes 2 e 3 do pedido "Aspectos e Habilidades" (a parte 1, nível dos Aspectos em losango, está em
`2026-12-02-nivel-dos-aspectos-design.md`). Junto vai a troca de nome da aba "Habilidades" das fichas para "Automações".

## Intenção
O mestre mantém uma **lista de Habilidades da mesa** (cards). Cada Aspecto de um Personagem ou NPC ganha dois espaços
para Habilidades, liberados ao Jogador nos níveis 3 e 6 do Aspecto. Por enquanto as Habilidades **não entram na conta**
de nenhuma rolagem: ao rolar com um Aspecto que tem Habilidades, aparece só um lembrete com os nomes delas.
O nome "Habilidade" passa a ser só disso; as ações automatizadas viram **Automações** na tela.

## Decidido com o dono do projeto
- **Card da Habilidade:** Nome (uma palavra, sem espaços); **Nível 1** com Efeito e Contra Efeito; **Nível 2** com
  Efeito e Contra Efeito (o sistema já sabe como ela fica no Nível 2). Contra Efeito = o que acontece em Falha ou Falha
  Crítica usando a Habilidade.
- **Modificadores** ficam dentro dos textos, sempre sobre o Aspecto ao qual a Habilidade está atribuída; podem somar,
  subtrair, multiplicar ou dividir. Escrita: `@+2`, `@-1`, `@x2`, `@/2` (também `@×2`, `@*2`, `@÷2`, `@−1`).
  Destacados em dourado na tela; ainda não aplicados.
- Uma lista **por mesa**; só o **Mestre** edita. Ícone na barra esquerda, **acima do botão de Desafios**.
- Dois botões "+" **abaixo de cada Aspecto** (Personagem e NPC; guilda não): o 1º liberado ao Jogador com o Aspecto no
  nível ≥ 3, o 2º no nível ≥ 6. Clicar abre a lista para escolher.
- Os dois botões aceitam qualquer Habilidade. A mesma Habilidade nos dois botões **do mesmo Aspecto** = ela vale como
  **Nível 2** (mostra os textos do Nível 2); escolhida uma vez = Nível 1.
- **Lembrete:** ao rolar usando um Aspecto com Habilidades, um card pequeno com o ícone da lista e os nomes delas.
- **Guardar no próprio Aspecto da ficha** (forma A).
- Aba "Habilidades" das fichas → **"Automações"**, e o que for relacionado a ela.

## Decisões do Claude aprovadas pelo dono
- Depois de escolher, o **Jogador não troca nem tira** a Habilidade; só o Mestre.
- O **Mestre** preenche os botões em qualquer nível (sem a trava 3/6).
- Aspecto que **desce de nível** mantém a Habilidade.
- O **Jogador abre a lista** (só leitura). Mais de um personagem pode ter a mesma Habilidade.
- Habilidade **excluída** some das fichas (ids que não existem mais são ignorados na leitura).
- **Bestiário** (fora da mesa) não tem lista: os botões só aparecem na mesa.
- Código: a novidade se chama `skills`. As automações mudam de nome na tela e nos nomes internos, **menos o campo
  gravado `WorldItem.abilities`** (renomeá-lo perderia dados).

## Abordagens (onde guardar a escolha)
- **A. No Aspecto da ficha** (escolhida): `ThemeTag.skills`. Viaja com a ficha (cópia do token de NPC), é salva por
  campo (`patchSheet`), e o servidor confere a trava 3/6 em `playerSheetChange`.
- B. Tabela à parte na mesa (`TableState`): ficha intocada, mas comandos próprios e as cópias de NPC perdem a escolha.

## Dados
- `core/models/skill.model.ts` (novo): `Skill { id; name; level1: SkillText; level2: SkillText }`,
  `SkillText { effect: string; counter: string }`, `SKILL_SLOT_LEVELS = [3, 6]`, `SKILL_NAME_MAX = 40`,
  `SKILL_TEXT_MAX = 4000`, `MAX_SKILLS = 200`.
- `TableState.skills?: Skill[]` (ausente = []).
- `ThemeTag.skills?: (string | null)[]` — até 2 posições (índice 0 = espaço do nível 3, 1 = do nível 6), `null` = vazio.
  Só Aspectos (não Defeitos). Ausente = nenhum.

## Regras (puras, com spec)
- `utils/skills.ts`: `skillName(raw)` (tira espaços, corta em `SKILL_NAME_MAX`); `skillTextParts(text)` (texto em
  pedaços, com os modificadores marcados) e `skillModifiers(text)` → `{ op: '+'|'-'|'×'|'÷', value }[]`;
  `aspectSkills(tag, skills)` → `{ skill, level: 1|2 }[]` (mesma nos dois = uma só, Nível 2; ids sumidos ignorados);
  `slotUnlocked(level, slot)`.
- `state/skills.ts`: comandos `addSkill { skill }`, `updateSkill { skillId, patch }` (por campo, valor final; nome passa
  por `skillName`), `removeSkill { skillId }`; e `skillSlotsChangeAllowed(before, next, skillIds)` → motivo ou null
  (regra do Jogador: só preenche espaço vazio, com o nível do Aspecto, com uma Habilidade que existe; não troca nem tira).
- Servidor: esquemas dos 3 comandos e `skills` no `themeTag`; regra "só o mestre" (até `MAX_SKILLS`); a trava do
  Jogador em `playerSheetChange` (vale também para quem controla NPC do bestiário). A projeção já leva `skills` a todos.

## Tela
- **Barra esquerda:** botão `military_tech` "Habilidades" (todos), acima do de Desafios → janela `skills` (`SkillList`).
- **`SkillList`** (janela): cards em grade com busca; Mestre: "+ Habilidade", nome (sem espaços), Nível 1 e Nível 2
  (Efeito, Contra Efeito; texto gravado no `change`), excluir com confirmação nomeando a Habilidade e uma linha de ajuda
  sobre `@+2`/`@x2`. Jogador: os mesmos cards só leitura, com os modificadores destacados.
- **Ficha (Personagem/NPC, na mesa):** abaixo de cada Aspecto, dois espaços. Vazio = botão "+" (dica "Liberado no nível
  3/6"; desabilitado ao Jogador antes disso) que abre um menu com a lista (busca por nome). Preenchido = chip com o nome
  e "Nv 2" se for o caso; clique mostra o card (popover); o Mestre tem "Trocar" e "Tirar".
- **Lembrete:** no "Rolar", enquanto um Aspecto com Habilidades está ligado, um card pequeno com o ícone e os nomes.
  Ao usar uma Automação (2d12) com Aspectos que têm Habilidades, o mesmo card aparece por alguns segundos acima da
  barra de ações.

## Fora do escopo
Aplicar modificadores ou Contra Efeitos nas rolagens; Habilidades na guilda; desfazer (Ctrl+Z) da lista.
