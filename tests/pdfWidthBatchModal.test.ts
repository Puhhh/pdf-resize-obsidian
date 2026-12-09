import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { App } from 'obsidian';
import { dialogs } from './helpers/obsidian';
import type { PdfWidthBatchPlan } from '../src/pdfWidthBatch';
import { PdfWidthBatchModal } from '../src/pdfWidthBatchModal';

function setup(source = '![[P.pdf]] ![[P.pdf|720]] ![[P.pdf|500]] ![[P.pdf|Title]]') {
  const callback = vi.fn<(plan: PdfWidthBatchPlan) => void>();
  const ended = vi.fn();
  const modal = new PdfWidthBatchModal({} as App, source, callback, ended);
  modal.open();
  const root = modal.contentEl;
  const input = root.querySelector('input')!;
  const mode = root.querySelector('select')!;
  const form = root.querySelector('form')!;
  const apply = root.querySelector<HTMLButtonElement>('[type=submit]')!;
  const submit = () => form.dispatchEvent(new Event('submit', { cancelable: true }));
  const width = (token: string) => { input.value = token; input.dispatchEvent(new Event('input')); };
  const scope = (value: string) => { mode.value = value; mode.dispatchEvent(new Event('change')); };
  const click = (text: string) => {
    const button = Array.from(root.querySelectorAll('button')).find(b => b.textContent === text);
    if (!button) throw new Error(`Missing button ${text}`);
    button.click();
  };
  return { modal, callback, ended, root, input, mode, form, apply, submit, width, scope, click };
}
beforeEach(() => { dialogs.length = 0; });

describe('batch preview', () => {
  it('starts with 500px and all mode, requires explicit Apply, and returns displayed edits once', () => {
    const h = setup();
    expect(h.input.value).toBe('500');
    expect(h.mode.value).toBe('all');
    expect(h.root.querySelector('[role=status]')!.textContent).toContain('2 changes; 1 unchanged; 1 skipped');
    expect(h.root.querySelectorAll('.pdf-resize-batch-row')).toHaveLength(4);
    expect(h.callback).not.toHaveBeenCalled();
    h.submit(); h.submit();
    expect(h.callback).toHaveBeenCalledTimes(1);
    expect(h.callback.mock.calls[0][0].edits).toHaveLength(2);
    expect(h.ended).toHaveBeenCalledTimes(1);
    expect(dialogs[0].opened).toBe(false);
  });
  it('updates width, modes, units and counts without editing', () => {
    const h = setup();
    h.click('320 px');
    expect(h.input.value).toBe('320');
    expect(h.root.querySelector('[role=status]')!.textContent).toContain('3 changes');
    h.width('75%'); h.scope('missing');
    expect(h.root.querySelector('[role=status]')!.textContent).toContain('75%');
    expect(h.root.querySelector('[role=status]')!.textContent).toContain('1 changes; 0 unchanged; 3 skipped');
    expect(h.callback).not.toHaveBeenCalled();
    h.submit();
    expect(h.callback.mock.calls[0][0]).toMatchObject({ width: { unit: 'percent', value: 75 }, mode: 'missing' });
    expect(h.callback.mock.calls[0][0].edits).toHaveLength(1);
  });
  it.each(['99', '4097', ' 500', '500px', '0%', '101%', '50000', '<img>'])('invalidates the previous valid plan for %s', invalid => {
    const h = setup();
    h.width(invalid);
    expect(h.apply.disabled).toBe(true);
    expect(h.input.getAttribute('aria-invalid')).toBe('true');
    expect(h.root.querySelectorAll('.pdf-resize-batch-row')).toHaveLength(0);
    h.submit();
    expect(h.callback).not.toHaveBeenCalled();
    h.width('100%');
    expect(h.apply.disabled).toBe(false);
    h.submit();
    expect(h.callback.mock.calls[0][0].width).toEqual({ unit: 'percent', value: 100 });
  });
  it('requires review if controls change without an input event', () => {
    const h = setup(); h.input.value = '720'; h.submit();
    expect(h.callback).not.toHaveBeenCalled();
    expect(h.root.querySelector('[role=status]')!.textContent).toContain('720 px');
    h.submit();
    expect(h.callback.mock.calls[0][0].width.value).toBe(720);
  });
  it.each(['', '`![[P.pdf]]`', '![[P.pdf|500]]', '![[P.pdf|]]'])('disables empty and no-change plans: %s', source => {
    const h = setup(source);
    expect(h.apply.disabled).toBe(true);
    h.submit();
    expect(h.callback).not.toHaveBeenCalled();
    expect(h.root.querySelector('[role=status]')!.textContent).toMatch(/No eligible|Nothing to change/);
  });
  it('paginates all rows while keeping full-plan totals and ignores stale navigation', () => {
    const h = setup(Array.from({ length: 121 }, (_, i) => `![[P${i}.pdf]]`).join('\n'));
    expect(h.root.querySelector('[role=status]')!.textContent).toContain('121 changes');
    expect(h.root.querySelectorAll('.pdf-resize-batch-row')).toHaveLength(50);
    expect(h.root.textContent).toContain('Page 1 of 3');
    const oldNext = Array.from(h.root.querySelectorAll('button')).find(b => b.textContent === 'Next')!;
    h.click('Next');
    expect(h.root.textContent).toContain('Line 51, occurrence 51');
    expect(h.root.textContent).toContain('Page 2 of 3');
    oldNext.dispatchEvent(new Event('click')); // Must not advance a newer page.
    expect(h.root.textContent).toContain('Page 2 of 3');
    h.click('Next');
    expect(h.root.querySelectorAll('.pdf-resize-batch-row')).toHaveLength(21);
    expect(h.root.textContent).toContain('Line 121, occurrence 121');
    h.click('Previous'); h.width('75%');
    expect(h.root.textContent).toContain('Page 1 of 3');
    h.submit();
    expect(h.callback.mock.calls[0][0].edits).toHaveLength(121);
  });
  it('displays note-derived names and aliases as plain text', () => {
    const h = setup('![[<img src=x onerror=alert(1)>.pdf]] ![[P.pdf|<a href=x>title</a>]]');
    expect(h.root.textContent).toContain('<img src=x');
    expect(h.root.textContent).toContain('<a href=x>');
    expect(h.root.querySelectorAll('img, a, script')).toHaveLength(0);
  });
  it.each(['cancel', 'close'])('invalidates retained handlers on %s and never reopens', reason => {
    const h = setup();
    if (reason === 'cancel') h.click('Cancel'); else h.modal.close();
    h.submit(); h.width('720'); h.modal.open(); h.submit();
    expect(h.callback).not.toHaveBeenCalled();
    expect(h.ended).toHaveBeenCalledTimes(1);
    expect(h.root.children).toHaveLength(0);
  });
});
