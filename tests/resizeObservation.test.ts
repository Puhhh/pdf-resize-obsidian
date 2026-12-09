import { describe, expect, it, vi } from 'vitest';

import { ResizeObservation } from '../src/resizeObservation';

describe('ResizeObservation', () => {
  it('keeps the layout root observed while embed targets change', () => {
    const observe = vi.fn();
    const unobserve = vi.fn();
    const observer = {
      observe,
      unobserve,
    } as unknown as ResizeObserver;
    const root = document.createElement('div');
    const first = document.createElement('div');
    const second = document.createElement('div');
    const observation = new ResizeObservation(observer, root);

    observation.sync([first]);
    observation.sync([second]);
    observation.sync([]);

    expect(observe.mock.calls).toEqual([[root], [first], [second]]);
    expect(unobserve.mock.calls).toEqual([[first], [second]]);
    expect(unobserve.mock.calls.some(([element]) => element === root)).toBe(false);
  });

  it('is a no-op when ResizeObserver is unavailable', () => {
    const observation = new ResizeObservation(
      null,
      document.createElement('div'),
    );

    expect(() => observation.sync([document.createElement('div')])).not.toThrow();
    expect(() => observation.clear()).not.toThrow();
  });
});

it('deduplicates containing blocks and keeps the root observed while targets move', () => {
  const observe = vi.fn(); const unobserve = vi.fn();
  const root = document.createElement('div');
  const block = document.createElement('div'); const other = document.createElement('div');
  const first = document.createElement('span'); const second = document.createElement('span');
  root.append(block, other); block.append(first, second);
  const observation = new ResizeObservation({ observe, unobserve } as unknown as ResizeObserver, root);
  observation.sync([first, second, root]);
  expect(observe.mock.calls.filter(([el]) => el === root)).toHaveLength(1);
  expect(observe.mock.calls.filter(([el]) => el === block)).toHaveLength(1);
  observation.sync([first, second]);
  expect(unobserve).not.toHaveBeenCalled();
  other.append(first, second);
  observation.sync([first, second]);
  expect(unobserve).toHaveBeenCalledWith(block);
  expect(observe).toHaveBeenCalledWith(other);
  observation.clear();
  expect(unobserve).toHaveBeenCalledWith(first);
  expect(unobserve).toHaveBeenCalledWith(other);
  expect(unobserve.mock.calls.some(([el]) => el === root)).toBe(false);
});
