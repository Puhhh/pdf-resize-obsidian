import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { App, Command, Editor, EditorPosition, EditorSelection, EditorTransaction, MarkdownView as NativeView } from 'obsidian';
import type { MockWidthAction } from './helpers/obsidian';
import { dialogs, MarkdownView, notices, SuggestModal } from './helpers/obsidian';
import { PdfWidthCommand } from '../src/pdfWidthCommand';

function setup(source = '![[Paper.pdf#page=3&height=400|500]]', cursor = 5) {
  let value = source;
  const posToOffset = (pos: EditorPosition) => {
    const lines = value.split('\n');
    return lines.slice(0, pos.line).reduce((sum, line) => sum + line.length + 1, 0) + pos.ch;
  };
  const offsetToPos = (offset: number) => {
    const before = value.slice(0, offset).split('\n');
    return { line: before.length - 1, ch: before[before.length - 1].length };
  };
  let selections: EditorSelection[] = [{ anchor: offsetToPos(cursor), head: offsetToPos(cursor) }];
  const transaction = vi.fn((tx: EditorTransaction, _origin?: string) => {
    const edit = tx.changes![0];
    value = value.slice(0, posToOffset(edit.from)) + edit.text + value.slice(posToOffset(edit.to!));
  });
  const editor = {
    getValue: () => value,
    getRange: (from: EditorPosition, to: EditorPosition) => value.slice(posToOffset(from), posToOffset(to)),
    posToOffset, offsetToPos,
    listSelections: () => selections,
    transaction,
  } as unknown as Editor;
  const containerEl = document.createElement('div');
  document.body.appendChild(containerEl);
  const view = Object.assign(new MarkdownView(), {
    editor, file: { path: 'note.md' }, getMode: () => 'source', containerEl, leaf: {},
  }) as unknown as NativeView;
  const workspace = {
    getActiveViewOfType: vi.fn(() => view),
    getLeavesOfType: vi.fn(() => [view.leaf]),
  };
  const registry = { isEditable: vi.fn(() => true) };
  const app = { workspace } as unknown as App;
  const command = new PdfWidthCommand(app, registry);
  return {
    command, editor, view, workspace, registry, transaction,
    setSource: (text: string) => { value = text; },
    setSelections: (next: EditorSelection[]) => { selections = next; },
  };
}
function choose(label: string) {
  const dialog = dialogs[dialogs.length - 1];
  if (!(dialog instanceof SuggestModal)) throw new Error('Expected picker');
  const action = (dialog as SuggestModal<MockWidthAction>).getSuggestions('').find(a => a.label.includes(label));
  if (!action) throw new Error('Missing action');
  dialog.selectSuggestion(action, new Event('click'));
}
beforeEach(() => { dialogs.length = 0; notices.length = 0; document.body.replaceChildren(); });

describe('PDF width editor command', () => {
  it('opens the picker for the active editable PDF occurrence', () => {
    const { command, editor, view, transaction } = setup();
    command.run(editor, view);
    expect(dialogs).toHaveLength(1);
    expect(transaction).not.toHaveBeenCalled();
  });
  it.each(['outside', '![[Note.md]]', '`![[Paper.pdf]]`'])('does not open for %s', source => {
    const { command, editor, view, transaction } = setup(source, 5);
    command.run(editor, view);
    expect(dialogs).toHaveLength(0);
    expect(transaction).not.toHaveBeenCalled();
  });
  it('refuses descriptive aliases with an explanation', () => {
    const { command, editor, view, transaction } = setup('![[Paper.pdf|<img src=x>]]');
    command.run(editor, view);
    expect(dialogs).toHaveLength(0);
    expect(notices[0]).toContain('Edit the alias manually');
    expect(notices[0]).not.toContain('<img');
    expect(transaction).not.toHaveBeenCalled();
  });
  it.each(['selection', 'multiple', 'reading', 'readonly', 'inactive', 'detached'])('ignores %s contexts', context => {
    const h = setup();
    if (context === 'selection') h.setSelections([{ anchor: { line: 0, ch: 1 }, head: { line: 0, ch: 5 } }]);
    if (context === 'multiple') h.setSelections(Array.from({ length: 2 }, () => ({ anchor: { line: 0, ch: 5 }, head: { line: 0, ch: 5 } })));
    if (context === 'reading') h.view.getMode = () => 'preview';
    if (context === 'readonly') h.registry.isEditable.mockReturnValue(false);
    if (context === 'inactive') h.workspace.getActiveViewOfType.mockReturnValue(null as unknown as NativeView);
    if (context === 'detached') h.view.containerEl.remove();
    h.command.run(h.editor, h.view);
    expect(dialogs).toHaveLength(0);
    expect(h.transaction).not.toHaveBeenCalled();
  });
});

