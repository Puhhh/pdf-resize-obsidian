import { afterEach, describe, expect, it, vi } from 'vitest';
import type { EditorView, ViewUpdate } from '@codemirror/view';
import { PdfResizeRenderChild } from '../src/main';
import { PdfResizeLivePreviewView } from '../src/livePreview';

// Model the host lifecycle and deliver resize notifications only when final
// geometry changes. Native host rendering is a separate manual acceptance step.
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
describe.each(['reading', 'live'] as const)('%s lifecycle', mode => {
  it('coalesces updates, converges at stable geometry, and cleans up on removal/unload', () => {
    const frames = new Map<number, FrameRequestCallback>(); let frameId = 0;
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(cb => { frames.set(++frameId, cb); return frameId; });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(id => { frames.delete(id); });
    const observers: FakeResizeObserver[] = [];
    class FakeResizeObserver {
      targets = new Set<Element>();
      last = new Map<Element, string>();
      constructor(readonly callback: () => void) { observers.push(this); }
      observe(el: Element) { this.targets.add(el); }
      unobserve(el: Element) { this.targets.delete(el); }
      disconnect() { this.targets.clear(); }
      deliver() {
        let changed = false;
        for (const el of this.targets) {
          const box = `${(el as HTMLElement).clientWidth}:${(el as HTMLElement).offsetWidth}:${(el as HTMLElement).offsetHeight}`;
          if (this.last.get(el) !== box) { changed = true; this.last.set(el, box); }
        }
        if (changed) this.callback();
      }
    }
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    const root = document.createElement('div');
    const block = document.createElement('div');
    const pdf = document.createElement('span');
    pdf.className = 'internal-embed'; pdf.setAttribute('src', 'Guide.pdf'); pdf.setAttribute('alt', '75%');
    root.append(block); block.append(pdf);
    let available = 800; let live = true;
    Object.defineProperty(block, 'clientWidth', { get: () => available });
    Object.defineProperty(pdf, 'offsetWidth', { get: () => Number.parseFloat(pdf.style.getPropertyValue('--pdf-resize-width')) || available });
    Object.defineProperty(pdf, 'offsetHeight', { get: () => Number.parseFloat(pdf.style.getPropertyValue('--pdf-resize-height')) || 800 });
    const requestMeasure = vi.fn();
    const view = { dom: root, state: { field: () => live }, requestMeasure } as unknown as EditorView;
    const child = mode === 'reading' ? new PdfResizeRenderChild(root, []) : null;
    const preview = mode === 'live' ? new PdfResizeLivePreviewView(view) : null;
    child?.onload();
    const update = () => {
      if (preview) preview.update({ docChanged: true } as ViewUpdate);
      else observers[0].callback();
    };
    const settle = () => {
      let count = 0;
      do {
        for (const observer of observers) observer.deliver();
        const pending = [...frames.values()]; frames.clear(); pending.forEach(cb => cb(0));
        expect(++count).toBeLessThan(8);
      } while (frames.size || count < 3);
    };
    settle();
    expect(pdf.style.getPropertyValue('--pdf-resize-width')).toBe('600px');
    expect(pdf.style.getPropertyValue('--pdf-resize-height')).toBe('600px');
    available = 1200; settle();
    expect(pdf.style.getPropertyValue('--pdf-resize-width')).toBe('900px');
    update(); update(); expect(frames.size).toBe(1); settle();
    expect(frames.size).toBe(0);
    if (preview) {
      live = false; update(); settle();
      expect(pdf.style.cssText).toBe('');
      live = true; update(); settle();
      expect(pdf.style.getPropertyValue('--pdf-resize-width')).toBe('900px');
    }
    pdf.remove(); update(); settle();
    expect(pdf.style.cssText).toBe('');
    expect(observers[0].targets.has(pdf)).toBe(false);
    block.append(pdf); update(); settle();
    child?.onunload(); preview?.destroy();
    expect(pdf.style.cssText).toBe('');
    expect(observers[0].targets.size).toBe(0);
    expect(frames.size).toBe(0);
  });
});
