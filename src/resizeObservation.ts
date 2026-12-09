import { getPdfContainingBlock } from './pdfLayout';

export class ResizeObservation {
  private observedElements = new Set<HTMLElement>();

  constructor(
    private readonly observer: ResizeObserver | null,
    private readonly root: HTMLElement,
  ) {
    this.observer?.observe(root);
  }

  sync(elements: ReadonlyArray<HTMLElement>): void {
    if (!this.observer) {
      return;
    }

    const nextElements = new Set(elements);
    for (const element of elements) {
      const block = getPdfContainingBlock(element);
      if (block) nextElements.add(block);
    }
    // The root stays observed independently of changing embed/block targets.
    nextElements.delete(this.root);
    for (const element of this.observedElements) {
      if (!nextElements.has(element)) {
        this.observer.unobserve(element);
      }
    }
    for (const element of nextElements) {
      if (!this.observedElements.has(element)) {
        this.observer.observe(element);
      }
    }
    this.observedElements = nextElements;
  }

  clear(): void {
    for (const element of this.observedElements) this.observer?.unobserve(element);
    this.observedElements.clear();
  }
}
