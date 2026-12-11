/**
 * Limpeza do texto rico (HTML do editor Tiptap: documentos do Worldbuild e anotações das fichas e
 * das guildas) no servidor, por lista de permissões (BACKEND_SECURITY.md §4).
 *
 * O navegador já só monta o que o esquema do Tiptap conhece, mas quem fala direto com a API pode
 * mandar qualquer coisa, e o HTML guardado pode um dia ser exibido de outro jeito (exportação,
 * outra tela). Então o servidor **remonta** o HTML: só sai o que está na lista abaixo, escrito por
 * este código; o resto da marcação some. Nada é interpretado por um DOM.
 *
 * - Tags e atributos: os que o editor gera (StarterKit + alinhamento + imagem pelo id do arquivo,
 *   `<img data-blob-id>`, sem `src`). Tag desconhecida sai e o
 *   texto de dentro fica; `<script>`, `<style>`, `<iframe>`… saem com o conteúdo.
 * - Links só `http:`, `https:` e `mailto:` (conferidos depois de decodificar as entidades, para
 *   `javascript&colon;` não passar); `style` só o alinhamento do texto.
 * - Comentários, `<!DOCTYPE>` e `<?…>` saem; `<` solto vira `&lt;`.
 * - O HTML que o próprio Tiptap gera volta igual (a limpeza não muda o que já é limpo).
 *
 * Varredura linear, sem expressões que voltam atrás: texto enorme não trava o servidor.
 */

import { RICH_TEXT_IMAGE_ATTR } from '../domain';
import { isSafeId } from '../lib/ids';

// --- Lista de permissões ------------------------------------------------------------

type AttrCheck = (value: string) => boolean;

const ALIGN: AttrCheck = (v) => /^\s*text-align:\s*(left|center|right|justify)\s*;?\s*$/i.test(v);
const ALIGNABLE = { style: ALIGN };

