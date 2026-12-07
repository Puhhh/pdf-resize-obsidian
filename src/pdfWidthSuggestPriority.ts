import type { App } from 'obsidian';

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}

/**
 * Compatibility boundary: Obsidian's public registration appends after its core
 * wiki-link provider, which also claims numeric aliases. No public priority API
 * exists. Touch only our registered instance in the verified manager layout.
 */
export function prioritizePdfWidthSuggest(app: App, suggest: object): boolean {
  const workspace = app.workspace as unknown as Record<string, unknown>;
  const manager = workspace.editorSuggest;
  if (!record(manager) || typeof manager.addSuggest !== 'function' || typeof manager.removeSuggest !== 'function') return false;
  const descriptor = Object.getOwnPropertyDescriptor(manager, 'suggests');
  if (!descriptor || !('value' in descriptor)) return false;
  const list: unknown = descriptor.value;
  if (!Array.isArray(list)) return false;
  const entries: unknown[] = list;
  if (Object.isFrozen(entries) || Object.isSealed(entries)) return false;
  if (!Object.getOwnPropertyDescriptor(entries, 'length')?.writable) return false;
  for (let i = 0; i < entries.length; i++) {
    const item = Object.getOwnPropertyDescriptor(entries, String(i));
    if (!item || !('value' in item) || !item.writable) return false;
    const provider: unknown = item.value;
    if (!record(provider) || typeof provider.onTrigger !== 'function' || typeof provider.getSuggestions !== 'function') return false;
  }
  if (entries.filter(entry => entry === suggest).length !== 1) return false;
  const index = entries.indexOf(suggest);
  // All destination slots were verified writable data properties. Do not remove,
  // insert, resize, replace the array, or alter any other provider's relative order.
  for (let i = index; i > 0; i--) entries[i] = entries[i - 1];
  entries[0] = suggest;
  return true;
}
