/** Find layout outside the PDF viewer, skipping inline wrappers. */
export function getPdfContainingBlock(element: HTMLElement): HTMLElement | null {
  const window = element.ownerDocument.defaultView;
  if (!window) return null;
  for (let parent = element.parentElement; parent; parent = parent.parentElement) {
    const display = window.getComputedStyle(parent).display;
    if (['block', 'flow-root', 'flex', 'grid', 'list-item', 'table-cell'].includes(display)) return parent;
  }
  return null;
}

export function getPdfAvailableWidth(block: HTMLElement | null): number | null {
  if (!block) return null;
  const style = block.ownerDocument.defaultView?.getComputedStyle(block);
  if (!style || style.display === 'none') return null;
  const width = block.clientWidth - (Number.parseFloat(style.paddingLeft) || 0) - (Number.parseFloat(style.paddingRight) || 0);
  return Number.isFinite(width) && width > 0 ? width : null;
}
