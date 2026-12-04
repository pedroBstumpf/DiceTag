import { collectBlobIds, isBlobField } from './blob-refs';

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
});