describe('pending command origin checks', () => {
  it.each(['document', 'file', 'editor', 'active-view', 'closed', 'mode', 'readonly', 'detached'])('aborts after %s changes', context => {
    const h = setup();
    const original = h.editor.getValue();
    h.command.run(h.editor, h.view);
    if (context === 'document') h.setSource(`Synced text\n${original}`);
    if (context === 'file') h.view.file = { path: 'other.md' } as NativeView['file'];
    if (context === 'editor') h.view.editor = {} as Editor;
    if (context === 'active-view') h.workspace.getActiveViewOfType.mockReturnValue(null as unknown as NativeView);
    if (context === 'closed') h.workspace.getLeavesOfType.mockReturnValue([]);
    if (context === 'mode') h.view.getMode = () => 'preview';
    if (context === 'readonly') h.registry.isEditable.mockReturnValue(false);
    if (context === 'detached') h.view.containerEl.remove();
    choose('720');
    expect(h.transaction).not.toHaveBeenCalled();
    expect(notices[0]).toContain('again to retry');
    expect(h.editor.getValue()).toBe(context === 'document' ? `Synced text\n${original}` : original);
  });
  it('treats a same-length external replacement as stale', () => {
    const h = setup();
    h.command.run(h.editor, h.view);
    const changed = h.editor.getValue().replace('Paper', 'Other');
    h.setSource(changed);
    choose('320');
    expect(h.editor.getValue()).toBe(changed);
    expect(h.transaction).not.toHaveBeenCalled();
  });
  it('cancels a pending operation on dispose and never reopens', () => {
    const h = setup();
    h.command.run(h.editor, h.view);
    const old = dialogs[0] as SuggestModal<unknown>;
    const action = old.getSuggestions('720')[0];
    h.command.dispose();
    old.onChooseSuggestion(action, new Event('click'));
    h.command.run(h.editor, h.view);
    expect(h.transaction).not.toHaveBeenCalled();
    expect(dialogs).toHaveLength(1);
    expect(old.opened).toBe(false);
  });
});

describe('atomic suffix edits', () => {
  it.each([
    ['320', '![[Paper.pdf#page=3&height=400|320]]'],
    ['720', '![[Paper.pdf#page=3&height=400|720]]'],
    ['Reset', '![[Paper.pdf#page=3&height=400]]'],
  ])('applies %s in one editor transaction', (choice, expected) => {
    const h = setup();
    h.command.run(h.editor, h.view);
    choose(choice);
    expect(h.editor.getValue()).toBe(expected);
    expect(h.transaction).toHaveBeenCalledTimes(1);
    expect(h.transaction.mock.calls[0][0].changes).toHaveLength(1);
    expect(h.transaction.mock.calls[0][1]).toBe('pdf-resize');
  });
  it('updates only the second of two identical embeds', () => {
    const embed = '![[Paper.pdf|500]]';
    const h = setup(`${embed} and ${embed}`, embed.length + 10);
    h.command.run(h.editor, h.view);
    choose('320');
    expect(h.editor.getValue()).toBe(`${embed} and ![[Paper.pdf|320]]`);
  });
  it.each(['same', 'reset-absent', 'cancel', 'invalid-custom'])('makes no transaction for %s', operation => {
    const h = setup(operation === 'reset-absent' ? '![[Paper.pdf]]' : undefined);
    const original = h.editor.getValue();
    h.command.run(h.editor, h.view);
    if (operation === 'same') choose('500');
    if (operation === 'reset-absent') choose('Reset');
    if (operation === 'cancel') dialogs[0].close();
    if (operation === 'invalid-custom') {
      choose('Custom');
      const custom = dialogs[dialogs.length - 1];
      custom.contentEl.querySelector('input')!.value = '4097';
      custom.contentEl.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    }
    expect(h.editor.getValue()).toBe(original);
    expect(h.transaction).not.toHaveBeenCalled();
  });
  it('applies custom input through the same captured context', () => {
    const h = setup();
    h.command.run(h.editor, h.view);
    choose('Custom');
    const custom = dialogs[dialogs.length - 1];
    custom.contentEl.querySelector('input')!.value = '640';
    custom.contentEl.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(h.editor.getValue()).toContain('|640]]');
    expect(h.transaction).toHaveBeenCalledTimes(1);
  });
});

