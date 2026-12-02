# Nível dos Aspectos em losango — desenho curto

Parte 1 de 3 do pedido "Aspectos e Habilidades" (depois: lista de Habilidades da mesa; botões de Habilidade nos Aspectos).

## Intenção
Nas fichas de Personagem, NPC e Guilda, o nível de cada Aspecto e de cada Defeito deixa de ser uma fileira de losangos
clicáveis e passa a ser **um número grande dentro de um losango**, ao lado do nome, para destacar o nível.

## Decidido com o dono do projeto
- O losango fica ao lado do nome do Aspecto, antes do ícone de magia (e do "remover").
- **Clicar na metade de cima sobe 1 nível; na metade de baixo, desce 1.** Cada metade acende em amarelo ao passar o mouse.
- Editam: o Mestre e o Jogador responsável pela ficha (= quem já edita a ficha hoje; o servidor já confere).
- "Tag" vira "Aspecto" nas fichas de Personagem e NPC.

## Abordagens
1. **Peça nova `LevelDiamond`** (escolhida): componente pequeno em `game-table/components/level-diamond/`, usado nos
   temas das duas fichas.
2. Um "modo losango" dentro do `LevelPips`: descartado; o `LevelPips` continua nas Relações e no Objetivo e ficaria confuso.

## Regras
- Aspectos: 1 a 6; Defeitos: −1 a −6 (número com sinal, losango vermelho). Guilda: exibido em dobro (`step` = 2), cada
  clique continua valendo 1 nível guardado (2 no número).
- No limite, a metade correspondente fica apagada e não responde.
- **Decisão do Claude:** no Defeito, "subir" aumenta o tamanho do defeito (−2 → −3).
- Quem só lê vê o número, sem os cliques (`fieldset` desabilitado da ficha; na guilda, o mesmo).
- Acessível: duas áreas como botões com rótulo ("Subir nível do aspecto"/"Baixar…") e o número lido como texto.

## Fora do escopo
Relações e Objetivo continuam com o `LevelPips`. Nada muda no servidor nem nos dados.
