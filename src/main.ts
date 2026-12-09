import {
  MarkdownView,
  Notice,
  MarkdownPostProcessorContext,
  MarkdownRenderChild,
  Plugin,
} from 'obsidian';

import { pdfResizeLivePreviewExtension } from './livePreview';
import {
  claimPdfResizeRoot,
  clearPdfEmbedSize,
  findPdfEmbeds,
  parsePdfWidthsFromMarkdown,
  releasePdfResizeRoot,
  resizePdfEmbeds,
} from './pdfResize';
import { PdfWidthCommand, PdfWidthEditorRegistry } from './pdfWidthCommand';
import { PdfWidthBatchCommand } from './pdfWidthBatchCommand';
import { PdfWidthSuggest } from './pdfWidthSuggest';
import { prioritizePdfWidthSuggest } from './pdfWidthSuggestPriority';
import type { PdfSize } from './pdfSize';
import { ResizeObservation } from './resizeObservation';

export class PdfResizeRenderChild extends MarkdownRenderChild {
  private readonly observer: MutationObserver | null;
  private readonly resizeObserver: ResizeObserver | null;
  private readonly resizeObservation: ResizeObservation;
  private readonly resizeOwner = {};
  private active = false;
  private resizedElements: HTMLElement[] = [];
  private frameId: number | null = null;

  constructor(
    containerEl: HTMLElement,
    private readonly sourceWidths: ReadonlyArray<PdfSize | null>,
  ) {
    super(containerEl);
    const window = containerEl.ownerDocument.defaultView;
    const MutationObserverClass = window?.MutationObserver;
    const ResizeObserverClass = window?.ResizeObserver;
    this.observer = MutationObserverClass
      ? new MutationObserverClass(() => this.scheduleApply())
      : null;
    this.resizeObserver = ResizeObserverClass
      ? new ResizeObserverClass(() => this.scheduleApply())
      : null;
    this.resizeObservation = new ResizeObservation(
      this.resizeObserver,
      containerEl,
    );
  }

  onload(): void {
    this.active = true;
    claimPdfResizeRoot(this.containerEl, this.resizeOwner);
    this.observer?.observe(this.containerEl, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['src', 'data-src', 'alt', 'data-alt', 'width'],
    });
    this.scheduleApply();
  }

  onunload(): void {
    this.active = false;
    this.observer?.disconnect();
    this.resizeObserver?.disconnect();
    this.resizeObservation.clear();
    const window = this.containerEl.ownerDocument.defaultView;
    if (window && this.frameId !== null) {
      window.cancelAnimationFrame(this.frameId);
    }
    this.frameId = null;
    for (const element of this.resizedElements) {
      clearPdfEmbedSize(element, this.resizeOwner);
    }
    this.resizedElements = [];
    releasePdfResizeRoot(this.containerEl, this.resizeOwner);
  }

  private scheduleApply(): void {
    if (!this.active || this.frameId !== null) {
      return;
    }

    const window = this.containerEl.ownerDocument.defaultView;
    if (!window) {
      this.applySize();
      return;
    }

    this.frameId = window.requestAnimationFrame(() => {
      this.frameId = null;
      if (this.active) {
        this.applySize();
      }
    });
  }

  private applySize(): void {
    this.resizeObservation.sync(findPdfEmbeds(this.containerEl));
    const nextElements = resizePdfEmbeds(
      this.containerEl,
      this.sourceWidths,
      this.resizeOwner,
    );
    const nextSet = new Set(nextElements);
    for (const element of this.resizedElements) {
      if (!nextSet.has(element)) {
        clearPdfEmbedSize(element, this.resizeOwner);
      }
    }
    this.resizedElements = nextElements;
  }

}

export default class PdfResizePlugin extends Plugin {
  onload(): void {
    const editors = new PdfWidthEditorRegistry();
    const widthCommand = new PdfWidthCommand(this.app, editors);
    this.registerEditorExtension(editors.extension);
    this.register(() => widthCommand.dispose());
    const widthSuggest = new PdfWidthSuggest(this.app, editors);
    this.registerEditorSuggest(widthSuggest);
    this.register(() => widthSuggest.dispose());
    if (!prioritizePdfWidthSuggest(this.app, widthSuggest)) {
      widthSuggest.dispose();
      new Notice('Inline PDF widths are unavailable in this Obsidian version. Use the change PDF width command instead.');
    }
    this.addCommand({
      id: 'change-pdf-width',
      name: 'Change PDF width',
      callback: () => {
        const view = this.app.workspace.getActiveViewOfType(MarkdownView);
        if (!view || view.getMode() !== 'source') {
          new Notice('Open a Markdown note in editing mode, then place the cursor inside a PDF embed.');
          return;
        }
        widthCommand.run(view.editor, view);
      },
    });
    const batchCommand = new PdfWidthBatchCommand(this.app, editors);
    this.register(() => batchCommand.dispose());
    this.addCommand({
      id: 'normalize-pdf-widths',
      name: 'Normalize PDF widths in current note',
      callback: () => {
        const view = this.app.workspace.getActiveViewOfType(MarkdownView);
        if (!view || view.getMode() !== 'source') {
          new Notice('Open an editable Markdown note in editing mode to normalize PDF widths.');
          return;
        }
        batchCommand.run(view.editor, view);
      },
    });
    this.registerEditorExtension(pdfResizeLivePreviewExtension);
    this.registerMarkdownPostProcessor(
      (element: HTMLElement, context: MarkdownPostProcessorContext) => {
        const section = context.getSectionInfo(element);
        const sourceWidths = section ? parsePdfWidthsFromMarkdown(section.text) : [];
        context.addChild(new PdfResizeRenderChild(element, sourceWidths));
      },
    );
  }
}
