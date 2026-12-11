import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RichImageUpload, RichTextEditor } from '../../../../shared/components/rich-text-editor/rich-text-editor';
import { BlobUrlService } from '../../../../shared/services/blob-url.service';
import { WorldbuildService } from '../../services/worldbuild.service';

/**
 * Editor de documentos longos do worldbuild: imagem do documento (a do token dele no mapa), título
 * e texto rico (RichTextEditor), com imagens guardadas como arquivos do mundo.
 * Salva automaticamente a cada alteração (o serviço agrupa as gravações).
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'app-document-editor',
  imports: [MatIconModule, MatTooltipModule, RichTextEditor],
  templateUrl: './document-editor.html',
  host: { class: 'flex h-full flex-col' },
})
export class DocumentEditor {
  private readonly service = inject(WorldbuildService);
  private readonly blobs = inject(BlobUrlService);

  readonly itemId = input.required<string>();
  /** Só leitura (jogador na mesa): sem barra de formatação, sem editar texto, título nem imagem. */
  readonly readonly = input(false);
  readonly item = computed(() => this.service.byId().get(this.itemId()));
  /** URL da imagem do documento (null sem imagem ou enquanto carrega). */
  readonly cover = computed(() => this.blobs.url(this.item()?.blobId));
  /** Imagens no texto: guardadas como arquivos do mundo (o editor insere pelo id). */
  readonly uploadImage: RichImageUpload = (file) => this.service.storeBlob(file).catch(() => null);

  save(content: string): void {
    if (!this.readonly()) this.service.update(this.itemId(), { content });
  }

  rename(value: string): void {
    if (!this.readonly()) this.service.rename(this.itemId(), value);
  }

  // --- Imagem do documento ---------------------------------------------------

  /** Imagem escolhida: troca a do documento (o arquivo anterior é apagado). */
  pickCover(input: HTMLInputElement): void {
    const file = input.files?.[0];
    input.value = '';
    if (!this.readonly() && file?.type.startsWith('image/')) void this.service.setImage(this.itemId(), file);
  }

  clearCover(): void {
    if (!this.readonly()) this.service.clearImage(this.itemId());
  }
}
