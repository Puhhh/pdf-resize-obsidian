import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EditorState, EditorSelection } from '@codemirror/state';
import type { App, Command, Editor, EditorPosition, EditorTransaction, MarkdownView as NativeView } from 'obsidian';
import { dialogs, MarkdownView, notices } from './helpers/obsidian';
import { PdfWidthBatchCommand } from '../src/pdfWidthBatchCommand';

const SOURCE = 'Before ![[P.pdf#page=3&selection=1,2,3,4]] ![[P.pdf|720]]\n![[P.pdf|500]] ![[P.pdf|Title]] after';
function setup(source = SOURCE) {
  let state = EditorState.create({ doc: source });
  const posToOffset = (pos: EditorPosition) => state.doc.line(pos.line + 1).from + pos.ch;
  const offsetToPos = (offset: number) => {
    const line = state.doc.lineAt(offset);
    return { line: line.number - 1, ch: offset - line.from };
  };
  const transaction = vi.fn((tx: EditorTransaction, _origin?: string) => {
    // Use real CodeMirror changes and mapping; Obsidian's adapter is not modelled here.
    const changes = tx.changes!.map(c => ({ from: posToOffset(c.from), to: posToOffset(c.to ?? c.from), insert: c.text }));
    state = state.update({ changes }).state;
  });
  const getRange = vi.fn((from: EditorPosition, to: EditorPosition) => state.doc.sliceString(posToOffset(from), posToOffset(to)));
  const editor = {
    getValue: () => state.doc.toString(), getRange, posToOffset, offsetToPos, transaction,
  } as unknown as Editor;
  const containerEl = document.createElement('div'); document.body.appendChild(containerEl);
  const view = Object.assign(new MarkdownView(), {
    editor, file: { path: 'note.md' }, getMode: () => 'source', containerEl, leaf: {},
  }) as unknown as NativeView;
  const workspace = { getActiveViewOfType: vi.fn(() => view), getLeavesOfType: vi.fn(() => [view.leaf]) };
  const registry = { isEditable: vi.fn(() => true) };
  const app = { workspace } as unknown as App;
  const command = new PdfWidthBatchCommand(app, registry);
  const modal = () => dialogs[dialogs.length - 1];
  const submit = () => modal().contentEl.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
  return {
    app, command, editor, view, workspace, registry, transaction, getRange, modal, submit,
    getState: () => state,
    setState: (next: EditorState) => { state = next; },
    setSource: (text: string) => { state = EditorState.create({ doc: text }); },
  };
}
beforeEach(() => { dialogs.length = 0; notices.length = 0; document.body.replaceChildren(); });

