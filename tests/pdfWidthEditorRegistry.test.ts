import { EditorState, StateEffect } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import type { Editor } from 'obsidian';
import { describe, expect, it } from 'vitest';
import { editorInfoField } from './helpers/obsidian';
import { PdfWidthEditorRegistry } from '../src/pdfWidthCommand';

describe('live CodeMirror editability registry', () => {
  it.each(['editable', 'readonly', 'noneditable', 'destroyed'])('tracks %s state using the registered extension', mode => {
    const registry = new PdfWidthEditorRegistry();
    const editor = {} as Editor;
    const info = editorInfoField.init(() => ({ editor }));
    const parent = document.createElement('div');
    document.body.appendChild(parent);
    const view = new EditorView({ parent, state: EditorState.create({
      doc: '![[Paper.pdf]]',
      extensions: [info, registry.extension, EditorState.readOnly.of(mode === 'readonly'), EditorView.editable.of(mode !== 'noneditable')],
    }) });
    if (mode === 'destroyed') view.destroy();
    expect(registry.isEditable(editor)).toBe(mode === 'editable');
    view.destroy();
    parent.remove();
    expect(registry.isEditable(editor)).toBe(false);
  });
  it('rechecks readOnly after the picker could have opened', () => {
    const registry = new PdfWidthEditorRegistry();
    const editor = {} as Editor;
    const parent = document.createElement('div');
    document.body.appendChild(parent);
    const view = new EditorView({ parent, state: EditorState.create({
      extensions: [editorInfoField.init(() => ({ editor })), registry.extension],
    }) });
    expect(registry.isEditable(editor)).toBe(true);
    view.dispatch({ effects: StateEffect.appendConfig.of(EditorState.readOnly.of(true)) });
    expect(registry.isEditable(editor)).toBe(false);
    view.destroy();
    parent.remove();
  });
});
