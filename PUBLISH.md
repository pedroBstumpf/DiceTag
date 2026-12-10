# PUBLISH.md — Plano de publicação

Como o Game Master's Dream sai do computador do Mestre e passa a ficar no ar o tempo todo. Escolhido em 2026-12-04;
issue [#85](https://github.com/pedroBstumpf/DiceTag/issues/85). **Ainda não implementado:** primeiro vêm as correções
da seção 4 (feitas: #83, #84 e #77; falta o B11).

> **Adiado (2026-12-07, decisão do dono):** por enquanto a mesa continua no PC do Mestre, aberta pelo Tailscale só
> quando ele liga o servidor (`npm run mesa`), e o backup fica na pasta do app (`<pasta do app>\backups`, sem o
> Google Drive). Este plano (VPS, interruptor de sessão, R2, TOTP do dono) fica guardado para quando for retomado.

## 1. Objetivo

- **Agora (caminho B):** o grupo entra a qualquer hora, sem depender do computador do Mestre ligado. Fora da sessão, os
  jogadores consultam fichas, mapa e chat; os comandos de jogo só valem com a sessão aberta pelo Mestre.
- **Depois (caminho C):** plataforma pública: cadastro, vários mestres, aberta a qualquer hora, sem nenhum computador
  pessoal guardando ou rodando nada.

O caminho B é desenhado como a **primeira etapa do C**: o que se faz nele não é jogado fora.

## 2. Caminhos comparados

Preços aproximados de dezembro de 2026 (conferir antes de contratar).

| | **A1**: app na Cloudflare, mesa no PC pelo Tailscale | **A2**: o mesmo, com Cloudflare Tunnel e domínio | **B**: servidor sempre ligado numa VPS (grupo) | **C**: plataforma pública |
|---|---|---|---|---|
| Custo | R$ 0 | ~R$ 40/ano (domínio) | **~R$ 43/mês** (seção 3) | ~US$ 10–40/mês no começo, crescendo com o uso |
| Dificuldade | Baixa a média | Média | Média a alta (código + operar Linux) | Alta |
| Sem PC pessoal? | Não | Não | **Sim** | **Sim** |
| Mesa a qualquer hora? | Só o app e o aviso "mesa fechada" | Igual ao A1 | **Sim** (só leitura fora da sessão) | **Sim** |
| Aproveitado no C? | Em parte (Worker/Pages) | Em parte (+ domínio) | **Quase tudo** | — |

- **A1/A2** (app no Cloudflare Pages + Worker que repassa `/api` e `/ws` ao PC): mesma origem, então cookies `__Host-`,
  checagem de origem e URLs relativas continuam iguais. Não resolvem o principal: com o PC desligado, ninguém entra.
  **Descartados**; o A2 trocaria um túnel que o B jogaria fora.
- **C** acrescenta ao B: cadastro com confirmação por e-mail e vários mestres (fim do índice `users_one_owner`), cotas
  por mestre, proteção contra abuso, denúncia de conteúdo e LGPD (política publicada; exclusão de conta já existe).
  O **SQLite** aguenta um servidor único com muitas mesas; o **Postgres** só passa a valer com mais de uma instância, o
  que também exige tirar da memória as salas e os limites de taxa (`server/OPERATIONS.md` §1).

## 3. Custo do caminho B (dez/2026)

| Item | Preço | R$/mês |
|---|---|---|
| VPS Hetzner CX23 (2 vCPU, 4 GB, 40 GB NVMe, 20 TB de tráfego, com IPv4) | €5,99/mês | ~39 |
| Domínio `.com.br` (registro.br) | ~R$ 40/ano | ~3 |
| Cloudflare R2 (arquivos + backup do Litestream) | grátis até 10 GB e 1 milhão de gravações/mês; depois US$ 0,015/GB, sem taxa de saída | 0 |
| Cloudflare (DNS, HTTPS) e e-mail (Resend) | planos gratuitos | 0 |
| **Total** | | **~R$ 43/mês (R$ 40–50 com o câmbio; ~R$ 510/ano)** |

Conta: euro PTAX R$ 6,07 (03/12/2026) + ~4,5% de spread do cartão + 3,5% de IOF ≈ R$ 6,57 por euro. Fora da UE a
Hetzner não cobra o IVA europeu. O preço da Hetzner mudou duas vezes em 2026: conferir na página dela. Servidor nos EUA
(Ashburn, ~120 ms até o Brasil) ou na Alemanha (~200 ms): os dois servem para a mesa.

## 4. Pré-requisitos (antes da VPS)

Correções que, sem elas, atrapalham ou teriam de ser refeitas:

1. **[#83](https://github.com/pedroBstumpf/DiceTag/issues/83) — Arquivos** (feito, PR #87): armazenamento trocável
   (disco hoje, R2 na VPS), um conteúdo por `sha256`, limpeza dos arquivos sem uso, acesso estreito aos arquivos do
   mundo e compressão no navegador (nada de ffmpeg/sharp no servidor).
2. **[#84](https://github.com/pedroBstumpf/DiceTag/issues/84) — Sessões e limites** (feito, PR #88): falhas de login e
   limites das rotas de autenticação que sobrevivem a reinícios, inatividade da sessão do convidado, HTML limpo no
   servidor, limites em bytes. **Falta** o B11 do backlog (TOTP obrigatório para o dono) antes de abrir 24 horas.
3. **[#77](https://github.com/pedroBstumpf/DiceTag/issues/77) — Ficha por item** (feito, PR #91): com a mesa aberta o
   tempo todo, mestre e jogador mexendo na mesma ficha entre sessões vira o caso comum.
4. **Medir o estado de uma mesa real** (feito em 2026-12-07: **26 kB** na única mesa da máquina principal, 17,6 kB
   de chat com 90 mensagens, uma cena sem névoa; com o chat limitado a 300 mensagens, uma campanha deve ficar em
   100–300 kB. Conclusão: a etapa 8 pode vir **depois** da VPS) (etapa 8 do plano da revisão, "estado da mesa em partes"): hoje cada alteração
   regrava o JSON inteiro da mesa, com chat e memória da névoa, 500 ms depois da última (`SAVE_DEBOUNCE_MS` em
   `server/src/realtime/room.ts`). Com o Litestream, cada regravação vai para o R2. Se o estado for grande, a etapa 8
   entra antes da VPS; se não, depois. O banco continua SQLite, o que destrava a etapa 8.

## 5. Arquitetura alvo do caminho B

```
Jogadores ─HTTPS/WSS─▶ Caddy (TLS) ─▶ servidor Node (127.0.0.1) ─▶ SQLite (disco da VPS)
                                              │                        │
                                              └─ arquivos ─▶ R2        └─ Litestream ─▶ R2 (backup contínuo)
```

- **Servidor:** o mesmo `server/`, com `NODE_ENV=production` e o checklist do `server/OPERATIONS.md` §2 (HTTPS,
  `TRUSTED_PROXIES`, `ALLOWED_ORIGINS`, segredos de produção, `PUBLIC_URL`, e-mail). Continua escutando só em
  `127.0.0.1`; o Caddy na frente cuida do TLS.
- **App:** `npm run build` entregue pelo próprio servidor (`FRONTEND_DIR`), na mesma origem da API.
- **Arquivos:** implementação R2 da interface criada no #83.
- **Backup:** Litestream do SQLite para o R2, com restauração testada. Os segredos (`TOKEN_SECRET`, pimenta etc.) ficam
  fora do banco e com backup separado.
- **Sessão aberta/fechada:** interruptor do Mestre no lugar do "Abrir para os jogadores". Fora da sessão, os jogadores
  entram e veem a mesa em só leitura; os comandos de jogo são recusados. Regra pura em
  `game-table/state/permissions.ts` e no servidor em `realtime/command-rules.ts`.
- **Isolamento:** repetir na VPS o `--permission` do Node que hoje só o `npm run mesa` aplica (`sandboxArgs` em
  `scripts/lib/app-env.ts`), no serviço do systemd, com o endurecimento do próprio systemd.
- **Deploy:** GitHub Actions publica na VPS a cada release (build, testes, cópia, reinício com `SIGTERM`; o servidor já
  grava as mesas abertas ao receber `SIGTERM`).

## 6. O que muda nas decisões e no código

- **ADR novo** substituindo o [ADR-0001](docs/adr/0001-hospedagem-windows-tailscale.md) (mesa só no Windows do Mestre,
  pelo Tailscale Funnel) e revisando o ADR-0006 (sem produção hospedada).
- **Biblioteca do Mestre:** hoje é uma pasta do Windows (`LIBRARY_DIR`, "o que for posto pelo Explorador aparece"). Na
  VPS, decidir entre uma pasta no R2 com envio pela web ou a biblioteca só no navegador do Mestre.
- **Deixam de ser usados na VPS:** `npm run mesa` como forma de hospedar, o túnel (`scripts/lib/funnel.ts`,
  `/api/host`, `HostPanel`), o controle por IPC (`services/host-control.ts`) e o backup no Google Drive
  (`ops/drive-backup.ts`, que roda no processo do `npm run mesa`). O desenho pausado do Tailscale embutido
  (`docs/superpowers/specs/2026-11-06-tailscale-embutido-design.md`) é descartado.
- **Fontes do Google** (item S3 do ADR-0001): servir pelo próprio app antes do caminho C (LGPD: o Google recebe o IP
  dos jogadores).
- ~~**Modo local** (etapa 7 do plano da revisão)~~: saiu na #95, sem dados a levar (decisão do dono).

## 7. Etapas

| # | Etapa | Entrega |
|---|---|---|
| 1 | #83, #84, #77 (feitos), B11 e a medição do estado | Correções da seção 4, ainda no PC |
| 2 | ADR novo + interruptor de sessão | Mesa em só leitura fora da sessão, testável no PC |
| 3 | Arquivos no R2 | Disco do servidor deixa de crescer com mapas e sons |
| 4 | VPS + Caddy + Litestream + deploy | Sem PC pessoal; o grupo entra a qualquer hora |
| 5 | Migração dos dados reais (banco, arquivos, segredos) | A mesa de verdade na VPS; `npm run restaurar` como conferência |
| 6 | Caminho C: cadastro e vários mestres | Público, no mesmo servidor e com SQLite |
| 7 | Postgres + várias instâncias | Só quando um servidor não der conta |
