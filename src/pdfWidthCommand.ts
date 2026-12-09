import { EditorView, ViewPlugin } from '@codemirror/view';
import { App, Editor, MarkdownView, Notice, editorInfoField } from 'obsidian';
import { planPdfWidthEdit, resolvePdfWidthTarget } from './pdfWidthEditing';
import { PdfWidthPickerSession } from './pdfWidthModal';

/** Track editability through public CodeMirror APIs, without editor.cm/private fields. */
export class PdfWidthEditorRegistry {
  private readonly views = new WeakMap<Editor, EditorView>();
  readonly extension = ViewPlugin.define(view => {
    let editor: Editor | undefined;
    const sync = () => {
      const next = view.state.field(editorInfoField, false)?.editor;
      if (editor !== next && editor && this.views.get(editor) === view) this.views.delete(editor);
      editor = next;
      if (editor) this.views.set(editor, view);
    };
    sync();
    return {
      update: sync,
      destroy: () => { if (editor && this.views.get(editor) === view) this.views.delete(editor); },
    };
  });

  isEditable(editor: Editor): boolean {
    const view = this.views.get(editor);
    return !!view && view.dom.isConnected && !view.state.readOnly && view.state.facet(EditorView.editable);
  }
}

export function isCurrentPdfWidthEditor(
  app: App, editors: Pick<PdfWidthEditorRegistry, 'isEditable'>, editor: Editor, view: MarkdownView,
): boolean {
  return view instanceof MarkdownView && app.workspace.getActiveViewOfType(MarkdownView) === view
    && !!view.file && view.editor === editor && view.getMode() === 'source'
    && view.containerEl.isConnected && app.workspace.getLeavesOfType('markdown').includes(view.leaf)
    && editors.isEditable(editor);
}

export class PdfWidthCommand {
  private pending: PdfWidthPickerSession | null = null;
  private disposed = false;

  constructor(private readonly app: App, private readonly editors: Pick<PdfWidthEditorRegistry, 'isEditable'>) {}

  run(editor: Editor, view: MarkdownView): void {
    this.pending?.close();
    if (this.disposed || !this.isCurrent(editor, view)) return;
    const selections = editor.listSelections();
    if (selections.length !== 1) return;
    const { anchor, head } = selections[0];
    if (anchor.line !== head.line || anchor.ch !== head.ch) return;
    const source = editor.getValue();
    const cursor = editor.posToOffset(head);
    const result = resolvePdfWidthTarget(source, cursor);
    if (result.kind === 'protected-alias') {
      new Notice('This PDF embed has a text alias or unsupported size. Edit the alias manually to enable width editing.');
      return;
    }
    if (result.kind !== 'target') return;
    const { target } = result;
    const file = view.file;
    const session = new PdfWidthPickerSession(this.app, target.alias, width => {
      if (this.disposed || !this.isCurrent(editor, view) || view.file !== file
        || editor.getValue() !== source
        || editor.getRange(editor.offsetToPos(target.start), editor.offsetToPos(target.end)) !== target.original) {
        new Notice('The note or editor changed. Run the command again to retry.');
        return;
      }
      const edit = planPdfWidthEdit(target, width);
      if (!edit) return;
      const from = editor.offsetToPos(edit.from);
      const to = editor.offsetToPos(edit.to);
      // Keep the cursor before or within the changed suffix; all preceding offsets stay valid.
      const position = editor.offsetToPos(Math.min(cursor, edit.from));
      editor.transaction({ changes: [{ from, to, text: edit.text }], selection: { from: position } }, 'pdf-resize');
    }, () => { if (this.pending === session) this.pending = null; });
    this.pending = session;
    session.open();
  }

  dispose(): void {
    this.disposed = true;
    this.pending?.close();
    this.pending = null;
  }

  private isCurrent(editor: Editor, view: MarkdownView): boolean {
    return isCurrentPdfWidthEditor(this.app, this.editors, editor, view);
  }
}
