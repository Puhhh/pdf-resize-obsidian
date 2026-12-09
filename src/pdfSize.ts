export const MIN_PDF_WIDTH = 100;
export const MAX_PDF_WIDTH = 4096;

export type PdfSize = { unit: 'px'; value: number } | { unit: 'percent'; value: number };

/** Parse complete untrusted tokens; never pass source text through to CSS. */
export function parsePdfSize(token: string | null | undefined): PdfSize | null {
  if (token === null || token === undefined || token.length > 4 || token.trim() !== token) return null;
  if (/^[0-9]{1,3}%$/.test(token)) {
    const value = Number(token.slice(0, -1));
    return value >= 1 && value <= 100 ? { unit: 'percent', value } : null;
  }
  if (!/^[0-9]{1,4}$/.test(token)) return null;
  const value = Number(token);
  return value >= 1 && value <= MAX_PDF_WIDTH ? { unit: 'px', value } : null;
}

export function formatPdfSize(size: PdfSize): string {
  return `${size.value}${size.unit === 'percent' ? '%' : ''}`;
}
