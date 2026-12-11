import { describe, expect, it } from 'vitest';
import { COMMAND_SCHEMAS } from '../src/realtime/command-schemas';
import { cleanRichText, cleanRichTextFields } from '../src/security/rich-text';

/** Limpeza do texto rico no servidor (documentos e anotações): lista de permissões do editor. */

/** HTML como o Tiptap (StarterKit + alinhamento) gera: tem de voltar igual. */
const FROM_EDITOR = [
  '<h1 style="text-align: center">Crônicas</h1>',
  '<p>Texto com <strong>negrito</strong>, <em>itálico</em>, <u>sublinhado</u>, <s>riscado</s> e <code>código</code>.</p>',
  '<p style="text-align: justify">Ação &amp; reação &lt;3 — 🐉<br>linha nova</p>',
  '<ul><li><p>um</p></li><li><p>dois</p></li></ul>',
  '<ol start="3"><li><p>três</p></li></ol>',
  '<blockquote><p>citação</p></blockquote>',
  '<pre><code class="language-js">let a = 1 &lt; 2;</code></pre>',
  '<hr>',
  '<p><a target="_blank" rel="noopener noreferrer nofollow" href="https://exemplo.com/?a=1&amp;b=2">link</a> e <a href="mailto:a@b.co">e-mail</a></p>',
  '<p></p>',
].join('');

