import { MIN_PDF_WIDTH, parsePdfSize, formatPdfSize, type PdfSize } from './pdfSize';

export interface PdfWidthTarget {
  start: number;
  end: number;
  original: string;
  alias: string | null;
  aliasStart: number | null;
}

export type PdfWidthResolution =
  | { kind: 'target'; target: PdfWidthTarget }
  | { kind: 'unsupported' | 'protected-alias' };

export interface PdfWidthOccurrence {
  target: PdfWidthTarget;
  path: string;
  line: number;
  ordinal: number;
  protectedAlias: boolean;
}

/** Analyze literal context once and enumerate source occurrences, never rendered DOM. */
export function collectPdfWidthOccurrences(source: string): PdfWidthOccurrence[] {
  const mask = literalMask(source);
  const occurrences: PdfWidthOccurrence[] = [];
  let lineStart = 0;
  let lineNumber = 1;
  for (const line of source.split('\n')) {
    const pattern = /!\[\[([^[\]\r\n]{1,4096})\]\]/g;
    let depth = 0;
    let scanned = lineStart;
    for (const match of line.matchAll(pattern)) {
      const start = lineStart + match.index;
      const end = start + match[0].length;
      // Advance once across each line, including previous links, rather than
      // rescanning every candidate's prefix. Match the cursor resolver's rules.
      while (scanned < start - 1) {
        const i = scanned++;
        if (mask[i] || mask[i + 1] || (source[i] !== '[' && source[i] !== ']') || escaped(source, i)) continue;
        if (source.startsWith('[[', i)) { depth++; scanned++; }
        else if (source.startsWith(']]', i)) { depth = Math.max(0, depth - 1); scanned++; }
      }
      if (depth !== 0 || escaped(source, start) || mask.subarray(start, end).some(Boolean)) continue;
      const body = match[1];
      const pipe = body.indexOf('|');
      const path = pipe < 0 ? body : body.slice(0, pipe);
      if (!/\.pdf(?:$|[?#])/i.test(path)) continue;
      const alias = pipe < 0 ? null : body.slice(pipe + 1);
      occurrences.push({
        target: { start, end, original: match[0], alias, aliasStart: pipe < 0 ? null : start + 3 + pipe },
        path, line: lineNumber, ordinal: occurrences.length + 1,
        protectedAlias: alias !== null && parsePdfSize(alias) === null,
      });
    }
    lineStart += line.length + 1;
    lineNumber++;
  }
  return occurrences;
}

/** Resolve exactly the source occurrence containing the cursor, never a nearby PDF. */
export function resolvePdfWidthTarget(source: string, cursor: number): PdfWidthResolution {
  if (!Number.isInteger(cursor) || cursor < 0 || cursor >= source.length) return { kind: 'unsupported' };
  const occurrence = collectPdfWidthOccurrences(source).find(({ target }) => cursor >= target.start && cursor < target.end);
  if (!occurrence) return { kind: 'unsupported' };
  return occurrence.protectedAlias ? { kind: 'protected-alias' } : { kind: 'target', target: occurrence.target };
}

function escaped(source: string, offset: number): boolean {
  let slashes = 0;
  while (offset > 0 && source[--offset] === '\\') slashes++;
  return slashes % 2 === 1;
}

function expandTabs(line: string): string {
  let expanded = '';
  let column = 0;
  for (const char of line) {
    const width = char === '\t' ? 4 - column % 4 : 1;
    expanded += char === '\t' ? ' '.repeat(width) : char;
    column += width;
  }
  return expanded;
}

interface ContainerPrefix { kind: 'quote' | 'list'; width: number }

function consumeIndent(line: string, width: number): string | null {
  let count = 0;
  let index = 0;
  while (count < width && /[ \t]/.test(line[index] ?? '')) {
    count += line[index] === '\t' ? 4 - count % 4 : 1;
    index++;
  }
  return count < width ? null : ' '.repeat(count - width) + line.slice(index);
}

function continueContainers(line: string, previous: ContainerPrefix[]): { body: string; containers: ContainerPrefix[] } {
  let body = line;
  const containers: ContainerPrefix[] = [];
  for (const container of previous) {
    if (container.kind === 'quote') {
      const marker = body.match(/^ {0,3}>[ \t]?/);
      if (!marker) break;
      body = body.slice(marker[0].length);
    } else {
      const rest = consumeIndent(body, container.width);
      if (rest === null && body.trim()) break;
      body = rest ?? '';
    }
    containers.push(container);
  }
  return { body, containers };
}

function openContainers(body: string, containers: ContainerPrefix[]): string {
  while (true) {
    const quote = body.match(/^ {0,3}>[ \t]?/);
    if (quote) {
      containers.push({ kind: 'quote', width: 0 });
      body = body.slice(quote[0].length);
      continue;
    }
    const item = body.match(/^( {0,3})(?:[-+*]|\d{1,9}[.)])([ \t]+)/);
    if (!item) return body;
    const markerWidth = item[0].length - item[2].length;
    // One following space is syntax when five or more would introduce code.
    const whitespace = item[2].replace(/\t/g, '    ');
    const width = markerWidth + (whitespace.length > 4 ? 1 : whitespace.length);
    containers.push({ kind: 'list', width });
    body = ' '.repeat(markerWidth + whitespace.length - width) + body.slice(item[0].length);
  }
}

/** A conservative lexical mask; uncertain/unclosed literal contexts stay excluded. */
function literalMask(source: string): Uint8Array {
  const mask = new Uint8Array(source.length);
  let frontmatter = /^(?:\uFEFF)?---[ \t]*\r?(?:\n|$)/.test(source);
  let fence: { char: string; length: number; depth: number } | null = null;
  let comment: 'html' | 'obsidian' | null = null;
  let ticks = 0;
  let containers: ContainerPrefix[] = [];
  let offset = 0;
  for (const raw of source.split('\n')) {
    // Expand tabs to column stops for block parsing only; edit ranges use original bytes.
    const line = expandTabs(raw.replace(/\r$/, ''));
    const end = Math.min(source.length, offset + raw.length + 1);
    if (frontmatter) {
      mask.fill(1, offset, end);
      if (offset > 0 && /^(?:---|\.\.\.)[ \t]*$/.test(line)) frontmatter = false;
      offset = end;
      continue;
    }
    const continued = continueContainers(line, containers);
    let body = continued.body;
    containers = continued.containers;
    // Only the fence's established containers are syntax inside a fence.
    // Additional quote/list markers in its contents remain literal code.
    if (fence && containers.length < fence.depth) fence = null;
    if (fence) {
      mask.fill(1, offset, end);
      const closing = body.match(/^ {0,3}(`+|~+)[ \t]*$/);
      if (closing && closing[1][0] === fence.char && closing[1].length >= fence.length) fence = null;
      offset = end;
      continue;
    }
    if (!comment && ticks === 0) {
      body = openContainers(body, containers);
      const opening = body.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
      if (opening && !(opening[1][0] === '`' && opening[2].includes('`'))) {
        fence = { char: opening[1][0], length: opening[1].length, depth: containers.length };
        mask.fill(1, offset, end);
        offset = end;
        continue;
      }
      if (/^(?: {4}|[ ]{0,3}\t)/.test(body)) {
        mask.fill(1, offset, end);
        offset = end;
        continue;
      }
    }
    for (let i = offset; i < end; i++) {
      if (comment) {
        mask[i] = 1;
        const close = comment === 'html' ? '-->' : '%%';
        if (source.startsWith(close, i) && !escaped(source, i)) {
          mask.fill(1, i, i + close.length);
          i += close.length - 1;
          comment = null;
        }
      } else if (source[i] === '`' && !escaped(source, i)) {
        let length = 1;
        while (source[i + length] === '`') length++;
        if (ticks === 0) ticks = length;
        else if (ticks === length) ticks = 0;
        mask.fill(1, i, i + length);
        i += length - 1;
      } else if (ticks) {
        mask[i] = 1;
      } else if ((source.startsWith('<!--', i) || source.startsWith('%%', i)) && !escaped(source, i)) {
        comment = source.startsWith('<!--', i) ? 'html' : 'obsidian';
        const length = comment === 'html' ? 4 : 2;
        mask.fill(1, i, i + length);
        i += length - 1;
      }
    }
    offset = end;
  }
  return mask;
}

export interface PdfWidthEdit {
  from: number;
  to: number;
  text: string;
}

/** null means reset; no edit means the requested source is already present. */
export function planPdfWidthEdit(target: PdfWidthTarget, width: PdfSize | null): PdfWidthEdit | null {
  if (target.alias !== null && parsePdfSize(target.alias) === null) return null;
  if (width !== null && (!Number.isInteger(width.value) || !parsePdfSize(formatPdfSize(width))
    || (width.unit === 'px' && width.value < MIN_PDF_WIDTH))) return null;
  const token = width === null ? null : formatPdfSize(width);
  if (width === null) {
    return target.aliasStart === null ? null : { from: target.aliasStart, to: target.end - 2, text: '' };
  }
  if (target.alias === token) return null;
  return target.aliasStart === null
    ? { from: target.end - 2, to: target.end - 2, text: `|${token}` }
    : { from: target.aliasStart + 1, to: target.end - 2, text: token! };
}

export function parseCustomPdfWidth(value: string): PdfSize | null {
  const size = parsePdfSize(value);
  if (!size || (size.unit === 'px' && (!/^[0-9]{3,4}$/.test(value) || size.value < MIN_PDF_WIDTH))) return null;
  return size;
}

export interface PdfWidthCompletion {
  start: number;
  end: number;
  widthStart: number;
  widthEnd: number;
  query: string;
}

/** Resolve a numeric alias being typed, including an unclosed embed at line end. */
export function resolvePdfWidthCompletion(source: string, cursor: number): PdfWidthCompletion | null {
  if (!Number.isInteger(cursor) || cursor < 0 || cursor > source.length) return null;
  const lineStart = cursor === 0 ? 0 : source.lastIndexOf('\n', cursor - 1) + 1;
  const nextLine = source.indexOf('\n', cursor);
  const lineEnd = nextLine < 0 ? source.length : nextLine;
  const before = source.slice(lineStart, cursor);
  const prefix = before.match(/!\[\[([^[\]\r\n|]{1,4096})\|([0-9]{0,4})$/);
  if (!prefix) return null;
  const suffix = source.slice(cursor, lineEnd).match(/^([0-9]{0,4})(\]\]|$)/);
  if (!suffix) return null;
  const query = prefix[2];
  if (query.length + suffix[1].length > 4) return null;
  const start = lineStart + prefix.index!;
  const widthStart = cursor - query.length;
  const widthEnd = cursor + suffix[1].length;
  const closed = suffix[2] === ']]';
  if (!closed && /^[ \t\r]*\n[ \t]*\]\]/.test(source.slice(widthEnd))) return null;
  const end = widthEnd + (closed ? 2 : 0);
  // Validate source context with the existing conservative resolver. The synthetic
  // width/brackets are never written, and all returned ranges use original bytes.
  const probe = source.slice(0, widthStart) + '500' + (closed ? '' : ']]') + source.slice(widthEnd);
  const validation = resolvePdfWidthTarget(probe, start);
  if (validation.kind !== 'target' || validation.target.start !== start
    || validation.target.end !== widthStart + 5) return null;
  return { start, end, widthStart, widthEnd, query };
}