describe('plugin command registration', () => {
  it('registers a global command, routes the active editor, and explains unsupported modes', async () => {
    const { default: PdfResizePlugin } = await import('../src/main');
    const h = setup();
    const addCommand = vi.fn<(command: Command) => void>();
    const register = vi.fn();
    const registerEditorExtension = vi.fn();
    const suggests: object[] = [];
    Object.assign(h.workspace, { editorSuggest: {
      suggests, addSuggest: vi.fn(), removeSuggest: vi.fn(),
    } });
    const registerEditorSuggest = vi.fn((suggest: object) => { suggests.push(suggest); });
    const plugin = Object.assign(Object.create(PdfResizePlugin.prototype) as InstanceType<typeof PdfResizePlugin>, {
      app: { workspace: h.workspace }, addCommand, register, registerEditorExtension,
      registerMarkdownPostProcessor: vi.fn(), registerEditorSuggest,
    });
    plugin.onload();
    expect(addCommand).toHaveBeenCalledTimes(2);
    // Check the user-facing contract without invoking a mocked host editor.
    const command = addCommand.mock.calls[0][0];
    expect(command).toMatchObject({ id: 'change-pdf-width', name: 'Change PDF width' });
    expect(command).not.toHaveProperty('hotkeys');
    expect(command).not.toHaveProperty('editorCallback');
    expect(command).not.toHaveProperty('checkCallback');
    const run = vi.spyOn(PdfWidthCommand.prototype, 'run').mockImplementation(() => {});
    try {
      command.callback?.();
      expect(run).toHaveBeenCalledExactlyOnceWith(h.editor, h.view);
      run.mockClear();
      h.view.getMode = () => 'preview';
      command.callback?.();
      expect(run).not.toHaveBeenCalled();
      expect(notices[0]).toContain('editing mode');
      h.workspace.getActiveViewOfType.mockReturnValue(null as unknown as NativeView);
      command.callback?.();
      expect(run).not.toHaveBeenCalled();
      expect(notices).toHaveLength(2);
      expect(dialogs).toHaveLength(0);
      expect(h.transaction).not.toHaveBeenCalled();
    } finally {
      run.mockRestore();
    }
    expect(registerEditorExtension).toHaveBeenCalledTimes(2);
    expect(registerEditorSuggest).toHaveBeenCalledTimes(1);
    expect(register).toHaveBeenCalledTimes(3);
  });
});

it('disables inline completion with one notice on an unsupported host while retaining the command', async () => {
  const { default: PdfResizePlugin } = await import('../src/main');
  const { PdfWidthSuggest } = await import('../src/pdfWidthSuggest');
  const h = setup();
  const registerEditorSuggest = vi.fn<(suggest: InstanceType<typeof PdfWidthSuggest>) => void>();
  const addCommand = vi.fn();
  const plugin = Object.assign(Object.create(PdfResizePlugin.prototype) as InstanceType<typeof PdfResizePlugin>, {
    app: { workspace: h.workspace }, addCommand, register: vi.fn(), registerEditorExtension: vi.fn(),
    registerMarkdownPostProcessor: vi.fn(), registerEditorSuggest,
  });
  plugin.onload();
  const suggest = registerEditorSuggest.mock.calls[0][0];
  expect(suggest.onTrigger({ line: 0, ch: 5 }, h.editor, h.view.file)).toBeNull();
  expect(notices).toHaveLength(1);
  expect(notices[0]).toContain('unavailable');
  expect(addCommand).toHaveBeenCalledTimes(2);
});

function submitCustom(value: string) {
  choose('Custom');
  const custom = dialogs[dialogs.length - 1];
  custom.contentEl.querySelector('input')!.value = value;
  custom.contentEl.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
}

describe('percentage command flow', () => {
  it.each(['1%', '75%', '100%'])('sets %s in one atomic suffix transaction', value => {
    const h = setup(); h.command.run(h.editor, h.view); submitCustom(value);
    expect(h.editor.getValue()).toBe(`![[Paper.pdf#page=3&height=400|${value}]]`);
    expect(h.transaction).toHaveBeenCalledTimes(1);
    expect(h.transaction.mock.calls[0][0].changes).toHaveLength(1);
    expect(h.transaction.mock.calls[0][1]).toBe('pdf-resize');
  });
  it.each(['Reset', '720', 'same'])('handles %s for an existing percentage', choice => {
    const h = setup('![[Paper.pdf#page=3|75%]]');
    h.command.run(h.editor, h.view);
    if (choice === 'same') submitCustom('75%'); else choose(choice);
    expect(h.editor.getValue()).toBe(choice === 'Reset' ? '![[Paper.pdf#page=3]]' : choice === '720' ? '![[Paper.pdf#page=3|720]]' : '![[Paper.pdf#page=3|75%]]');
    expect(h.transaction).toHaveBeenCalledTimes(choice === 'same' ? 0 : 1);
  });
  it.each(['document', 'file', 'unload'])('rejects pending percentage after %s changes', condition => {
    const h = setup('![[Paper.pdf|75%]]'); h.command.run(h.editor, h.view);
    choose('Custom');
    const custom = dialogs[dialogs.length - 1];
    const form = custom.contentEl.querySelector('form')!;
    custom.contentEl.querySelector('input')!.value = '50%';
    if (condition === 'document') h.setSource('![[Other.pdf|75%]]');
    if (condition === 'file') h.view.file = { path: 'other.md' } as NativeView['file'];
    if (condition === 'unload') h.command.dispose();
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(h.transaction).not.toHaveBeenCalled();
  });
});
