import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { App, Editor, EditorPosition, EditorSelection, EditorTransaction, MarkdownView as NativeView } from 'obsidian';
import { TFile } from 'obsidian';
import { dialogs, MarkdownView } from './helpers/obsidian';
import { PdfWidthSuggest } from '../src/pdfWidthSuggest';

function setup(initial = '![[Paper.pdf|]]', position = initial.indexOf('|') + 1) {
  let value = initial;
  const offsetToPos = (offset: number) => {
    const lines = value.slice(0, offset).split('\n');
    return { line: lines.length - 1, ch: lines[lines.length - 1].length };
  };
  const posToOffset = (pos: EditorPosition) => value.split('\n').slice(0, pos.line).reduce((sum, line) => sum + line.length + 1, 0) + pos.ch;
  let cursor = offsetToPos(position);
  let selections: EditorSelection[] | null = null;
  const transaction = vi.fn((tx: EditorTransaction, _origin?: string) => {
    const edit = tx.changes![0];
    value = value.slice(0, posToOffset(edit.from)) + edit.text + value.slice(posToOffset(edit.to!));
    cursor = tx.selection!.from;
  });
  const getValue = vi.fn(() => value);
  const editor = {
    getValue, getLine: (line: number) => value.split('\n')[line], posToOffset, offsetToPos,
    listSelections: () => selections ?? [{ anchor: cursor, head: cursor }], transaction,
  } as unknown as Editor;
  const file = new TFile();
  file.path = 'note.md';
  const containerEl = document.createElement('div');
  document.body.appendChild(containerEl);
  const view = Object.assign(new MarkdownView(), { editor, file, containerEl, leaf: {}, getMode: () => 'source' }) as unknown as NativeView;
  const workspace = { getActiveViewOfType: vi.fn(() => view), getLeavesOfType: vi.fn(() => [view.leaf]) };
  const registry = { isEditable: vi.fn(() => true) };
  const suggest = new PdfWidthSuggest({ workspace } as unknown as App, registry);
  const trigger = () => {
    const info = suggest.onTrigger(cursor, editor, file);
    suggest.context = info ? { ...info, editor, file } : null;
    return info && suggest.context ? suggest.getSuggestions(suggest.context) : [];
  };
  return {
    suggest, editor, file, view, workspace, registry, transaction, getValue, trigger,
    setSource: (source: string) => { value = source; },
    setCursor: (offset: number) => { cursor = offsetToPos(offset); },
    setSelections: (next: EditorSelection[]) => { selections = next; },
    cursor: () => cursor,
  };
}
const enter = () => new KeyboardEvent('keydown', { key: 'Enter' });
beforeEach(() => { dialogs.length = 0; document.body.replaceChildren(); });

describe('inline PDF width suggestions', () => {
  it('offers three presets without any edit while opening', () => {
    const h = setup();
    expect(h.trigger().filter(item => !item.custom).map(item => item.width)).toEqual([320, 500, 720]);
    expect(h.transaction).not.toHaveBeenCalled();
    expect(h.editor.getValue()).toBe('![[Paper.pdf|]]');
  });
  it.each([320, 500, 720])('inserts %s in one transaction on keyboard or click selection', width => {
    const h = setup();
    const item = h.trigger().find(item => item.width === width)!;
    h.suggest.selectSuggestion(item, width === 500 ? new MouseEvent('click') : enter());
    expect(h.editor.getValue()).toBe(`![[Paper.pdf|${width}]]`);
    expect(h.transaction).toHaveBeenCalledTimes(1);
    expect(h.trigger()).toEqual([]); // Do not reopen from the completion's own edit.
  });
  it('supports an unfinished embed without manufacturing closing brackets', () => {
    const h = setup('![[Paper.pdf|');
    const item = h.trigger()[0];
    h.suggest.selectSuggestion(item, enter());
    expect(h.editor.getValue()).toBe('![[Paper.pdf|320');
    expect(h.cursor().ch).toBe(h.editor.getValue().length);
  });
  it('filters a typed numeric prefix and replaces all numeric digits', () => {
    const h = setup('![[Paper.pdf|500]]', 14);
    const items = h.trigger();
    expect(items.filter(item => !item.custom).map(item => item.width)).toEqual([500]);
    h.suggest.selectSuggestion(items[0], enter());
    expect(h.editor.getValue()).toBe('![[Paper.pdf|500]]');
    expect(h.transaction).not.toHaveBeenCalled();
  });
  it('replaces only the selected occurrence preserving PDF parameters', () => {
    const first = '![[Paper.pdf|]]';
    const second = '![[Paper.pdf#page=3&height=400|]]';
    const source = `${first} and ${second} after`;
    const h = setup(source, source.lastIndexOf('|') + 1);
    h.suggest.selectSuggestion(h.trigger()[2], enter());
    expect(h.editor.getValue()).toBe(`${first} and ![[Paper.pdf#page=3&height=400|720]] after`);
  });
  it('Escape leaves the source intact and allows a manually typed arbitrary width', () => {
    const h = setup();
    const old = h.trigger()[0];
    h.suggest.close(); // Host Escape lifecycle.
    h.suggest.selectSuggestion(old, enter());
    expect(h.trigger()).toEqual([]);
    h.setSource('![[Paper.pdf|640]]');
    h.setCursor(16);
    expect(h.trigger().map(item => item.label)).toEqual(['Custom width…']);
    expect(h.editor.getValue()).toBe('![[Paper.pdf|640]]');
    expect(h.transaction).not.toHaveBeenCalled();
  });
  it.each(['text', '![[Note.md|]]', '![[Paper.pdf|5title]]', '`![[Paper.pdf|]]`', '```\n![[Paper.pdf|]]\n```'])('does not open for %s', source => {
    const h = setup(source, Math.max(0, source.indexOf('|') + 1));
    expect(h.trigger()).toEqual([]);
    expect(h.transaction).not.toHaveBeenCalled();
  });
  it('does not read the entire document on unrelated keypresses', () => {
    const h = setup('ordinary prose', 6);
    expect(h.trigger()).toEqual([]);
    expect(h.getValue).not.toHaveBeenCalled();
  });
});

