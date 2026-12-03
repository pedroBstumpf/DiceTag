# Treinos e Estudos ligados a Aspectos e Defeitos — desenho

Issue #59 · branch `feat/59-treinos-ligados-a-aspectos` · tamanho: projeto (modelo, regra pura, servidor, ficha, rolagem).

## Por quê

Hoje um Estudo/Treino é só um texto com SA e SN: o mestre define o SN, o jogador marca o estudo em cada rolagem, e ao
alcançar o SN aparece um aviso no chat — nada muda na ficha. O dono do projeto quer que o treino seja **automático e
ligado à ficha**: usar um Aspecto já treina, e o nível sobe sozinho. Combina com a janela de rolagem nova (#57).

## Objetivos

- Ligar um Estudo/Treino a um **Aspecto ou Defeito** que o personagem já tem, escolhendo pelo nome (sugestões).
- Ligado: **SN = |nível| × 6**, sem o mestre definir.
- **Treino automático:** toda rolagem de 2d12 que usa o Aspecto/Defeito ligado treina o estudo.
- **Subida automática** ao completar, com o excesso de SA guardado para o próximo nível.
- Estudo de **Aspecto novo** (nome que a ficha não tem): SN do mestre, como hoje; ao completar, o Aspecto nasce na ficha.

**Fora do escopo:** guilda (Pesquisas e Construções continuam como hoje), NPC (a ficha de NPC não mostra estudos),
mudar as regras de ganho de SA (`studyGain`).

**Seria fracasso:** ficha antiga deixar de abrir ou perder estudos; mesa local e online darem resultados diferentes;
o jogador conseguir definir SN de estudo livre (hoje só o mestre).

## Regras

**Vínculo.** `CharacterStudy.tagId?: string` = id de uma `ThemeTag` em `themes[].tags` (Aspecto) ou `themes[].flaws`
(Defeito) da mesma ficha. O vínculo vale enquanto essa tag existir; tag apagada = o estudo volta a ser livre (o
`tagId` órfão é ignorado). O nome exibido do estudo ligado é o da tag (renomear o Aspecto renomeia o estudo).

**SN.** Ligado: `|nível| × 6` (Aspecto 2 → 12; Defeito −2 → 12; Defeito −1 → 6), calculado na hora — o campo `sn`
gravado não muda (assim a regra "só o mestre define o SN" do servidor continua valendo). Livre: o `sn` do mestre.

**Quais estudos treinam numa rolagem.** Os marcados à mão (como hoje) **e** os ligados a uma tag usada na rolagem
(painel "Rolar" ou ação salva). Só 2d12 (`studyGain` já zera o 3d6). Um estudo treina no máximo uma vez por rolagem.

**Ganho:** `studyGain` de hoje (12+ → 1, crítico → 2, falha crítica → −1; SA nunca abaixo de 0; falha crítica nunca
desce nível).

**Ao alcançar o SN** (SA ≥ SN, SN > 0), em laço enquanto couber:
- **Aspecto ligado** (nível < 6): nível + 1; SA −= SN antigo; novo SN = novo nível × 6. Exemplo: nível 2, SA 11,
  crítico (+2) → nível 3, SA 1, SN 18.
- **Aspecto no nível 6:** não treina mais (SA não muda); o card mostra "nível máximo".
- **Defeito ligado:** nível + 1 (−2 → −1); SA −= SN antigo. **Defeito −1 completo:** o Defeito sai da ficha e o card do
  estudo fica vazio (texto '', SA 0, SN 0, sem vínculo).
- **Estudo livre (Aspecto novo):** cria a `ThemeTag { id novo, text: nome do estudo, level: 1 }` no **tema da mesma
  posição** (estudo 1 → `themes[0]`, 2 → `themes[1]`, 3 → `themes[2]`); o estudo passa a ficar ligado a ela; SA −= SN;
  o SN passa a ser 6. Tema com 30 Aspectos (limite do esquema): não cria; avisa e o SA fica.

**Avisos no chat** (em nome de quem rolou; o painel "Rolar" mostra os mesmos na notificação):
- `⭐ Lâmina subiu para o nível 3!`
- `⭐ Defeito Raiva diminuiu para −1!`
- `⭐ Defeito Raiva superado!`
- `⭐ Novo Aspecto: Fogo (nível 1)!`
- `⚠ Fogo completou, mas o tema já tem 30 Aspectos.`

**Guilda:** igual a hoje (não cria nem sobe nada; só o aviso `⭐ X subiu de nível!`).

## Abordagens consideradas

**Onde ligar (escolhida pelo dono do projeto): nome com sugestões.** Ao digitar o nome do estudo, uma lista com os
Aspectos e Defeitos da ficha (com o nível); escolher um liga; outro nome = Aspecto novo.
- Seletor separado ("Treina: …") — mais explícito, mas um controle a mais em cada card. Descartada.
- "Treinar" a partir do Aspecto — esconde onde o estudo foi parar e briga com a regra "card na posição do tema".
  Descartada.

**Como guardar (escolha minha):** só o `tagId` no estudo, SN calculado. Guardar o SN calculado no `sn` exigiria
recalcular a cada mudança de nível (também a manual) e liberar o jogador a gravar `sn`, abrindo a regra do mestre.

**Onde fica a regra (escolha minha):** uma função pura em `game-table/utils/studies.ts` (+ spec), usada pelo
`TableSessionService` (mesa local) e por `server/src/realtime/rolls.ts` (mesa online) — a mesma regra nos dois lados,
como já é com `studyGain`/`trainStudy`. O id do Aspecto novo vem de fora (o serviço e o servidor geram), porque a
função pura não sorteia.

## Interface

**Card do estudo (ficha, aba Ficha):**
- Campo do nome com `mat-autocomplete` (Angular Material, já usado no projeto): opções agrupadas "Aspectos" e
  "Defeitos", cada uma com o tema e o nível; filtradas pelo texto digitado.
- Escolher uma opção grava `{ tagId, text: nome da tag }`. Digitar algo diferente do nome da tag ligada desfaz o
  vínculo (estudo livre). *Minha escolha:* digitar exatamente o nome de um Aspecto/Defeito existente (sem diferença de
  maiúsculas e espaços nas pontas) e sair do campo também liga — evita criar um Aspecto duplicado por esquecimento.
- Ligado: abaixo do nome, uma linha "Treina: Lâmina · nível 2" (ou "Defeito Raiva · −2") com ícone de vínculo e um ×
  que desfaz; SN mostra o valor calculado, desligado para todos, com a dica "Nível × 6". No nível 6: "nível máximo".
- Livre: como hoje (SN só o mestre), com a dica "Aspecto novo: nasce no tema N ao completar".
- O destaque "Subiu de nível!" de hoje (SA ≥ SN, que só acontece se alguém editar o SA à mão, porque a rolagem já
  sobe o nível) passa a dizer "Completo: sobe na próxima rolagem que treinar".
- *Minha escolha:* um Aspecto/Defeito já ligado a outro estudo não aparece nas sugestões (dois estudos no mesmo
  Aspecto treinariam em dobro).
- *Minha escolha:* estudos livres antigos que já estavam completos (SA ≥ SN) criam o Aspecto na próxima rolagem em que
  treinarem, como qualquer outro.

**Janela de rolagem e ações:**
- Estudo ligado **não aparece** na coluna Estudos e Treinos nem na lista de tags das ações (treina sozinho).
- Na coluna Temas, o Aspecto/Defeito treinado por um estudo mostra um ícone `school` pequeno, com a dica "Treinado por
  um estudo: usar já treina".

## Servidor

- `command-schemas.ts`: `study` ganha `tagId: id.optional()`.
- `rolls.ts`: troca o laço de `trainStudy` pela função pura (ficha de personagem; guilda segue o caminho antigo);
  ids novos com o gerador do servidor.
- `sheet-rules.ts`: nada muda para o jogador (ligar/desligar mexe em `tagId` e `text`, não em `sn`). A subida
  automática é gravada pelo próprio servidor (`saveSheet`), como o SA hoje.

## Dados antigos

`tagId` é opcional: estudos salvos abrem como livres. `normalizeSheet` não precisa mudar.

## Fica com quem constrói

- Nomes internos da função pura e do tipo dos eventos.
- Visual exato da linha "Treina: …" e do ícone na coluna Temas (seguindo o design system).
- Ordem das opções do autocomplete dentro de cada grupo (sugestão: ordem da ficha).
