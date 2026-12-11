import { Node } from '@tiptap/core';
import { RICH_TEXT_IMAGE_ATTR } from '../../../core/utils/blob-refs';

/** Opções do nó de imagem: quem transforma o id do arquivo numa URL que a página mostra. */
export interface RichImageOptions {
  /** URL da imagem (object URL) pelo id do arquivo; null se não existir ou não puder ser lida. */
  resolve: (blobId: string) => Promise<string | null>;
}

/**
 * Imagem no texto rico (documentos do Worldbuild e páginas de anotações das fichas).
 *
 * Guarda só o id do arquivo do servidor: no HTML, `<img data-blob-id="…">`, sem `src` (o servidor
 * limpa qualquer outro atributo e só entrega o arquivo a quem pode vê-lo). Na tela, a vista do nó
 * busca o arquivo pelo id (`resolve`) e mostra a imagem quando ele chega; sem arquivo, fica um
 * quadro discreto no lugar. É um bloco inteiro (atom): seleciona, arrasta e apaga como uma peça só.
 */
export const RichImage = Node.create<RichImageOptions>({
  name: 'richImage',
  group: 'block',
  atom: true,
  draggable: true,

  addOptions() {
    return { resolve: () => Promise.resolve(null) };
  },

  // --- Dados ---------------------------------------------------------------------------

  addAttributes() {
    return {
      blobId: {
        default: null,
        parseHTML: (element) => element.getAttribute(RICH_TEXT_IMAGE_ATTR),
        renderHTML: (attrs) => (attrs['blobId'] ? { [RICH_TEXT_IMAGE_ATTR]: attrs['blobId'] as string } : {}),
      },
    };
  },

  parseHTML() {
    // Só imagens do próprio app (com o id do arquivo); imagens coladas de fora não entram
    return [{ tag: `img[${RICH_TEXT_IMAGE_ATTR}]` }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['img', HTMLAttributes];
  },

  // --- Vista na tela ---------------------------------------------------------------------

  addNodeView() {
    return ({ node }) => {
      const dom = document.createElement('figure');
      dom.className = 'rich-image';
      const img = document.createElement('img');
      img.alt = '';
      img.draggable = false;
      dom.append(img);
      const blobId = node.attrs['blobId'] as string | null;
      let alive = true;
      if (blobId) {
        void this.options.resolve(blobId).then((url) => {
          if (!alive) return;
          if (url) img.src = url;
          else dom.classList.add('rich-image-missing');
        });
      } else {
        dom.classList.add('rich-image-missing');
      }
      return {
        dom,
        destroy: () => {
          alive = false;
        },
      };
    };
  },
});
