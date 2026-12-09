import { App, Editor, EditorPosition, EditorSuggest, EditorSuggestContext, EditorSuggestTriggerInfo, MarkdownView, Notice, TFile } from 'obsidian';
import { PdfWidthEditorRegistry } from './pdfWidthCommand';
import { PdfWidthCompletion, resolvePdfWidthCompletion } from './pdfWidthEditing';
import { PdfWidthPickerSession } from './pdfWidthModal';
import { formatPdfSize } from './pdfSize';

type WidthSuggestion = { width: number; label: string; custom?: never } | { custom: true; label: string; width?: never };
interface PendingCompletion {
  editor: Editor;
  file: TFile;
  view: MarkdownView;
  source: string;
  cursor: EditorPosition;
  target: PdfWidthCompletion;
  items: WidthSuggestion[];
}
interface DismissedLine { editor: Editor; file: TFile; line: number; text: string; widthStart: number }
const PRESETS = [
  { width: 320, label: '320 px — Compact' },
  { width: 500, label: '500 px — Normal' },
  { width: 720, label: '720 px — Wide' },
];

export class PdfWidthSuggest extends EditorSuggest<WidthSuggestion> {
  private pending: PendingCompletion | null = null;
  private dismissed: DismissedLine | null = null;
  private disposed = false;
  private customSession: PdfWidthPickerSession | null = null;

  constructor(app: App, private readonly editors: Pick<PdfWidthEditorRegistry, 'isEditable'>) {
    super(app);
    this.setInstructions([{ command: '↑↓', purpose: 'Choose width' }, { command: '↵', purpose: 'Insert' }, { command: 'esc', purpose: 'Dismiss' }]);
  }

  onTrigger(cursor: EditorPosition, editor: Editor, file: TFile | null): EditorSuggestTriggerInfo | null {
    this.pending = null;
    this.customSession?.close();
    if (this.disposed || !file) return null;
    const line = editor.getLine(cursor.line);
    // Avoid reading/parsing the whole document for unrelated keypresses.
    if (!/!\[\[[^[\]\r\n|]{1,4096}\|[0-9]{0,4}$/.test(line.slice(0, cursor.ch))) return null;
    if (this.dismissed?.editor === editor && this.dismissed.file === file
      && this.dismissed.line === cursor.line && this.dismissed.text === line
      && this.dismissed.widthStart === line.lastIndexOf('|', cursor.ch - 1) + 1) return null;
    this.dismissed = null;
    const view = this.app.workspace.getActiveViewOfType(MarkdownView);
    if (!view || view.file !== file || !this.isCurrent(view, editor) || !this.hasCursor(editor, cursor)) return null;
    const source = editor.getValue();
    const target = resolvePdfWidthCompletion(source, editor.posToOffset(cursor));
    if (!target) return null;
    // Fresh item objects bind even a retained click callback to this exact context.
    const items: WidthSuggestion[] = PRESETS.filter(item => String(item.width).startsWith(target.query)).map(item => ({ ...item }));
    items.push({ custom: true, label: 'Custom width…' });
    this.pending = { editor, file, view, source, cursor: { ...cursor }, target, items };
    return { start: editor.offsetToPos(target.widthStart), end: { ...cursor }, query: target.query };
  }

  getSuggestions(context: EditorSuggestContext): WidthSuggestion[] {
    const pending = this.pending;
    return pending && context.editor === pending.editor && context.file === pending.file
      && context.start.line === pending.cursor.line && context.start.ch === pending.editor.offsetToPos(pending.target.widthStart).ch
      && context.end.line === pending.cursor.line && context.end.ch === pending.cursor.ch
      && context.query === pending.target.query ? pending.items : [];
  }

  renderSuggestion(item: WidthSuggestion, el: HTMLElement): void {
    el.setText(item.label);
  }

  selectSuggestion(item: WidthSuggestion, _event: MouseEvent | KeyboardEvent): void {
    const pending = this.pending;
    if (!pending || this.disposed || !pending.items.includes(item)) return;
    const { editor, file, view, source, cursor, target } = pending;
    if (!this.context || this.context.editor !== editor || this.context.file !== file
      || view.file !== file || !this.isCurrent(view, editor) || !this.hasCursor(editor, cursor)
      || editor.getValue() !== source) {
      this.close();
      return;
    }
    this.close();
    if (item.custom) {
      const session = new PdfWidthPickerSession(this.app, null, size => {
        if (size === null || this.disposed) return;
        if (!this.isCompletionCurrent(pending)) {
          new Notice('The note, cursor, or editor changed. Choose custom width again to retry.');
          return;
        }
        this.applyWidth(pending, formatPdfSize(size));
      }, () => { if (this.customSession === session) this.customSession = null; });
      this.customSession?.close();
      this.customSession = session;
      session.openCustom(source.slice(target.widthStart, target.widthEnd));
      return;
    }
    this.applyWidth(pending, String(item.width));
  }

  private isCompletionCurrent(pending: PendingCompletion): boolean {
    const { editor, view, file, source, cursor, target } = pending;
    if (view.file !== file || !this.isCurrent(view, editor) || !this.hasCursor(editor, cursor)
      || editor.getValue() !== source) return false;
    const current = resolvePdfWidthCompletion(source, editor.posToOffset(cursor));
    return !!current && current.start === target.start && current.end === target.end
      && current.widthStart === target.widthStart && current.widthEnd === target.widthEnd;
  }

  private applyWidth(pending: PendingCompletion, width: string): void {
    const { editor, source, target } = pending;
    const current = source.slice(target.widthStart, target.widthEnd);
    const from = editor.offsetToPos(target.widthStart);
    const to = editor.offsetToPos(target.widthEnd);
    const after = { line: from.line, ch: from.ch + width.length };
    const line = editor.getLine(from.line);
    const finalLine = line.slice(0, from.ch) + width + line.slice(to.ch);
    // Suppress immediate reopening caused by our own transaction, but allow typing.
    this.dismissed = { editor, file: pending.file, line: from.line, text: finalLine, widthStart: from.ch };
    if (current === width) return;
    editor.transaction({ changes: [{ from, to, text: width }], selection: { from: after } }, 'pdf-resize');
  }

  close(): void {
    if (this.pending) {
      const { editor, file, cursor, target } = this.pending;
      this.dismissed = { editor, file, line: cursor.line, text: editor.getLine(cursor.line), widthStart: editor.offsetToPos(target.widthStart).ch };
    }
    this.pending = null;
    this.context = null;
    super.close();
  }

  dispose(): void {
    this.disposed = true;
    this.customSession?.close();
    this.close();
    this.dismissed = null;
  }

  private hasCursor(editor: Editor, cursor: EditorPosition): boolean {
    const selections = editor.listSelections();
    return selections.length === 1 && selections[0].head.line === cursor.line && selections[0].head.ch === cursor.ch
      && selections[0].anchor.line === cursor.line && selections[0].anchor.ch === cursor.ch;
  }

  private isCurrent(view: MarkdownView, editor: Editor): boolean {
    return this.app.workspace.getActiveViewOfType(MarkdownView) === view && view.editor === editor
      && view.getMode() === 'source' && view.containerEl.isConnected
      && this.app.workspace.getLeavesOfType('markdown').includes(view.leaf) && this.editors.isEditable(editor);
  }
}