/** Tags aceitas e, em cada uma, os atributos aceitos com a conferência do valor. */
const ALLOWED: Readonly<Record<string, Readonly<Record<string, AttrCheck>>>> = {
  p: ALIGNABLE,
  h1: ALIGNABLE,
  h2: ALIGNABLE,
  h3: ALIGNABLE,
  h4: ALIGNABLE,
  h5: ALIGNABLE,
  h6: ALIGNABLE,
  strong: {},
  b: {},
  em: {},
  i: {},
  u: {},
  s: {},
  code: { class: (v) => /^language-[\w+#.-]{1,40}$/.test(v) },
  pre: {},
  blockquote: {},
  ul: {},
  ol: { start: (v) => /^-?\d{1,6}$/.test(v), type: (v) => /^[1aAiI]$/.test(v) },
  li: {},
  br: {},
  hr: {},
  a: {
    href: isSafeUrl,
    target: (v) => v === '_blank',
    rel: (v) => v.split(/\s+/).every((token) => ['noopener', 'noreferrer', 'nofollow'].includes(token)),
  },
  // Imagem: só o id de um arquivo do servidor (a tela busca o arquivo pelo id); nada de `src`, que
  // levaria a endereços de fora ou a `data:`/`javascript:`
  img: { [RICH_TEXT_IMAGE_ATTR]: isSafeId },
};

/** Sem fechamento. */
const VOID = new Set(['br', 'hr', 'img']);
/** Saem com tudo o que têm dentro (o conteúdo é código ou texto cru, não texto do documento). */
const DROP_WITH_CONTENT = new Set(['script', 'style', 'iframe', 'template', 'textarea', 'title', 'xmp', 'noscript', 'noembed', 'noframes', 'plaintext']);

// --- Limpeza ---------------------------------------------------------------------------

const TAG_START = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)/y;
const ATTR = /([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

/** HTML do editor só com as tags e os atributos permitidos. */
export function cleanRichText(html: string): string {
  const out: string[] = [];
  const lower = html.toLowerCase();
  let i = 0;
  while (i < html.length) {
    const lt = html.indexOf('<', i);
    if (lt < 0) {
      out.push(html.slice(i));
      break;
    }
    // Texto entre as tags: não tem `<` (o corte é nele), então não abre marcação
    out.push(html.slice(i, lt));
    if (html.startsWith('<!--', lt)) {
      const end = html.indexOf('-->', lt + 4);
      if (end < 0) break;
      i = end + 3;
      continue;
    }
    if (html[lt + 1] === '!' || html[lt + 1] === '?') {
      const end = html.indexOf('>', lt);
      if (end < 0) break;
      i = end + 1;
      continue;
    }
    TAG_START.lastIndex = lt;
    const start = TAG_START.exec(html);
    if (!start) {
      out.push('&lt;');
      i = lt + 1;
      continue;
    }
    const end = tagEnd(html, lt + start[0].length);
    if (end < 0) {
      // Tag sem fim: o resto é texto
      out.push(html.slice(lt).replaceAll('<', '&lt;'));
      break;
    }
    i = end + 1;
    const name = start[2].toLowerCase();
    const closing = start[1] === '/';
    if (DROP_WITH_CONTENT.has(name)) {
      if (closing) continue;
      const close = lower.indexOf(`</${name}`, i);
      const closeEnd = close < 0 ? -1 : html.indexOf('>', close);
      if (closeEnd < 0) break;
      i = closeEnd + 1;
      continue;
    }
    // hasOwn: `<constructor>` não pode achar o protótipo do objeto
    if (!Object.hasOwn(ALLOWED, name)) continue;
    const allowed = ALLOWED[name];
    if (closing) {
      if (!VOID.has(name)) out.push(`</${name}>`);
      continue;
    }
    const attrs = attributes(html.slice(lt + start[0].length, end), allowed);
    // Imagem sem um id de arquivo válido não mostra nada: sai inteira
    if (name === 'img' && !attrs) continue;
    out.push(`<${name}${attrs}>`);
  }
  return out.join('');
}

/** Posição do `>` que fecha a tag (aspas abertas escondem o `>`), ou -1 se não fecha. */
function tagEnd(html: string, from: number): number {
  let quote = '';
  for (let j = from; j < html.length; j++) {
    const c = html[j];
    if (quote) {
      if (c === quote) quote = '';
    } else if (c === '"' || c === "'") {
      quote = c;
    } else if (c === '>') {
      return j;
    }
  }
  return -1;
}

/** Atributos permitidos, na ordem em que vieram, sem repetir, com o valor reescrito. */
function attributes(raw: string, allowed: Readonly<Record<string, AttrCheck>>): string {
  let result = '';
  const seen = new Set<string>();
  for (const match of raw.matchAll(ATTR)) {
    const name = match[1].toLowerCase();
    const check = Object.hasOwn(allowed, name) ? allowed[name] : undefined;
    if (!check || seen.has(name)) continue;
    const value = decodeEntities(match[2] ?? match[3] ?? match[4] ?? '');
    if (!check(value)) continue;
    seen.add(name);
    result += ` ${name}="${escapeAttribute(value)}"`;
  }
  return result;
}

/** Link aceito: http, https ou mailto (o navegador ignora tabs, quebras e espaços do começo). */
function isSafeUrl(value: string): boolean {
  // eslint-disable-next-line no-control-regex
  const url = value.replace(/[\t\n\r]/g, '').replace(/^[\u0000- ]+/, '');
  return /^(https?:|mailto:)/i.test(url);
}

// --- Entidades -------------------------------------------------------------------------

const NAMED: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  colon: ':',
  tab: '\t',
  newline: '\n',
  sol: '/',
  lpar: '(',
  rpar: ')',
};

/**
 * Decodifica as entidades que importam para conferir um valor. Uma entidade nomeada desconhecida
 * fica como está: na saída, o `&` dela vira `&amp;` e ela é mostrada como texto.
 */
function decodeEntities(value: string): string {
  return value.replace(/&(#\d{1,8}|#x[0-9a-f]{1,8}|[a-z]{1,32});?/gi, (entity, body: string) => {
    if (body[0] === '#') {
      const code = body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      return code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff) ? String.fromCodePoint(code) : '�';
    }
    const name = body.toLowerCase();
    return Object.hasOwn(NAMED, name) ? NAMED[name] : entity;
  });
}

function escapeAttribute(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// --- Dados com texto rico ----------------------------------------------------------------

/**
 * Cópia de `value` com o texto rico limpo, onde quer que esteja: o `content` de um documento do
 * Worldbuild (`type: 'document'`) e o `content` das páginas de anotações (`notes: [{ title,
 * content }]`) das fichas de personagem, de NPC e de guilda. As anotações do mapa (`notes` da
 * cena) são texto simples, com `text` e sem `content`: não mudam. Quem chama já conferiu a
 * profundidade do JSON (`unsafeJsonReason`).
 */
export function cleanRichTextFields<T>(value: T): T {
  return clean(value) as T;
}

function clean(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(clean);
  if (!value || typeof value !== 'object') return value;
  // Object.fromEntries cria propriedades próprias: uma chave "__proto__" vinda do JSON vira só um
  // campo, nunca troca o protótipo do objeto (as rotas também recusam essas chaves antes)
  const result: Record<string, unknown> = Object.fromEntries(
    Object.entries(value).map(([key, field]) => [key, key === 'notes' && Array.isArray(field) ? field.map(cleanNotePage) : clean(field)]),
  );
  if (result['type'] === 'document' && typeof result['content'] === 'string') result['content'] = cleanRichText(result['content']);
  return result;
}

function cleanNotePage(page: unknown): unknown {
  const cleaned = clean(page);
  if (!cleaned || typeof cleaned !== 'object' || Array.isArray(cleaned)) return cleaned;
  const record = cleaned as Record<string, unknown>;
  return typeof record['content'] === 'string' && typeof record['title'] === 'string' ? { ...record, content: cleanRichText(record['content']) } : record;
}
