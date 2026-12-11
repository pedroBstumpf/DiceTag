import { collectBlobIds, isBlobField, replaceRichTextBlobIds, richTextBlobIds } from './blob-refs';

describe('blob-refs', () => {
  it('reconhece os campos de arquivo pelo fim do nome', () => {
    expect(['blobId', 'mapBlobId', 'maleBlobId', 'femaleBlobId', 'BLOBID'].every(isBlobField)).toBe(true);
    expect(['blob', 'blobIds', 'id', 'entryId'].some(isBlobField)).toBe(false);
  });

  it('acha os ids em qualquer nível, sem repetir e sem valores vazios', () => {
    const state = {
      scenes: [{ mapBlobId: 'mapa', tokens: [{ sheet: { inventory: [{ blobId: 'item' }] } }] }],
      entries: [{ token: { blobId: 'rosto' } }, { guild: { blobId: 'brasao', hierarchy: [{ members: [{ blobId: 'rosto' }] }] } }],
      race: { maleBlobId: 'm', femaleBlobId: '' },
      outro: { blobId: 42, blobIds: ['nao-conta'] },
    };
    expect([...collectBlobIds(state)].sort()).toEqual(['brasao', 'item', 'm', 'mapa', 'rosto']);
  });

  it('acrescenta ao conjunto recebido', () => {
    const into = new Set(['antes']);
    expect(collectBlobIds([{ blobId: 'depois' }], into)).toBe(into);
    expect([...into].sort()).toEqual(['antes', 'depois']);
  });

  it('valores soltos não têm referência', () => {
    expect(collectBlobIds(null).size).toBe(0);
    expect(collectBlobIds('blobId').size).toBe(0);
  });

  it('acha as imagens do texto rico (documentos e páginas de anotações), não as de texto comum', () => {
    const data = {
      doc: { type: 'document', content: '<p>a</p><img data-blob-id="carta"><p>b</p><img data-blob-id="selo">' },
      sheet: { notes: [{ id: 'n', title: 'Diário', content: '<img data-blob-id="esboco"><img data-blob-id="carta">' }] },
      chat: [{ text: '<img data-blob-id="segredo">' }],
      notes: [{ title: 'Porta', text: 'data-blob-id="segredo"' }],
    };
    expect([...collectBlobIds(data)].sort()).toEqual(['carta', 'esboco', 'selo']);
  });

  it('imagem com id fora do formato não conta', () => {
    expect([...richTextBlobIds('<img data-blob-id="../x"><img data-blob-id="ok_1-2">')]).toEqual(['ok_1-2']);
    expect(richTextBlobIds('<p>sem imagens</p>').size).toBe(0);
  });

  it('troca os ids das imagens do texto rico', () => {
    const html = '<img data-blob-id="a"><p>x</p><img data-blob-id="b"><img data-blob-id="a">';
    expect(replaceRichTextBlobIds(html, new Map([['a', 'A2']]))).toBe('<img data-blob-id="A2"><p>x</p><img data-blob-id="b"><img data-blob-id="A2">');
    expect(replaceRichTextBlobIds(html, new Map())).toBe(html);
  });
});