describe('inline completion safety', () => {
  it.each(['document', 'file', 'view', 'editor', 'closed', 'readonly', 'reading', 'cursor', 'selection', 'unload', 'dismiss'])('aborts after %s changes', condition => {
    const h = setup();
    const item = h.trigger()[1];
    if (condition === 'document') h.setSource('![[Other.pdf|]]');
    if (condition === 'file') h.view.file = new TFile();
    if (condition === 'view') h.workspace.getActiveViewOfType.mockReturnValue(null as unknown as NativeView);
    if (condition === 'editor') h.view.editor = {} as Editor;
    if (condition === 'closed') h.workspace.getLeavesOfType.mockReturnValue([]);
    if (condition === 'readonly') h.registry.isEditable.mockReturnValue(false);
    if (condition === 'reading') h.view.getMode = () => 'preview';
    if (condition === 'cursor') h.setCursor(0);
    if (condition === 'selection') h.setSelections([{ anchor: { line: 0, ch: 0 }, head: h.cursor() }]);
    if (condition === 'unload') h.suggest.dispose();
    if (condition === 'dismiss') h.suggest.close();
    h.suggest.selectSuggestion(item, enter());
    expect(h.transaction).not.toHaveBeenCalled();
  });
  it('ignores a retained item after a new suggestion context replaces it', () => {
    const h = setup();
    const old = h.trigger()[1];
    h.trigger();
    h.suggest.selectSuggestion(old, enter());
    expect(h.transaction).not.toHaveBeenCalled();
  });
  it('does not reopen after unload', () => {
    const h = setup();
    h.suggest.dispose();
    expect(h.trigger()).toEqual([]);
  });
  it('renders labels as text', () => {
    const h = setup();
    const item = h.trigger()[0];
    const el = document.createElement('div');
    h.suggest.renderSuggestion({ ...item, label: '<img src=x>' }, el);
    expect(el.querySelector('img')).toBeNull();
    expect(el.textContent).toBe('<img src=x>');
  });
});

it('dismisses only the current occurrence, allowing another embed on the same line', () => {
  const source = '![[One.pdf|]] and ![[Two.pdf|]]';
  const h = setup(source);
  expect(h.trigger()).toHaveLength(4);
  h.suggest.close();
  h.setCursor(source.lastIndexOf('|') + 1);
  expect(h.trigger()).toHaveLength(4);
});

it.each([0, 1])('does not offer pixel suggestions at percent-sign offset %s', offset => {
  const source = '![[Paper.pdf|75%]]';
  const h = setup(source, source.indexOf('%') + offset);
  expect(h.trigger()).toEqual([]);
  expect(h.transaction).not.toHaveBeenCalled();
});
it('allows manual percentage typing and rejects an older retained pixel choice', () => {
  const h = setup('![[Paper.pdf|5]]', 14);
  const item = h.trigger()[0];
  h.setSource('![[Paper.pdf|50%]]'); h.setCursor(15);
  h.suggest.selectSuggestion(item, enter());
  expect(h.transaction).not.toHaveBeenCalled();
  expect(h.trigger()).toEqual([]);
  expect(h.editor.getValue()).toBe('![[Paper.pdf|50%]]');
});

