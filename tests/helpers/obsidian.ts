import { vi } from 'vitest';
import { StateField } from '@codemirror/state';

// Model only the public dialog/DOM surface used by the plugin, without a desktop client.
Object.defineProperties(HTMLElement.prototype, {
  createEl: { configurable: true, value(this: HTMLElement, tag: string, options: Record<string, unknown> = {}) {
    const el = document.createElement(tag);
    if (typeof options.text === 'string') el.textContent = options.text;
    if (typeof options.type === 'string') el.setAttribute('type', options.type);
    for (const [key, value] of Object.entries((options.attr ?? {}) as Record<string, string>)) el.setAttribute(key, value);
    this.appendChild(el);
    return el;
  } },
  createDiv: { configurable: true, value(this: HTMLElement) {
    const el = document.createElement('div');
    this.appendChild(el);
    return el;
  } },
  empty: { configurable: true, value(this: HTMLElement) { this.replaceChildren(); } },
  setText: { configurable: true, value(this: HTMLElement, text: string) { this.textContent = text; } },
});

export const dialogs: Modal[] = [];
export const notices: string[] = [];
export class Modal {
  contentEl = document.createElement('div');
  titleEl = document.createElement('h2');
  opened = false;
  constructor(public app: unknown) {}
  open(): void { this.opened = true; dialogs.push(this); this.onOpen(); }
  close(): void { this.opened = false; this.onClose(); }
  onOpen(): void {}
  onClose(): void {}
  setTitle(title: string): this { this.titleEl.textContent = title; return this; }
}
export class SuggestModal<T> extends Modal {
  placeholder = '';
  setPlaceholder(value: string): void { this.placeholder = value; }
  getSuggestions(_query: string): T[] { return []; }
  renderSuggestion(_item: T, _el: HTMLElement): void {}
  onChooseSuggestion(_item: T, _event: Event): void {}
  selectSuggestion(item: T, event: Event): void { this.close(); this.onChooseSuggestion(item, event); }
}
export class Notice {
  constructor(message: string) { notices.push(message); }
}
export class MarkdownView {}
export const Plugin = vi.fn();
export class MarkdownRenderChild { constructor(public containerEl: HTMLElement) {} }

export const editorInfoField = StateField.define<{ editor?: unknown } | null>({ create: () => null, update: value => value });

export type MockWidthAction = { label: string; width: import('../../src/pdfSize').PdfSize | null } | { label: string; custom: true };

export class EditorSuggest<T> {
  context: unknown = null;
  constructor(public app: unknown) {}
  setInstructions(_instructions: unknown[]): void {}
  close(): void { this.context = null; }
  getSuggestions(_context: unknown): T[] { return []; }
}

export class TFile { path = ''; }
