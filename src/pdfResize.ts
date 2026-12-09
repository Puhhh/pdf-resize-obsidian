import { getPdfAvailableWidth, getPdfContainingBlock } from './pdfLayout';
import { MIN_PDF_WIDTH, parsePdfSize, type PdfSize } from './pdfSize';
export { MIN_PDF_WIDTH, MAX_PDF_WIDTH } from './pdfSize';

const PDF_EMBED_SELECTOR = '.internal-embed[src], .internal-embed[data-src]';
const PDF_PATH_PATTERN = /\.pdf(?:$|[?#])/i;
const WIKI_EMBED_PATTERN = /!\[\[([^\]\r\n]{1,4096})\]\]/g;
const RESIZED_CLASS = 'pdf-resize-embed';
const SCALE_PROPERTY = '--pdf-resize-scale';
const WIDTH_PROPERTY = '--pdf-resize-width';
const HEIGHT_PROPERTY = '--pdf-resize-height';
const MAX_MARKDOWN_SECTION_LENGTH = 100_000;
const RESIZE_OWNERS = new WeakMap<HTMLElement, object>();
const ROOT_OWNERS = new WeakMap<Node, object>();

export function parsePdfWidth(value: string | null | undefined): number | null {
  const size = parsePdfSize(value);
  return size?.unit === 'px' ? Math.max(size.value, MIN_PDF_WIDTH) : null;
}

export function isPdfEmbed(element: Element): boolean {
  const source = getPdfSource(element);
  return source !== null && isPdfSource(source);
}

export function parsePdfWidthsFromMarkdown(source: string): Array<PdfSize | null> {
  if (source.length > MAX_MARKDOWN_SECTION_LENGTH) {
    return [];
  }

  const widths: Array<PdfSize | null> = [];

  for (const match of source.matchAll(WIKI_EMBED_PATTERN)) {
    const embed = match[1];
    const separatorIndex = embed.lastIndexOf('|');
    const target = separatorIndex === -1 ? embed : embed.slice(0, separatorIndex);

    if (!isPdfSource(target)) {
      continue;
    }

    const widthToken = separatorIndex === -1 ? null : embed.slice(separatorIndex + 1);
    const size = parsePdfSize(widthToken);
    widths.push(size?.unit === 'px' ? { ...size, value: Math.max(size.value, MIN_PDF_WIDTH) } : size);
  }

  return widths;
}

export function clearPdfEmbedSize(element: HTMLElement, owner?: object): void {
  if (owner !== undefined && RESIZE_OWNERS.get(element) !== owner) {
    return;
  }

  element.classList.remove(RESIZED_CLASS);
  element.style.removeProperty(SCALE_PROPERTY);
  element.style.removeProperty('--pdf-resize-unused-height');
  element.style.removeProperty(WIDTH_PROPERTY);
  element.style.removeProperty(HEIGHT_PROPERTY);
  RESIZE_OWNERS.delete(element);
}

export function claimPdfResizeRoot(root: Node, owner: object): void {
  ROOT_OWNERS.set(root, owner);
}

export function releasePdfResizeRoot(root: Node, owner: object): void {
  if (ROOT_OWNERS.get(root) === owner) {
    ROOT_OWNERS.delete(root);
  }
}

export function resizePdfEmbeds(
  root: ParentNode & Node,
  sourceWidths?: ReadonlyArray<PdfSize | null>,
  owner?: object,
): HTMLElement[] {
  const rootOwner = ROOT_OWNERS.get(root);
  if (owner !== undefined && rootOwner !== undefined && rootOwner !== owner) {
    return [];
  }

  const resized: HTMLElement[] = [];
  const elements = findPdfEmbeds(root);
  const canUseSourceWidths = sourceWidths !== undefined && sourceWidths.length === elements.length;

  for (const [index, element] of elements.entries()) {
    if (owner !== undefined) {
      RESIZE_OWNERS.set(element, owner);
    }

    const width = canUseSourceWidths
      ? sourceWidths[index]
      : getRenderedPdfWidth(element);
    if (width === null) {
      clearPdfEmbedSize(element, owner);
      continue;
    }

    const available = width.unit === 'percent' ? getPdfAvailableWidth(getPdfContainingBlock(element)) : null;
    if (width.unit === 'percent' && available === null) {
      clearPdfEmbedSize(element, owner);
      continue;
    }
    // Recover full native layout before applying the share. A native percentage
    // width attribute must not make us take a percentage of a percentage.
    if (available !== null) {
      element.classList.add(RESIZED_CLASS);
      element.style.setProperty(WIDTH_PROPERTY, `${available}px`);
    } else {
      element.style.removeProperty(WIDTH_PROPERTY);
    }
    element.style.removeProperty(HEIGHT_PROPERTY);
    const layoutWidth = element.offsetWidth;
    const layoutHeight = element.offsetHeight;
    const requestedWidth = width.unit === 'px'
      ? Math.max(MIN_PDF_WIDTH, width.value)
      : Math.min(available!, Math.max(MIN_PDF_WIDTH, available! * width.value / 100));
    const scale = calculatePdfScale(requestedWidth, layoutWidth);
    if (scale === null) {
      clearPdfEmbedSize(element, owner);
      continue;
    }
    if (!Number.isFinite(layoutHeight) || layoutHeight <= 0) {
      clearPdfEmbedSize(element, owner);
      continue;
    }

    element.classList.add(RESIZED_CLASS);
    element.style.setProperty(SCALE_PROPERTY, String(scale));
    element.style.setProperty(WIDTH_PROPERTY, `${layoutWidth * scale}px`);
    element.style.setProperty(HEIGHT_PROPERTY, `${layoutHeight * scale}px`);
    resized.push(element);
  }

  return resized;
}

export function calculatePdfScale(requestedWidth: number, layoutWidth: number): number | null {
  if (
    !Number.isFinite(requestedWidth)
    || requestedWidth <= 0
    || !Number.isFinite(layoutWidth)
    || layoutWidth <= 0
  ) {
    return null;
  }

  const scale = Math.min(1, requestedWidth / layoutWidth);
  return Number.isFinite(scale) && scale > 0 ? scale : null;
}

export function findPdfEmbeds(root: ParentNode & Node): HTMLElement[] {
  const elements: HTMLElement[] = [];

  if (root.nodeType === 1) {
    const rootElement = root as HTMLElement;
    if (rootElement.matches(PDF_EMBED_SELECTOR) && isPdfEmbed(rootElement)) {
      elements.push(rootElement);
    }
  }

  for (const match of Array.from(root.querySelectorAll(PDF_EMBED_SELECTOR))) {
    if (isPdfEmbed(match)) {
      elements.push(match as HTMLElement);
    }
  }

  return elements;
}

function isPdfSource(source: string): boolean {
  return PDF_PATH_PATTERN.test(source);
}

function getPdfSource(element: Element): string | null {
  return element.getAttribute('src') ?? element.getAttribute('data-src');
}

function getRenderedPdfWidth(element: HTMLElement): PdfSize | null {
  const widthAttribute = element.getAttribute('width');
  if (widthAttribute !== null) {
    return parsePdfSize(widthAttribute);
  }

  return parsePdfSize(element.getAttribute('alt') ?? element.getAttribute('data-alt'));
}
