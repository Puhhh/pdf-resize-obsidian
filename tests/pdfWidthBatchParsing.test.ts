import { describe, expect, it } from 'vitest';
import { collectPdfWidthOccurrences } from '../src/pdfWidthEditing';

describe('whole-note PDF source analysis', () => {
  it('keeps duplicate identities, original CRLF offsets, protected aliases and containers', () => {
    const source = '---\r\nexample: ![[Hidden.pdf]]\r\n---\r\n'
      + '- ![[A.PDF#page=3&selection=1,2,3,4]] ![[A.PDF|720]]\r\n'
      + '> [!note]\r\n> ![[B.pdf|]]\r\n'
      + '- outer\r\n  - inner\r\n    ![[C.pdf|Title]]\r\n'
      + 'Text\t![[D.pdf|75%]]';
    const result = collectPdfWidthOccurrences(source);
    expect(result.map(o => [o.path, o.line, o.ordinal, o.protectedAlias])).toEqual([
      ['A.PDF#page=3&selection=1,2,3,4', 4, 1, false],
      ['A.PDF', 4, 2, false], ['B.pdf', 6, 3, true], ['C.pdf', 9, 4, true], ['D.pdf', 10, 5, false],
    ]);
    for (const { target } of result) expect(source.slice(target.start, target.end)).toBe(target.original);
  });

  it.each([
    '```md\n![[Hidden.pdf]]\n```', '> - ```\n>   ![[Hidden.pdf]]\n>   ```',
    '- ```\n  ![[Hidden.pdf]]\n  ```', '    ![[Hidden.pdf]]', '\t![[Hidden.pdf]]',
    '>     ![[Hidden.pdf]]', '- item\n      ![[Hidden.pdf]]', '`![[Hidden.pdf]]`',
    '``code ` ![[Hidden.pdf]] ``', '<!-- ![[Hidden.pdf]] -->', '%% ![[Hidden.pdf]] %%',
    '\\![[Hidden.pdf]]', '![[outer ![[Hidden.pdf]]]]', '[[outer ![[Hidden.pdf]]]]',
    '![[Hidden.pdf', '![[Hidden.pdf\n]]',
  ])('excludes literals and malformed contexts: %s', literal => {
    const source = `${literal}\n![[Visible.pdf]]`;
    expect(collectPdfWidthOccurrences(source).map(o => o.path)).toEqual(['Visible.pdf']);
  });

  it('excludes all following embeds in an unclosed literal context', () => {
    for (const prefix of ['---\n', '```\n', '<!--\n', '%%\n', '`code\n']) {
      expect(collectPdfWidthOccurrences(prefix + '![[Hidden.pdf]]')).toEqual([]);
    }
  });

  it('enumerates a dense long note in source order without losing protected occurrences', () => {
    const line = '![[Same.pdf]] ![[Same.pdf|Title]] `![[Hidden.pdf]]` ![[Same.pdf|75%]]';
    const source = Array.from({ length: 2000 }, () => line).join('\n');
    const result = collectPdfWidthOccurrences(source);
    expect(result).toHaveLength(6000);
    expect(result.filter(o => o.protectedAlias)).toHaveLength(2000);
    expect(result[5999]).toMatchObject({ line: 2000, ordinal: 6000 });
    for (const [index, { target }] of result.entries()) {
      expect(source.slice(target.start, target.end)).toBe(target.original);
      if (index) expect(target.start).toBeGreaterThanOrEqual(result[index - 1].target.end);
    }
  });
});
