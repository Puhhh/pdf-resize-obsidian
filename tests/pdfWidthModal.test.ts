import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { App } from 'obsidian';
import type { MockWidthAction } from './helpers/obsidian';
import { dialogs, SuggestModal } from './helpers/obsidian';
import { PdfWidthPickerSession } from '../src/pdfWidthModal';

function picker(): SuggestModal<MockWidthAction> {
  const dialog = dialogs[dialogs.length - 1];
  if (!(dialog instanceof SuggestModal)) throw new Error('Expected picker');
  return dialog as SuggestModal<MockWidthAction>;
}
function choose(label: string) {
  const dialog = picker();
  const item = dialog.getSuggestions('').find(item => item.label.includes(label));
  if (!item) throw new Error('Missing action');
  dialog.selectSuggestion(item, new KeyboardEvent('keydown', { key: 'Enter' }));
}
function submit(value: string) {
  const dialog = dialogs[dialogs.length - 1];
  dialog.contentEl.querySelector('input')!.value = value;
  dialog.contentEl.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
  return dialog;
}

beforeEach(() => { dialogs.length = 0; });
describe('PDF width dialogs', () => {
  it.each([320, 500, 720])('returns preset %s exactly once', width => {
    const callback = vi.fn();
    const session = new PdfWidthPickerSession({} as App, null, callback);
    session.open();
    choose(String(width));
    expect(callback).toHaveBeenCalledExactlyOnceWith({ unit: 'px', value: width });
    expect(dialogs[0].opened).toBe(false);
  });
  it('returns reset', () => {
    const callback = vi.fn();
    new PdfWidthPickerSession({} as App, '500', callback).open();
    choose('Reset');
    expect(callback).toHaveBeenCalledExactlyOnceWith(null);
  });
  it('keeps the session alive across custom dialog handoff', () => {
    const callback = vi.fn();
    new PdfWidthPickerSession({} as App, null, callback).open();
    choose('Custom');
    expect(callback).not.toHaveBeenCalled();
    expect(dialogs[0].opened).toBe(false);
    const custom = submit('640');
    expect(callback).toHaveBeenCalledExactlyOnceWith({ unit: 'px', value: 640 });
    expect(custom.opened).toBe(false);
  });
  it('shows validation feedback without applying, then allows a corrected value', () => {
    const callback = vi.fn();
    new PdfWidthPickerSession({} as App, null, callback).open();
    choose('Custom');
    const custom = submit('99');
    expect(custom.opened).toBe(true);
    expect(custom.contentEl.querySelector('[role=alert]')!.textContent).toContain('100 through 4096');
    expect(callback).not.toHaveBeenCalled();
    submit('100');
    expect(callback).toHaveBeenCalledExactlyOnceWith({ unit: 'px', value: 100 });
  });
  it.each([false, true])('cancels the picker or custom dialog without applying (custom=%s)', custom => {
    const callback = vi.fn();
    new PdfWidthPickerSession({} as App, null, callback).open();
    if (custom) choose('Custom');
    // Escape in the host calls the public close lifecycle.
    dialogs[dialogs.length - 1].close();
    expect(callback).not.toHaveBeenCalled();
  });
  it('shows requested and effective widths for legacy small values', () => {
    new PdfWidthPickerSession({} as App, '10', vi.fn()).open();
    expect(picker().placeholder).toContain('10 px (renders at 100 px)');
  });
});

describe('dialog lifetime and safe output', () => {
  it('ignores callbacks retained from a cancelled session or plugin unload', () => {
    const callback = vi.fn();
    const onEnd = vi.fn();
    const session = new PdfWidthPickerSession({} as App, null, callback, onEnd);
    session.open();
    const old = picker();
    const action = old.getSuggestions('320')[0];
    session.close();
    old.onChooseSuggestion(action, new Event('click'));
    session.open();
    expect(callback).not.toHaveBeenCalled();
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(dialogs).toHaveLength(1);
  });
  it('ignores selections from a picker closed during custom handoff', () => {
    const callback = vi.fn();
    new PdfWidthPickerSession({} as App, null, callback).open();
    const old = picker();
    const action = old.getSuggestions('320')[0];
    choose('Custom');
    old.onChooseSuggestion(action, new Event('click'));
    expect(callback).not.toHaveBeenCalled();
    submit('720');
    expect(callback).toHaveBeenCalledExactlyOnceWith({ unit: 'px', value: 720 });
  });
  it('renders labels as text and creates no injected HTML', () => {
    new PdfWidthPickerSession({} as App, '<img src=x onerror=alert(1)>', vi.fn()).open();
    const dialog = picker();
    const el = document.createElement('div');
    dialog.renderSuggestion({ label: '<img src=x onerror=alert(1)>', width: { unit: 'px', value: 500 } }, el);
    expect(el.querySelector('img')).toBeNull();
    expect(el.textContent).toContain('<img');
    expect(dialog.contentEl.querySelector('img')).toBeNull();
  });
  it('invalidates a retained custom form handler after cancellation', () => {
    const callback = vi.fn();
    const session = new PdfWidthPickerSession({} as App, null, callback);
    session.open();
    choose('Custom');
    const custom = dialogs[dialogs.length - 1];
    const input = custom.contentEl.querySelector('input')!;
    const form = custom.contentEl.querySelector('form')!;
    input.value = '500';
    session.close();
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(callback).not.toHaveBeenCalled();
  });
});

it('keeps pasted input intact for validation instead of truncating to a valid prefix', () => {
  const callback = vi.fn();
  new PdfWidthPickerSession({} as App, null, callback).open();
  choose('Custom');
  const input = dialogs[dialogs.length - 1].contentEl.querySelector('input')!;
  expect(input.hasAttribute('maxlength')).toBe(false);
  submit('40960');
  expect(callback).not.toHaveBeenCalled();
  expect(input.value).toBe('40960');
});

it.each(['1%', '50%', '75%', '100%', '075%'])('accepts custom percentage %s and displays the current unit', token => {
  const callback = vi.fn();
  new PdfWidthPickerSession({} as App, '75%', callback).open();
  expect(picker().placeholder).toContain('Current: 75%');
  expect(picker().placeholder).not.toContain('75% px');
  choose('Custom'); submit(token);
  expect(callback).toHaveBeenCalledExactlyOnceWith({ unit: 'percent', value: Number(token.slice(0, -1)) });
});
it.each(['0%', '101%', '75.5%', '-75%', ' 75%', '75%;color:red', '1000%'])('rejects custom percentage %s without editing', token => {
  const callback = vi.fn();
  new PdfWidthPickerSession({} as App, null, callback).open();
  choose('Custom');
  const custom = submit(token);
  expect(custom.opened).toBe(true);
  expect(custom.contentEl.querySelector('[role=alert]')!.textContent).toContain('1% through 100%');
  expect(callback).not.toHaveBeenCalled();
});
