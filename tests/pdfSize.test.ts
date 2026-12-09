import { describe, expect, it } from 'vitest';
import { formatPdfSize, parsePdfSize } from '../src/pdfSize';

describe('size tokens', () => {
  it.each(['1%', '75%', '100%', '075%', '001%'])('accepts complete percentage %s', token => {
    const size = parsePdfSize(token);
    expect(size).toEqual({ unit: 'percent', value: Number(token.slice(0, -1)) });
    expect(formatPdfSize(size!)).toBe(`${Number(token.slice(0, -1))}%`);
  });
  it.each([null, undefined, '', '0%', '101%', '75.5%', '-75%', '+75%', ' 75%', '75% ', '7e1%', '1000%', '75%;color:red', 'NaN%', 'Infinity%', '７５%', '1'.repeat(10000) + '%', '75%\n'])('rejects invalid token %s', token => {
    expect(parsePdfSize(token)).toBeNull();
  });
  it.each(['1', '99', '100', '500', '4096'])('preserves raw pixel value %s', token => {
    expect(parsePdfSize(token)).toEqual({ unit: 'px', value: Number(token) });
  });
});
