import { App, Editor, MarkdownView, Notice } from 'obsidian';
import { validatePdfWidthBatchPlan } from './pdfWidthBatch';
import { PdfWidthBatchModal } from './pdfWidthBatchModal';
import { isCurrentPdfWidthEditor, type PdfWidthEditorRegistry } from './pdfWidthCommand';

export class PdfWidthBatchCommand {
  private pending: PdfWidthBatchModal | null = null;
  private disposed = false;

  constructor(private readonly app: App, private readonly editors: Pick<PdfWidthEditorRegistry, 'isEditable'>) {}

  run(editor: Editor, view: MarkdownView): void {
    this.pending?.close();
    if (this.disposed) return;
    if (!isCurrentPdfWidthEditor(this.app, this.editors, editor, view)) {
      new Notice('Open an editable Markdown note in editing mode to normalize PDF widths.');
      return;
    }
    const source = editor.getValue();
    const file = view.file;
    const session = new PdfWidthBatchModal(this.app, source, plan => {
      if (this.disposed || !isCurrentPdfWidthEditor(this.app, this.editors, editor, view)
        || view.file !== file || editor.getValue() !== source || !validatePdfWidthBatchPlan(source, plan)
        || plan.rows.some(({ target }) => editor.getRange(editor.offsetToPos(target.start), editor.offsetToPos(target.end)) !== target.original)) {
        new Notice('The note or editor changed. Run the command again to retry.');
        return;
      }
      if (!plan.edits.length) return;
      const changes = plan.edits.map(edit => ({
        from: editor.offsetToPos(edit.from), to: editor.offsetToPos(edit.to), text: edit.text,
      }));
      // All coordinates refer to the unchanged snapshot. Let the host map selections.
      // One synchronous transaction keeps the complete batch in the editor's history.
      editor.transaction({ changes }, 'pdf-resize-batch');
    }, () => { if (this.pending === session) this.pending = null; });
    this.pending = session;
    session.open();
  }

  dispose(): void {
    this.disposed = true;
    this.pending?.close();
    this.pending = null;
  }
}
