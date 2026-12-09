import { describe, expect, it } from 'vitest';
import { collectPdfWidthOccurrences } from '../src/pdfWidthEditing';
import { planPdfWidthBatch, validatePdfWidthBatchPlan, type PdfWidthBatchMode } from '../src/pdfWidthBatch';

function plan(source: string, token = '500', mode: PdfWidthBatchMode = 'all') {
  const result = planPdfWidthBatch(collectPdfWidthOccurrences(source), token, mode);
  if (!result) throw new Error('Expected plan');
  return result;
}
function output(source: string, token = '500', mode: PdfWidthBatchMode = 'all') {
  const result = plan(source, token, mode);
  expect(validatePdfWidthBatchPlan(source, result)).toBe(true);
  for (const edit of [...result.edits].reverse()) source = source.slice(0, edit.from) + edit.text + source.slice(edit.to);
  return source;
}

describe('batch width planning', () => {
  it('distinguishes all statuses and protects empty aliases', () => {
    const source = '![[P.pdf]] ![[P.pdf|500]] ![[P.pdf|720]] ![[P.pdf|Title]] ![[P.pdf|]]';
    expect(plan(source).rows.map(r => r.status)).toEqual(['change', 'unchanged', 'change', 'protected', 'protected']);
    expect(plan(source, '500', 'missing').rows.map(r => r.status)).toEqual(['change', 'excluded', 'excluded', 'protected', 'protected']);
    expect(output(source, '500', 'missing')).toBe('![[P.pdf|500]] ![[P.pdf|500]] ![[P.pdf|720]] ![[P.pdf|Title]] ![[P.pdf|]]');
  });
  it.each(['', 'Title', '500px', '500x700', '0', '4097', '0%', '101%', '500|720'])('protects alias %s in both modes', alias => {
    const source = `![[P.pdf|${alias}]]`;
    for (const mode of ['all', 'missing'] as const) {
      expect(plan(source, '500', mode).rows[0].status).toBe('protected');
      expect(output(source, '500', mode)).toBe(source);
    }
  });
  it('replaces small widths and canonicalizes leading zeros and units', () => {
    const source = '![[P.pdf|10]] ![[P.pdf|0500]] ![[P.pdf|075%]] ![[P.pdf|75%]]';
    expect(output(source, '75%')).toBe(Array(4).fill('![[P.pdf|75%]]').join(' '));
    expect(plan(source, '75%').edits).toHaveLength(3);
    expect(output(source)).toBe(Array(4).fill('![[P.pdf|500]]').join(' '));
  });
  it('preserves surrounding bytes, CRLF, duplicate identities and page/selection parameters', () => {
    const source = 'Before ![[Docs/Paper.PDF#page=3&selection=1,2,3,4|720]] after\r\n![[P.pdf]] ![[P.pdf|500]]\r\n';
    expect(output(source)).toBe('Before ![[Docs/Paper.PDF#page=3&selection=1,2,3,4|500]] after\r\n![[P.pdf|500]] ![[P.pdf|500]]\r\n');
    expect(plan(source).edits.map(e => e.to - e.from)).toEqual([3, 0]);
  });
  it.each(['99', '4097', '500px', '0%', '101%', ' 500', '500 ', '500.5', '5e2', '<img>', '40960'])('rejects invalid input %s', token => {
    expect(planPdfWidthBatch(collectPdfWidthOccurrences('![[P.pdf]]'), token, 'all')).toBeNull();
  });
  it('has no edits for empty, filtered or already normalized plans', () => {
    for (const source of ['', '`![[P.pdf]]`', '![[P.pdf|500]]']) expect(plan(source).edits).toHaveLength(0);
    expect(plan('![[P.pdf|720]]', '500', 'missing').edits).toHaveLength(0);
  });
  it('rejects mismatched, overlapping, unordered and invalid ranges', () => {
    const source = '![[P.pdf]] ![[Q.pdf|720]]';
    const good = plan(source);
    expect(validatePdfWidthBatchPlan(source.replace('P', 'X'), good)).toBe(false);
    expect(validatePdfWidthBatchPlan(source, { ...good, rows: [...good.rows].reverse() })).toBe(false);
    expect(validatePdfWidthBatchPlan(source, { ...good, rows: [good.rows[0], ...good.rows] })).toBe(false);
    for (const edit of [{ ...good.edits[0], from: -1 }, { ...good.edits[0], to: Infinity }, { ...good.edits[0], text: 'injected' }]) {
      expect(validatePdfWidthBatchPlan(source, { ...good, edits: [edit, good.edits[1]] })).toBe(false);
    }
  });
  it('freezes the displayed plan and nested edit data', () => {
    const result = plan('![[P.pdf]]');
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.rows[0].target)).toBe(true);
    expect(Object.isFrozen(result.edits[0])).toBe(true);
  });
});