describe('cleanRichText', () => {
  it('o HTML que o editor gera volta igual', () => {
    expect(cleanRichText(FROM_EDITOR)).toBe(FROM_EDITOR);
    expect(cleanRichText('')).toBe('');
    expect(cleanRichText('texto simples, sem tags')).toBe('texto simples, sem tags');
  });

  it('tira scripts (com o conteúdo), atributos de evento e tags fora da lista', () => {
    expect(cleanRichText('<p onclick="x()" onmouseover=y()>oi</p>')).toBe('<p>oi</p>');
    expect(cleanRichText('a<script>alert(1)</script>b<SCRIPT src=x></SCRIPT >c')).toBe('abc');
    expect(cleanRichText('<style>p{}</style><iframe src="x">fora</iframe><textarea><p>t</p></textarea>ok')).toBe('ok');
    expect(cleanRichText('<img src=x onerror=alert(1)><svg onload=alert(1)><circle/></svg>fim')).toBe('fim');
    expect(cleanRichText('<div class="x"><span style="color:red">texto</span></div>')).toBe('texto');
    expect(cleanRichText('<constructor>a</constructor><toString>b')).toBe('ab');
  });

  it('links só http, https e mailto, mesmo disfarçados com entidades e espaços', () => {
    for (const href of [
      'javascript:alert(1)',
      'JaVaScRiPt:alert(1)',
      'java&#115;cript:alert(1)',
      '&#x6A;avascript:alert(1)',
      'javascript&colon;alert(1)',
      '\tjava\nscript:alert(1)',
      ' javascript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'vbscript:x',
      '//evil.example',
    ]) {
      expect(cleanRichText(`<a href="${href}">x</a>`), href).toBe('<a>x</a>');
    }
    expect(cleanRichText("<a href='http&colon;//ok.com'>x</a>")).toBe('<a href="http://ok.com">x</a>');
    expect(cleanRichText('<a href=https://ok.com target=_top rel=opener>x</a>')).toBe('<a href="https://ok.com">x</a>');
  });

  it('style só com o alinhamento; outros atributos com valor conferido', () => {
    expect(cleanRichText('<p style="text-align: left; background: url(javascript:x)">a</p>')).toBe('<p>a</p>');
    expect(cleanRichText('<p style="color: red">a</p>')).toBe('<p>a</p>');
    expect(cleanRichText('<ol start="1e9" type="disc"><li>a</li></ol>')).toBe('<ol><li>a</li></ol>');
    expect(cleanRichText('<code class="x onmouseover=y">a</code>')).toBe('<code>a</code>');
  });

  it('valores de atributo não escapam das aspas', () => {
    const out = cleanRichText('<a href="https://ok.com/&quot; onclick=&quot;x()">x</a>');
    expect(out).toBe('<a href="https://ok.com/&quot; onclick=&quot;x()">x</a>');
    expect(out).not.toMatch(/" onclick/);
  });

  it('comentários, doctype e processamento saem; < solto e tag sem fim viram texto', () => {
    expect(cleanRichText('a<!-- <script>x</script> -->b<!DOCTYPE html><?xml x?>c')).toBe('abc');
    expect(cleanRichText('1 < 2 e 3 <4')).toBe('1 &lt; 2 e 3 &lt;4');
    expect(cleanRichText('<p>ok</p><a href="x')).toBe('<p>ok</p>&lt;a href="x');
    expect(cleanRichText('<p>ok<!-- sem fim')).toBe('<p>ok');
    expect(cleanRichText('ok<script>sem fim')).toBe('ok');
  });

  it('imagem só com o id do arquivo: o que o editor gera volta igual, o resto sai', () => {
    const img = '<p>carta</p><img data-blob-id="a1B2_c-3"><p>fim</p>';
    expect(cleanRichText(img)).toBe(img);
    expect(cleanRichText('<img data-blob-id="x" src="https://fora.com/a.png" onerror="x()" alt="a">')).toBe('<img data-blob-id="x">');
    expect(cleanRichText('<img data-blob-id="../segredo"><img data-blob-id="__proto__"><img>ok')).toBe('ok');
    expect(cleanRichText('<img data-blob-id="x"></img>')).toBe('<img data-blob-id="x">');
  });

  it('limpar de novo não muda nada', () => {
    const dirty = '<p onclick=x>a<b>b</b><a href="javascript:x" target="_blank">c</a></p>< <x y="z">';
    const once = cleanRichText(dirty);
    expect(cleanRichText(once)).toBe(once);
  });

  it('texto enorme e malformado não trava (varredura linear)', () => {
    const started = performance.now();
    cleanRichText('<a'.repeat(100_000));
    cleanRichText('<p x="'.repeat(30_000));
    cleanRichText('<!--'.repeat(50_000));
    cleanRichText('<script>'.repeat(50_000));
    cleanRichText('<p>&amp;'.repeat(50_000));
    expect(performance.now() - started).toBeLessThan(2000);
  });
});

describe('cleanRichTextFields', () => {
  it('limpa o conteúdo de documentos e das páginas de anotações; anotações do mapa ficam como estão', () => {
    const state = {
      entries: [{ id: 'p1', sheet: { notes: [{ id: 'n', title: 'Diário', content: '<p>a<script>x</script></p>' }] }, guild: { notes: [{ id: 'g', title: 'G', content: '<b onclick=x>b</b>' }] } }],
      scenes: [{ id: 's', notes: [{ id: 'm', title: 'Porta', text: 'a < b <script>' }] }],
      doc: { type: 'document', content: '<img src=x>texto' },
    };
    const cleaned = cleanRichTextFields(state);
    expect(cleaned.entries[0].sheet.notes[0].content).toBe('<p>a</p>');
    expect(cleaned.entries[0].guild.notes[0].content).toBe('<b>b</b>');
    expect(cleaned.scenes[0].notes[0].text).toBe('a < b <script>');
    expect(cleaned.doc.content).toBe('texto');
    // Não altera o original
    expect(state.doc.content).toBe('<img src=x>texto');
  });

  it('chave "__proto__" no JSON não troca o protótipo da cópia', () => {
    const parsed = JSON.parse('{"__proto__": {"admin": true}, "type": "document", "content": "<p>a</p>"}') as Record<string, unknown>;
    const cleaned = cleanRichTextFields(parsed);
    expect(Object.getPrototypeOf(cleaned)).toBe(Object.prototype);
    expect((cleaned as { admin?: unknown }).admin).toBeUndefined();
    expect(({} as { admin?: unknown }).admin).toBeUndefined();
  });
});

describe('texto rico nos comandos da mesa', () => {
  it('anotações da ficha chegam limpas ao comando (o ack leva o payload final)', () => {
    const parsed = COMMAND_SCHEMAS.patchSheet.safeParse({
      sheetId: 'pc',
      patch: { notes: [{ id: 'n', title: 'Diário', content: '<p onclick="x()">oi<script>x()</script></p>' }] },
    });
    expect(parsed.success).toBe(true);
    expect((parsed.data as { patch: { notes: { content: string }[] } }).patch.notes[0].content).toBe('<p>oi</p>');
  });
});