describe('batch command and editor context', () => {
  it('applies the complete displayed plan in one original-coordinate transaction and maps selection', () => {
    const h = setup();
    const before = h.getState().update({ selection: EditorSelection.cursor(SOURCE.length) }).state;
    h.setState(before);
    h.command.run(h.editor, h.view);
    expect(h.transaction).not.toHaveBeenCalled();
    h.submit();
    const expected = 'Before ![[P.pdf#page=3&selection=1,2,3,4|500]] ![[P.pdf|500]]\n![[P.pdf|500]] ![[P.pdf|Title]] after';
    expect(h.editor.getValue()).toBe(expected);
    expect(h.transaction).toHaveBeenCalledTimes(1);
    expect(h.transaction.mock.calls[0][0].changes).toHaveLength(2);
    expect(h.transaction.mock.calls[0][1]).toBe('pdf-resize-batch');
    expect(h.getState().selection.main.head).toBe(expected.length);
    // Real ChangeSet inversion establishes reversibility, not native history grouping.
    const changes = before.changes(h.transaction.mock.calls[0][0].changes!.map(c => ({
      from: before.doc.line(c.from.line + 1).from + c.from.ch,
      to: before.doc.line(c.to!.line + 1).from + c.to!.ch, insert: c.text,
    })));
    const undo = h.getState().update({ changes: changes.invert(before.doc) }).state;
    expect(undo.doc.toString()).toBe(SOURCE);
    expect(undo.update({ changes }).state.doc.toString()).toBe(expected);
  });
  it('processes the whole note with a selection or multiple cursors', () => {
    const h = setup();
    h.setState(EditorState.create({ doc: SOURCE, selection: EditorSelection.create([
      EditorSelection.range(0, 3), EditorSelection.cursor(SOURCE.length),
    ]), extensions: EditorState.allowMultipleSelections.of(true) }));
    h.command.run(h.editor, h.view); h.submit();
    expect(h.transaction.mock.calls[0][0].changes).toHaveLength(2);
    expect(h.getState().selection.ranges).toHaveLength(2);
  });
  it.each(['source', 'same-length', 'file', 'editor', 'active', 'closed', 'mode', 'readonly', 'detached', 'range'])('aborts the whole batch after %s changes', context => {
    const h = setup(); h.command.run(h.editor, h.view);
    if (context === 'source') h.setSource(SOURCE + ' more');
    if (context === 'same-length') h.setSource(SOURCE.replace('Before', 'Change'));
    if (context === 'file') h.view.file = { path: 'other.md' } as NativeView['file'];
    if (context === 'editor') h.view.editor = {} as Editor;
    if (context === 'active') h.workspace.getActiveViewOfType.mockReturnValue(null as unknown as NativeView);
    if (context === 'closed') h.workspace.getLeavesOfType.mockReturnValue([]);
    if (context === 'mode') h.view.getMode = () => 'preview';
    if (context === 'readonly') h.registry.isEditable.mockReturnValue(false);
    if (context === 'detached') h.view.containerEl.remove();
    if (context === 'range') h.getRange.mockReturnValue('different');
    const before = h.editor.getValue(); h.submit();
    expect(h.transaction).not.toHaveBeenCalled();
    expect(h.editor.getValue()).toBe(before);
    expect(notices[0]).toContain('again to retry');
  });
  it.each(['cancel', 'unload', 'replacement'])('ignores retained handlers after %s', operation => {
    const h = setup(); h.command.run(h.editor, h.view);
    const form = h.modal().contentEl.querySelector('form')!;
    if (operation === 'cancel') h.modal().close();
    if (operation === 'unload') h.command.dispose();
    if (operation === 'replacement') h.command.run(h.editor, h.view);
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(h.transaction).not.toHaveBeenCalled();
    if (operation === 'replacement') { h.submit(); expect(h.transaction).toHaveBeenCalledTimes(1); }
    if (operation === 'unload') { h.command.run(h.editor, h.view); expect(dialogs).toHaveLength(1); }
  });
  it.each(['', '![[P.pdf|500]]', '`![[P.pdf]]`'])('creates no transaction for no-op source %s', source => {
    const h = setup(source); h.command.run(h.editor, h.view); h.submit();
    expect(h.transaction).not.toHaveBeenCalled();
  });
  it.each(['mode', 'readonly', 'inactive'])('shows guidance for unsupported initial %s', condition => {
    const h = setup();
    if (condition === 'mode') h.view.getMode = () => 'preview';
    if (condition === 'readonly') h.registry.isEditable.mockReturnValue(false);
    if (condition === 'inactive') h.workspace.getActiveViewOfType.mockReturnValue(null as unknown as NativeView);
    h.command.run(h.editor, h.view);
    expect(dialogs).toHaveLength(0);
    expect(notices[0]).toContain('editable Markdown');
    expect(h.transaction).not.toHaveBeenCalled();
  });
  it('applies only the latest custom percentage and mode shown in the preview', () => {
    const h = setup(); h.command.run(h.editor, h.view);
    const input = h.modal().contentEl.querySelector('input')!;
    input.value = '75%'; input.dispatchEvent(new Event('input'));
    const mode = h.modal().contentEl.querySelector('select')!;
    mode.value = 'missing'; mode.dispatchEvent(new Event('change'));
    h.submit();
    expect(h.editor.getValue()).toBe(SOURCE.replace('selection=1,2,3,4]]', 'selection=1,2,3,4|75%]]'));
    expect(h.transaction.mock.calls[0][0].changes).toHaveLength(1);
  });
});

it('registers a discoverable batch command and routes only editing views', async () => {
  const { default: PdfResizePlugin } = await import('../src/main');
  const h = setup();
  const addCommand = vi.fn<(command: Command) => void>();
  const register = vi.fn<(cleanup: () => void) => void>();
  const plugin = Object.assign(Object.create(PdfResizePlugin.prototype) as InstanceType<typeof PdfResizePlugin>, {
    app: h.app, addCommand, register, registerEditorExtension: vi.fn(),
    registerMarkdownPostProcessor: vi.fn(), registerEditorSuggest: vi.fn(),
  });
  plugin.onload();
  notices.length = 0;
  const command = addCommand.mock.calls.map(([command]) => command).find(c => c.id === 'normalize-pdf-widths')!;
  expect(command.name).toBe('Normalize PDF widths in current note');
  expect(command).not.toHaveProperty('checkCallback');
  expect(command).not.toHaveProperty('hotkeys');
  const run = vi.spyOn(PdfWidthBatchCommand.prototype, 'run').mockImplementation(() => {});
  const dispose = vi.spyOn(PdfWidthBatchCommand.prototype, 'dispose').mockImplementation(() => {});
  try {
    command.callback?.(); expect(run).toHaveBeenCalledExactlyOnceWith(h.editor, h.view);
    run.mockClear(); h.view.getMode = () => 'preview'; command.callback?.();
    h.workspace.getActiveViewOfType.mockReturnValue(null as unknown as NativeView); command.callback?.();
    expect(run).not.toHaveBeenCalled();
    expect(notices).toHaveLength(2);
    for (const [cleanup] of register.mock.calls) cleanup();
    expect(dispose).toHaveBeenCalledTimes(1);
  } finally { run.mockRestore(); dispose.mockRestore(); }
});
