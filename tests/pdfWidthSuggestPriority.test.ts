import type { App } from 'obsidian';
import { describe, expect, it, vi } from 'vitest';
import { prioritizePdfWidthSuggest } from '../src/pdfWidthSuggestPriority';

function provider() { return { onTrigger: () => null, getSuggestions: () => [] }; }
function host(suggests: unknown) {
  return { workspace: { editorSuggest: { suggests, addSuggest: vi.fn(), removeSuggest: vi.fn() } } } as unknown as App;
}

describe('isolated native suggestion priority compatibility', () => {
  it('moves only our registered instance, preserving array identity and every other order', () => {
    const core = provider();
    const other = provider();
    const own = provider();
    const later = provider();
    const list = [core, other, own, later];
    const original = list;
    expect(prioritizePdfWidthSuggest(host(list), own)).toBe(true);
    expect(list).toBe(original);
    expect(list).toEqual([own, core, other, later]);
    expect(prioritizePdfWidthSuggest(host(list), own)).toBe(true);
    expect(list).toEqual([own, core, other, later]);
    // Installed native public-registration cleanup removes by identity after reorder.
    list.splice(list.indexOf(own), 1);
    expect(list).toEqual([core, other, later]);
  });
  it('lets our narrow trigger win native first-positive arbitration, yielding other contexts', () => {
    const core = { onTrigger: () => 'core alias', getSuggestions: () => [] };
    const own = { onTrigger: (isPdf: boolean) => isPdf ? 'pdf sizes' : null, getSuggestions: () => [] };
    const list = [core, own];
    expect(prioritizePdfWidthSuggest(host(list), own)).toBe(true);
    const first = (isPdf: boolean) => {
      for (const item of list) {
        const result = item.onTrigger(isPdf);
        if (result) return result;
      }
      return null;
    };
    expect(first(true)).toBe('pdf sizes');
    expect(first(false)).toBe('core alias');
  });
  it.each(['missing', 'wrong', 'frozen', 'sealed', 'no-own', 'duplicate', 'length', 'index', 'accessor', 'sparse', 'unfamiliar'])('refuses %s registry without mutating any entries', shape => {
    const own = provider();
    const core = provider();
    const list = [core, own];
    let app = host(list);
    if (shape === 'missing') app = { workspace: {} } as unknown as App;
    if (shape === 'wrong') app = host({ 0: core, 1: own });
    if (shape === 'frozen') Object.freeze(list);
    if (shape === 'sealed') Object.seal(list);
    if (shape === 'no-own') app = host([core]);
    if (shape === 'duplicate') app = host([core, own, own]);
    if (shape === 'length') Object.defineProperty(list, 'length', { writable: false });
    if (shape === 'index') Object.defineProperty(list, '0', { writable: false });
    if (shape === 'accessor') Object.defineProperty(list, '0', { get: () => core });
    if (shape === 'sparse') Reflect.deleteProperty(list, '0');
    if (shape === 'unfamiliar') app = host([{}, own]);
    const before = list.slice();
    expect(prioritizePdfWidthSuggest(app, own)).toBe(false);
    expect(list).toEqual(before);
  });
});