function customDialog(h: ReturnType<typeof setup>) {
  const item = h.trigger().find(item => item.custom);
  if (!item) throw new Error('Missing custom action');
  h.suggest.selectSuggestion(item, enter());
  const modal = dialogs[dialogs.length - 1];
  const input = modal.contentEl.querySelector('input')!;
  const form = modal.contentEl.querySelector('form')!;
  return { modal, input, form, submit(value: string) {
    input.value = value; form.dispatchEvent(new Event('submit', { cancelable: true }));
  } };
}

describe('inline custom width', () => {
  it.each(['640', '75%', '1%', '100%'])('inserts custom %s without creating brackets in an unfinished embed', value => {
    const source = '![[Paper.pdf#page=3&height=400|';
    const h = setup(source);
    const dialog = customDialog(h);
    expect(h.editor.getValue()).toBe(source);
    expect(h.transaction).not.toHaveBeenCalled();
    dialog.submit(value);
    expect(h.editor.getValue()).toBe(source + value);
    expect(h.transaction).toHaveBeenCalledTimes(1);
    expect(h.transaction.mock.calls[0][0].changes).toHaveLength(1);
    expect(h.transaction.mock.calls[0][1]).toBe('pdf-resize');
    // A retained form handler cannot apply the value twice.
    dialog.submit('500');
    expect(h.transaction).toHaveBeenCalledTimes(1);
  });
  it('prefills the whole numeric suffix and replaces only the selected occurrence', () => {
    const source = '![[Paper.pdf|500]] and ![[Paper.pdf#page=3|640]] after';
    const h = setup(source, source.lastIndexOf('|') + 2);
    const dialog = customDialog(h);
    expect(dialog.input.value).toBe('640');
    dialog.submit('75%');
    expect(h.editor.getValue()).toBe('![[Paper.pdf|500]] and ![[Paper.pdf#page=3|75%]] after');
  });
  it('keeps Custom available when no pixel preset matches and avoids an identical edit', () => {
    const source = '![[Paper.pdf|640]]'; const h = setup(source, source.indexOf(']]'));
    expect(h.trigger().map(item => item.label)).toEqual(['Custom width…']);
    const dialog = customDialog(h); dialog.submit('640');
    expect(h.transaction).not.toHaveBeenCalled();
  });
  it('cancels without editing or reopening on the unchanged line', () => {
    const h = setup(); const dialog = customDialog(h);
    dialog.modal.close(); dialog.submit('75%');
    expect(h.transaction).not.toHaveBeenCalled(); expect(h.trigger()).toEqual([]);
  });
  it('keeps invalid input editable without a transaction', () => {
    const h = setup(); const dialog = customDialog(h);
    dialog.submit('101%'); expect(dialog.modal.opened).toBe(true);
    expect(h.transaction).not.toHaveBeenCalled();
    dialog.submit('75%'); expect(h.editor.getValue()).toBe('![[Paper.pdf|75%]]');
  });
  it.each(['document', 'file', 'view', 'editor', 'closed', 'readonly', 'reading', 'cursor', 'selection', 'unload'])('rejects custom confirmation after %s changes', condition => {
    const h = setup(); const dialog = customDialog(h);
    if (condition === 'document') h.setSource('![[Other.pdf|]]');
    if (condition === 'file') h.view.file = new TFile();
    if (condition === 'view') h.workspace.getActiveViewOfType.mockReturnValue(null as unknown as NativeView);
    if (condition === 'editor') h.view.editor = {} as Editor;
    if (condition === 'closed') h.workspace.getLeavesOfType.mockReturnValue([]);
    if (condition === 'readonly') h.registry.isEditable.mockReturnValue(false);
    if (condition === 'reading') h.view.getMode = () => 'preview';
    if (condition === 'cursor') h.setCursor(0);
    if (condition === 'selection') h.setSelections([{ anchor: { line: 0, ch: 0 }, head: h.cursor() }]);
    if (condition === 'unload') h.suggest.dispose();
    dialog.submit('75%'); expect(h.transaction).not.toHaveBeenCalled();
  });
  it('invalidates an old custom dialog when a new one opens', () => {
    const h = setup(); const old = customDialog(h);
    h.setSource('![[Other.pdf|]]');
    const next = customDialog(h);
    expect(old.modal.opened).toBe(false);
    old.submit('75%'); expect(h.transaction).not.toHaveBeenCalled();
    next.submit('640'); expect(h.editor.getValue()).toBe('![[Other.pdf|640]]');
  });
});
