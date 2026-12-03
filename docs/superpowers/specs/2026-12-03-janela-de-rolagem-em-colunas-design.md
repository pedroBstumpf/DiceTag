# Janela de rolagem em colunas — desenho

Issue #57 · branch `feat/57-janela-de-rolagem-em-colunas` · tamanho: mudança pequena (só layout).

## Por quê

Com um personagem completo (vários aspectos, itens equipados, muitas condições e estudos), a janela de rolagem
(`QuickRoll`, coluna única de 320px) vira uma lista longa e misturada: difícil achar o que somar.

## Objetivo

A janela abre **mais larga que alta**, com colunas separadas por assunto, e continua rápida: abre, clica, rola, some.

- **Fora do escopo:** mudar a conta, o envio ao servidor (`RollConfig`) ou o comportamento dos cliques.
- **Seria fracasso:** a janela cobrir o mapa mais do que precisa (personagem com pouca coisa ganhando uma janela
  enorme e vazia) ou ficar inutilizável em tela estreita.

## Abordagens consideradas

1. **Overlay preso ao botão "Rolar", mais largo, com colunas (escolhida pelo dono do projeto).** Mesmo jeito de abrir e
   fechar de hoje; só o template muda.
2. **Janela solta (`FloatingWindow`), arrastável e redimensionável.** Poderia ficar aberta num canto, mas acrescenta
   uma janela para gerenciar numa ação que é de abrir, rolar e fechar. Descartada.

## Desenho (aprovado)

```
┌ Rolar dados · Aria ─────────────────────────────────────────────── ✕ ┐
│ [2d12|3d6]   − [ 0 ] +   (modificador)                                │
├──────────────────────────────────────────────────────────────────────┤
│ TEMAS          │ ITENS           │ ETIQUETAS      │ ESTUDOS E TREINOS │
│ Guerreira      │ Espada longa    │ ● Ferida  +/−  │ Esgrima  3/5      │
│ [Lâmina +2]    │ [Afiada 2]      │ ● Cansada      │ Arcano   1/4      │
│ [Raiva −1]     │ Escudo          │                │                   │
│ ✦ Fogo         │ [Firme 1]       │                │                   │
│ Poder: Fogo 2/3│ ☐ Somar itens   │                │                   │
│ (rola por      │   ao total (+3) │                │                   │
│  dentro)       │                 │                │                   │
├──────────────────────────────────────────────────────────────────────┤
│ Gasta 2 de Espírito (tem 5)   Habilidades: …        2d12+4  [Rolar]   │
└──────────────────────────────────────────────────────────────────────┘
```

- **Topo:** cabeçalho (quem rola, fechar) e, logo abaixo, a escolha do dado (2d12/3d6; 4d12/3d6 na guilda) junto
  com o modificador fixo (−, campo, +; o campo segue com o foco inicial e Enter rola).
- **Colunas, nesta ordem:** Temas (aspectos e defeitos, por tema), Itens (etiquetas de todos os equipados, agrupadas
  por item, na mesma coluna), Etiquetas (as condições da ficha) e Estudos e Treinos (pesquisas, na guilda).
  - O ajuste de **Poder das tags mágicas** fica no pé da coluna Temas (é dela que vem).
  - **"Somar itens ao total"** fica no pé da coluna Itens.
  - Coluna sem conteúdo não aparece: a janela encolhe para quem tem pouca coisa.
  - Cada coluna rola por dentro; a janela tem altura máxima e nunca passa da tela.
- **Base:** gasto de Espírito (com o aviso de insuficiente), lembrete de Habilidades (`SkillReminder`), fórmula e o
  botão Rolar.
- **3d6:** sem colunas; a mensagem de hoje ("Rolagens de 3d6 não usam etiquetas…") no lugar delas.
- **Sem ficha / sem nada para somar:** a mensagem de hoje no lugar das colunas.
- **Abertura:** continua presa ao botão "Rolar" (barra de ações) e ao da ficha da guilda; fecha ao rolar, no Esc e ao
  clicar fora, como hoje.

## Fica com quem constrói

- Largura de cada coluna e da janela (sugestão: colunas de ~200–240px, largura pelo número de colunas visíveis,
  limitada a `100vw − 2rem`).
- Como as colunas se rearranjam em tela estreita (2×2 ou uma embaixo da outra), desde que tudo continue alcançável.
- Posições do overlay (`rollPositions`) se a janela larga precisar alinhar diferente ao botão.
