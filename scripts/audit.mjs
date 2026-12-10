// Auditoria das dependências do front-end (docs/standards/04-SECURITY-TESTING-QA.md §6).
//
// Roda `npm audit` e reprova avisos de grau alto ou crítico (o mesmo que `--audit-level=high`),
// em todas as dependências, inclusive as de desenvolvimento. A única diferença: avisos sem
// correção possível podem ficar em EXCEPTIONS, cada um pelo id (GHSA), com o motivo e a data de
// revisão. Depois dessa data, a exceção vence e o aviso volta a reprovar, até ser revisto.
// Aviso novo, mesmo do mesmo pacote, reprova: a exceção nunca entra por descuido.
//
// Uso: `npm run audit` (o CI roda a cada push).
// Sem dependências: só Node.

import { execSync } from 'node:child_process';

// --- Regras -------------------------------------------------------------------

const LEVELS = { info: 0, low: 1, moderate: 2, high: 3, critical: 4 };
/** Grau a partir do qual o aviso reprova. */
const BLOCK_FROM = LEVELS.high;

// Avisos corrigidos à força: `overrides` no package.json (o package.json não aceita comentários).
// O Angular CLI 21 (pacote → cacache, @npmcli/package-json, npm-packlist, sigstore) ainda pede o
// glob 13 e o minimatch 10, com avisos corrigidos no glob 14.0.6 e no minimatch 11.0.8. Os pacotes
// que os usam só chamam a API que continua igual (glob(), Minimatch, match, negate). Ao atualizar o
// Angular CLI, confira se ainda são necessários (`npm ls glob minimatch`) e tire-os. Issue #89.

/** Avisos aceitos de propósito: pacote, ids, motivo e até quando valem (AAAA-MM-DD). */
const EXCEPTIONS = [
  {
    package: 'tar',
    review: '2027-03-02',
    reason:
      'Corrigidos só no tar 8, uma API nova que o pacote (Angular CLI 21, 22 e o mais recente) ainda não usa. ' +
      'O tar só roda no ng add / ng update, nunca no app. Issue #51.',
    advisories: [
      'GHSA-25mm-r35j-6hgm',
      'GHSA-3wwj-8j6r-q339',
      'GHSA-4pf9-5fpx-xmr6',
      'GHSA-6wwr-g865-f46r',
      'GHSA-72fp-85cc-g945',
      'GHSA-7c32-79xj-j3jp',
      'GHSA-98v3-7xjr-fg83',
      'GHSA-ffhw-4r4q-5cwv',
      'GHSA-gvrf-jx37-rjv5',
      'GHSA-hqgx-p3r3-2cfg',
      'GHSA-jmj2-9c5q-vw73',
      'GHSA-mhqm-9wj8-w7r4',
      'GHSA-mpg7-vg3p-wc3m',
      'GHSA-qv2w-fc3h-pm27',
      'GHSA-rgjp-p5j7-w36x',
      'GHSA-wpwg-r92p-fjjh',
      // Publicados em 2026-12 (afetam tar < 8.0.0): mesmo caso, sem correção no tar 7.
      'GHSA-xm6h-2993-3ch9',
      'GHSA-9hmx-4f52-v64x',
      // Publicados depois de 2026-12-04 (afetam tar < 8.0.0): mesmo caso. Issue #108.
      'GHSA-9239-v992-p74f',
      'GHSA-5qxq-cgm8-6j7r',
      'GHSA-343g-5v7x-x325',
    ],
  },
];

// --- Auditoria ----------------------------------------------------------------

/** Relatório do `npm audit --json` (o npm sai com código 1 quando acha avisos: o JSON vem igual). */
function runAudit() {
  try {
    return execSync('npm audit --json', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 });
  } catch (err) {
    if (err.stdout) return err.stdout;
    throw err;
  }
}

/** Avisos do relatório, um por id (o mesmo aviso aparece em cada pacote que depende do vulnerável). */
function advisoriesOf(report) {
  const byId = new Map();
  for (const vuln of Object.values(report.vulnerabilities ?? {})) {
    for (const via of vuln.via) {
      if (typeof via === 'string') continue;
      const id = String(via.url ?? via.source).split('/').pop();
      byId.set(id, { id, name: via.name, severity: via.severity, title: via.title, url: via.url });
    }
  }
  return [...byId.values()];
}

const report = JSON.parse(runAudit());
if (report.error) {
  console.error(`npm audit falhou: ${report.error.summary ?? JSON.stringify(report.error)}`);
  process.exit(1);
}

const today = new Date().toISOString().slice(0, 10);
const found = advisoriesOf(report);
const blocked = [];
const accepted = [];
for (const adv of found) {
  if ((LEVELS[adv.severity] ?? 0) < BLOCK_FROM) continue;
  const exception = EXCEPTIONS.find((e) => e.package === adv.name && e.advisories.includes(adv.id));
  if (!exception) blocked.push({ ...adv, why: '' });
  else if (today > exception.review) blocked.push({ ...adv, why: ` (exceção vencida em ${exception.review}: revise)` });
  else accepted.push(adv);
}

// --- Resultado ----------------------------------------------------------------

const counts = report.metadata?.vulnerabilities ?? {};
console.log(`npm audit: ${Object.entries(counts).filter(([k, n]) => k !== 'total' && n).map(([k, n]) => `${n} ${k}`).join(', ') || 'nenhum aviso'}.`);

for (const exception of EXCEPTIONS) {
  const mine = accepted.filter((a) => a.name === exception.package);
  if (mine.length) console.log(`Aceitos (${exception.package}, ${mine.length}, revisar em ${exception.review}): ${exception.reason}`);
  const gone = exception.advisories.filter((id) => !found.some((a) => a.id === id));
  if (gone.length) console.log(`Exceção de ${exception.package} com avisos que já não aparecem (tire da lista): ${gone.join(', ')}`);
}

if (blocked.length) {
  console.error(`\n${blocked.length} aviso(s) de grau alto ou crítico:`);
  for (const adv of blocked) console.error(`- [${adv.severity}] ${adv.name}: ${adv.title} ${adv.url}${adv.why}`);
  console.error('\nCorrija com `npm audit fix` ou, sem correção possível, registre a exceção em scripts/audit.mjs.');
  process.exit(1);
}
console.log('Nenhum aviso de grau alto ou crítico fora das exceções.');
