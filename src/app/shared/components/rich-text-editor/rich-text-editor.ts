import { afterNextRender, ChangeDetectionStrategy, Component, DestroyRef, effect, ElementRef, inject, input, output, signal, untracked, viewChild } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Editor } from '@tiptap/core';
import TextAlign from '@tiptap/extension-text-align';
import { CharacterCount, Placeholder } from '@tiptap/extensions';
import StarterKit from '@tiptap/starter-kit';
import { BlobUrlService } from '../../services/blob-url.service';
import { RichImage } from './rich-image';

/** Guarda uma imagem do texto e devolve o id do arquivo (null se não deu). */
export type RichImageUpload = (file: File) => Promise<string | null>;

/** Botão da barra de formatação. */
interface ToolbarButton {
  icon: string;
  label: string;
  run: (e: Editor) => void;
  isActive?: (e: Editor) => boolean;
}

/**
 * Editor de texto rico (Tiptap) com barra de formatação: títulos, negrito,
 * listas, citação, alinhamento… e imagens (`RichImage`: botão, colar ou arrastar; só com
 * `uploadImage`, que guarda o arquivo e devolve o id). As imagens são lidas pelo `BlobUrlService`
 * da página.
 *
 * Usado pelos documentos do worldbuild e pelas anotações da ficha de personagem.
 * Editável, `content` é lido só ao criar o editor; para trocar de documento, recrie o
 * componente (ex.: `@for` com `track` pelo id). Só leitura (`editable` false), o texto
 * acompanha cada `content` novo. Cada edição emite `contentChange`
 * com o HTML. O conteúdo projetado (ex.: campo de título) fica acima do texto.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-rich-text-editor',
  imports: [MatIconModule, MatTooltipModule],
  templateUrl: './rich-text-editor.html',
  host: { class: 'flex min-h-0 flex-col' },
})
export class RichTextEditor {
  /** HTML inicial. */
  readonly content = input('');
  readonly placeholder = input('Comece a escrever…');
  /** false = só leitura: sem barra de formatação e sem edição. */
  readonly editable = input(true);
  /** true = a página é uma folha de pergaminho (documentos); false = texto sobre o couro (anotações). */
  readonly paper = input(false);
  /**
   * Guarda uma imagem e devolve o id do arquivo (null se não deu). Sem ele, o editor não insere
   * imagens (as que já estão no texto continuam aparecendo).
   */
  readonly uploadImage = input<RichImageUpload | null>(null);
  /** HTML a cada alteração. */
  readonly contentChange = output<string>();

  private readonly host = viewChild.required<ElementRef<HTMLElement>>('editorHost');
  private editor?: Editor;
  /** Lê as imagens do texto pela página (mesa ou mundo); sem ele, as imagens ficam no quadro vazio. */
  private readonly blobUrls = inject(BlobUrlService, { optional: true });

  /** Imagens sendo enviadas (o botão espera). */
  readonly uploading = signal(false);

  /** Incrementado a cada transação para atualizar o estado dos botões. */
  readonly tick = signal(0);
  readonly words = signal(0);

  // --- Barra de formatação (grupos separados por divisória) -----------------
  readonly toolbar: ToolbarButton[][] = [
    [
      { icon: 'undo', label: 'Desfazer (Ctrl+Z)', run: (e) => e.chain().focus().undo().run() },
      { icon: 'redo', label: 'Refazer (Ctrl+Y)', run: (e) => e.chain().focus().redo().run() },
    ],
    [1, 2, 3].map((level) => ({
      icon: `format_h${level}`,
      label: `Título ${level}`,
      run: (e: Editor) => e.chain().focus().toggleHeading({ level: level as 1 | 2 | 3 }).run(),
      isActive: (e: Editor) => e.isActive('heading', { level }),
    })),
    [
      { icon: 'format_bold', label: 'Negrito (Ctrl+B)', run: (e) => e.chain().focus().toggleBold().run(), isActive: (e) => e.isActive('bold') },
      { icon: 'format_italic', label: 'Itálico (Ctrl+I)', run: (e) => e.chain().focus().toggleItalic().run(), isActive: (e) => e.isActive('italic') },
      { icon: 'format_underlined', label: 'Sublinhado (Ctrl+U)', run: (e) => e.chain().focus().toggleUnderline().run(), isActive: (e) => e.isActive('underline') },
      { icon: 'strikethrough_s', label: 'Tachado', run: (e) => e.chain().focus().toggleStrike().run(), isActive: (e) => e.isActive('strike') },
    ],
    [
      { icon: 'format_list_bulleted', label: 'Lista', run: (e) => e.chain().focus().toggleBulletList().run(), isActive: (e) => e.isActive('bulletList') },
      { icon: 'format_list_numbered', label: 'Lista numerada', run: (e) => e.chain().focus().toggleOrderedList().run(), isActive: (e) => e.isActive('orderedList') },
      { icon: 'format_quote', label: 'Citação', run: (e) => e.chain().focus().toggleBlockquote().run(), isActive: (e) => e.isActive('blockquote') },
      { icon: 'horizontal_rule', label: 'Divisória', run: (e) => e.chain().focus().setHorizontalRule().run() },
    ],
    (['left', 'center', 'right', 'justify'] as const).map((align) => ({
      icon: `format_align_${align}`,
      label: { left: 'Alinhar à esquerda', center: 'Centralizar', right: 'Alinhar à direita', justify: 'Justificar' }[align],
      run: (e: Editor) => e.chain().focus().setTextAlign(align).run(),
      isActive: (e: Editor) => e.isActive({ textAlign: align }),
    })),
  ];

  constructor() {
    // O editor precisa do elemento já renderizado no DOM
    afterNextRender(() => this.initEditor());
    inject(DestroyRef).onDestroy(() => this.editor?.destroy());
    // Troca de modo com o editor aberto (ex.: mestre virou jogador na mesa)
    effect(() => {
      const editable = this.editable();
      this.editor?.setEditable(editable);
    });
    // Só leitura: acompanha o texto novo (ex.: o mestre escrevendo, visto na visão do streamer).
    // Editando, não: trocar o conteúdo moveria o cursor de quem escreve.
    effect(() => {
      const content = this.content();
      const editor = this.editor;
      if (!editor || untracked(this.editable) || editor.getHTML() === content) return;
      editor.commands.setContent(content, { emitUpdate: false });
      this.updateWordCount();
    });
  }

  /** Executa um botão da barra. */
  exec(button: ToolbarButton): void {
    if (this.editor) button.run(this.editor);
  }

  /** Estado "ativo" do botão (depende de tick para reavaliar). */
  isActive(button: ToolbarButton): boolean {
    this.tick();
    return !!(this.editor && button.isActive?.(this.editor));
  }

  // --- Imagens ---------------------------------------------------------------

  /** Imagens escolhidas no botão: entram onde está o cursor. */
  async onImagesPicked(input: HTMLInputElement): Promise<void> {
    const files = Array.from(input.files ?? []);
    input.value = '';
    await this.insertImages(files);
  }

  /** Só os arquivos de imagem de uma lista (colar/arrastar trazem de tudo). */
  private imagesOf(list: FileList | null | undefined): File[] {
    return Array.from(list ?? []).filter((f) => f.type.startsWith('image/'));
  }

  /**
   * Guarda cada imagem (`uploadImage`) e a insere no texto, na posição `at` ou no cursor, na ordem
   * em que vieram. Imagem que não foi guardada (tipo recusado, cota) fica de fora.
   */
  private async insertImages(files: File[], at?: number): Promise<void> {
    const upload = this.uploadImage();
    if (!files.length || !upload || !this.editor || this.uploading()) return;
    this.uploading.set(true);
    try {
      const ids: string[] = [];
      for (const file of files) {
        const id = await upload(file);
        if (id) ids.push(id);
      }
      const editor = this.editor;
      if (!ids.length || editor.isDestroyed) return;
      const nodes = ids.map((blobId) => ({ type: RichImage.name, attrs: { blobId } }));
      const chain = editor.chain().focus();
      (at === undefined ? chain.insertContent(nodes) : chain.insertContentAt(at, nodes)).run();
    } finally {
      this.uploading.set(false);
    }
  }

  // --- Internos ------------------------------------------------------------

  private initEditor(): void {
    const blobUrls = this.blobUrls;
    this.editor = new Editor({
      element: this.host().nativeElement,
      content: untracked(this.content),
      editable: untracked(this.editable),
      extensions: [
        StarterKit,
        TextAlign.configure({ types: ['heading', 'paragraph'] }),
        Placeholder.configure({ placeholder: untracked(this.placeholder) }),
        CharacterCount,
        RichImage.configure({ resolve: (blobId) => blobUrls?.load(blobId) ?? Promise.resolve(null) }),
      ],
      editorProps: {
        attributes: { class: 'prose-editor' },
        // Colar ou arrastar arquivos de imagem: guarda e insere (texto e HTML seguem o normal)
        handlePaste: (_view, event) => {
          const images = this.imagesOf(event.clipboardData?.files);
          if (!images.length || !this.uploadImage() || !this.editable()) return false;
          void this.insertImages(images);
          return true;
        },
        handleDrop: (view, event) => {
          const images = this.imagesOf(event.dataTransfer?.files);
          if (!images.length || !this.uploadImage() || !this.editable()) return false;
          event.preventDefault();
          const at = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
          void this.insertImages(images, at);
          return true;
        },
      },
      onTransaction: () => this.tick.update((n) => n + 1),
      onUpdate: ({ editor }) => {
        this.contentChange.emit(editor.getHTML());
        this.updateWordCount();
      },
    });
    this.updateWordCount();
  }

  private updateWordCount(): void {
    this.words.set(this.editor?.storage.characterCount.words() ?? 0);
  }
}
