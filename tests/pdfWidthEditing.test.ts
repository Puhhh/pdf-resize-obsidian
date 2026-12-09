import { describe, expect, it } from 'vitest';
import { resolvePdfWidthCompletion, parseCustomPdfWidth, planPdfWidthEdit, resolvePdfWidthTarget } from '../src/pdfWidthEditing';

describe('PDF width target resolution', () => {
  it('resolves a complete PDF preserving path, case, and fragment bytes', () => {
    const embed = '![[Articles/My Paper.PDF#page=3&height=400|500]]';
    const source = `Before\n${embed}\nAfter`;
    expect(resolvePdfWidthTarget(source, 15)).toEqual({
      kind: 'target', target: {
        start: 7, end: 7 + embed.length, original: embed,
        alias: '500', aliasStart: source.indexOf('|'),
      },
    });
  });
  it('selects only the second identical occurrence', () => {
    const embed = '![[Paper.pdf]]';
    const source = `${embed} and ${embed}`;
    const start = source.lastIndexOf('!');
    const result = resolvePdfWidthTarget(source, start + 4);
    expect(result.kind).toBe('target');
    if (result.kind === 'target') expect(result.target.start).toBe(start);
  });
  it('includes markers and closing brackets, but excludes the following offset', () => {
    const embed = '![[Paper.pdf]]';
    for (let cursor = 0; cursor < embed.length; cursor++) {
      expect(resolvePdfWidthTarget(`${embed} after`, cursor).kind).toBe('target');
    }
    expect(resolvePdfWidthTarget(`${embed} after`, embed.length).kind).toBe('unsupported');
  });
  it.each(['![[Paper.md]]', '[[Paper.pdf]]', '![[Paper.pdf]', 'outside'])('ignores %s', source => {
    expect(resolvePdfWidthTarget(source, 3).kind).toBe('unsupported');
  });
});

describe('literal and ambiguous source contexts', () => {
  it.each([
    '---\nexample: ![[Paper.pdf]]\n---',
    '---\nexample: ![[Paper.pdf]]',
    '```md\n![[Paper.pdf]]\n```',
    '~~~~\n![[Paper.pdf]]\n~~~\n~~~~',
    '> ```\n> ![[Paper.pdf]]\n> ```',
    '- ```\n  ![[Paper.pdf]]\n  ```',
    '> - ```\n>   ![[Paper.pdf]]\n>   ```',
    '    ![[Paper.pdf]]',
    '\t![[Paper.pdf]]',
    '- item\n      ![[Paper.pdf]]',
    '>     ![[Paper.pdf]]',
    '`![[Paper.pdf]]`',
    '``code ` ![[Paper.pdf]] ``',
    '`code\n![[Paper.pdf]]\nend`',
    '<!--\n![[Paper.pdf]]\n-->',
    '%%\n![[Paper.pdf]]\n%%',
    '\\![[Paper.pdf]]',
    '![[outer ![[Paper.pdf]]]]',
    '[[outer ![[Paper.pdf]]]]',
  ])('does not edit a literal or ambiguous example: %s', source => {
    expect(resolvePdfWidthTarget(source, source.indexOf('Paper')).kind).toBe('unsupported');
  });
  it.each([
    '![[Paper.pdf]]',
    '- ![[Paper.pdf]]',
    '- item\n  ![[Paper.pdf]]',
    '- outer\n  - inner\n    ![[Paper.pdf]]',
    '> [!note]\n> ![[Paper.pdf]]',
    '> - ![[Paper.pdf]]',
    '```\nexample\n```\n![[Paper.pdf]]',
    '<!-- closed --> ![[Paper.pdf]]',
    '%% closed %% ![[Paper.pdf]]',
    '`code` ![[Paper.pdf]]',
    '---\ntitle: example\n---\n![[Paper.pdf]]',
    '- ```\n  code\n  ```\n![[Paper.pdf]]',
    '\\\\![[Paper.pdf]]',
  ])('accepts a real embed after literal contexts or in containers: %s', source => {
    expect(resolvePdfWidthTarget(source, source.indexOf('Paper')).kind).toBe('target');
  });
});

describe('minimal suffix edits', () => {
  it.each([
    ['![[Paper.pdf]]', 500, '![[Paper.pdf|500]]'],
    ['![[My Paper.pdf#page=3&height=400|500]]', 720, '![[My Paper.pdf#page=3&height=400|720]]'],
    ['![[Paper.pdf#page=2|500]]', null, '![[Paper.pdf#page=2]]'],
    ['![[Paper.pdf|10]]', 320, '![[Paper.pdf|320]]'],
    ['![[Paper.pdf|10]]', null, '![[Paper.pdf]]'],
    ['![[Paper.pdf|0500]]', 500, '![[Paper.pdf|500]]'],
  ] as const)('sets or resets %s without changing its surroundings', (embed, width, expected) => {
    const source = `Before ${embed} after ![[Paper.pdf]]`;
    const result = resolvePdfWidthTarget(source, 11);
    expect(result.kind).toBe('target');
    if (result.kind !== 'target') return;
    const edit = planPdfWidthEdit(result.target, width === null ? null : { unit: 'px', value: width });
    expect(edit).not.toBeNull();
    if (!edit) return;
    expect(source.slice(0, edit.from) + edit.text + source.slice(edit.to))
      .toBe(`Before ${expected} after ![[Paper.pdf]]`);
    expect(edit.to - edit.from).toBeLessThanOrEqual(5);
  });
  it.each([
    ['![[Paper.pdf]]', null],
    ['![[Paper.pdf|500]]', 500],
  ] as const)('produces no edit for %s / %s', (source, width) => {
    const result = resolvePdfWidthTarget(source, 5);
    if (result.kind !== 'target') throw new Error('Expected target');
    expect(planPdfWidthEdit(result.target, width === null ? null : { unit: 'px', value: width })).toBeNull();
  });
  it.each(['Title', '', '500px', '500x700', '0', '4097', ' 500', '500 ', '500|720', '<img src=x>'])('protects alias %s', alias => {
    expect(resolvePdfWidthTarget(`![[Paper.pdf|${alias}]]`, 5).kind).toBe('protected-alias');
  });
});

describe('custom width input', () => {
  it.each(['100', '640', '4096', '0500'])('accepts and canonicalizes %s', value => {
    expect(parseCustomPdfWidth(value)).toEqual({ unit: 'px', value: Number(value) });
  });
  it.each(['', '99', '4097', ' 500', '500 ', '+500', '-500', '500.5', '5e2', '500px', '0%', '101%', '75.5%', '<b>500</b>', '５００', '1'.repeat(10000)])('rejects invalid custom input %s', value => {
    expect(parseCustomPdfWidth(value)).toBeNull();
  });
});

describe('nested containers and literal fence contents', () => {
  it.each([
    '- >     ![[Paper.pdf]]',
    '> - >     ![[Paper.pdf]]',
    '- -     ![[Paper.pdf]]',
    '```\n> ![[Paper.pdf]]\n```',
    '~~~\n> ![[Paper.pdf]]\n~~~',
    '- ```\n  > ![[Paper.pdf]]\n  ```',
    '> ```\n> > ![[Paper.pdf]]\n> ```',
    '- > ```\n  > ![[Paper.pdf]]\n  > ```',
  ])('keeps literal contents excluded: %s', source => {
    expect(resolvePdfWidthTarget(source, source.indexOf('Paper')).kind).toBe('unsupported');
  });
  it.each([
    '- > ![[Paper.pdf]]',
    '- - ![[Paper.pdf]]',
    '> - > ![[Paper.pdf]]',
    '- outer\n  > quote\n  > ![[Paper.pdf]]',
  ])('supports actual embeds in nested containers: %s', source => {
    expect(resolvePdfWidthTarget(source, source.indexOf('Paper')).kind).toBe('target');
  });
});

describe('review regression cases', () => {
  it.each([
    '- > ~~~\n  > ![[Paper.pdf]]\n  > ~~~',
    '> - > ~~~\n>   > ![[Paper.pdf]]\n>   > ~~~',
  ])('does not edit code in interleaved containers: %s', source => {
    expect(resolvePdfWidthTarget(source, source.indexOf('Paper')).kind).toBe('unsupported');
  });
  it.each(['`[[` ![[Paper.pdf]]', '<!-- [[ --> ![[Paper.pdf]]', '%% [[ %% ![[Paper.pdf]]', '\\[[ ![[Paper.pdf]]'])('ignores literal earlier delimiters: %s', source => {
    expect(resolvePdfWidthTarget(source, source.indexOf('Paper')).kind).toBe('target');
  });
});

describe('tab column stops in container prefixes', () => {
  it.each(['>\t  ![[Paper.pdf]]', '>\t   ![[Paper.pdf]]', '-\t  ![[Paper.pdf]]', '> -\t    ![[Paper.pdf]]'])('excludes tab-indented code: %s', source => {
    expect(resolvePdfWidthTarget(source, source.indexOf('Paper')).kind).toBe('unsupported');
  });
  it.each(['>\t![[Paper.pdf]]', '-\t![[Paper.pdf]]'])('supports non-code indentation: %s', source => {
    expect(resolvePdfWidthTarget(source, source.indexOf('Paper')).kind).toBe('target');
  });
});

describe('inline width completion resolution', () => {
  it.each(['![[Paper.pdf|]]', '![[Paper.pdf|', '![[Paper.pdf|5]]', '![[Paper.pdf|5', '![[Paper.pdf#page=3&height=400|]]'])('resolves empty or numeric aliases: %s', source => {
    const cursor = source.includes(']]') ? source.indexOf(']]') : source.length;
    const target = resolvePdfWidthCompletion(source, cursor);
    expect(target).not.toBeNull();
    expect(target?.widthStart).toBe(source.indexOf('|') + 1);
    expect(target?.widthEnd).toBe(cursor);
  });
  it('inspects digits after the cursor and replaces the whole numeric alias', () => {
    const source = '![[Paper.pdf|500]]';
    const cursor = source.indexOf('500') + 1;
    const target = resolvePdfWidthCompletion(source, cursor);
    expect(target?.query).toBe('5');
    expect(target?.widthEnd).toBe(source.indexOf(']]'));
  });
  it.each(['![[Paper.pdf|5title]]', '![[Paper.pdf|Title]]', '![[Paper.pdf|500|720]]', '![[Paper.pdf|] ', '![[Paper.pdf| hello', '![[Paper.md|]]', '[[Paper.pdf|]]', '![[Outer ![[Paper.pdf|]]]]', '![[Paper.pdf|\n]]'])('rejects unsafe aliases or contexts: %s', source => {
    expect(resolvePdfWidthCompletion(source, source.indexOf('|') + 1)).toBeNull();
  });
  it.each(['`![[Paper.pdf|]]`', '```\n![[Paper.pdf|]]\n```', '- > ~~~\n  > ![[Paper.pdf|]]\n  > ~~~', '>\t  ![[Paper.pdf|]]', '<!-- ![[Paper.pdf|]] -->', '%% ![[Paper.pdf|]] %%', '---\nexample: ![[Paper.pdf|]]\n---', '\\![[Paper.pdf|]]'])('keeps literal examples excluded: %s', source => {
    expect(resolvePdfWidthCompletion(source, source.indexOf('|') + 1)).toBeNull();
  });
});

describe('percentage suffix edits', () => {
  it.each([
    ['![[Paper.pdf#page=3&height=400|500]]', { unit: 'percent', value: 75 }, '![[Paper.pdf#page=3&height=400|75%]]'],
    ['![[Paper.pdf#page=3&height=400|75%]]', { unit: 'px', value: 720 }, '![[Paper.pdf#page=3&height=400|720]]'],
    ['![[Paper.pdf#page=3&height=400|75%]]', null, '![[Paper.pdf#page=3&height=400]]'],
  ] as const)('changes only the suffix in %s', (source, size, expected) => {
    const result = resolvePdfWidthTarget(source, 5);
    if (result.kind !== 'target') throw new Error('Expected target');
    const edit = planPdfWidthEdit(result.target, size)!;
    expect(source.slice(0, edit.from) + edit.text + source.slice(edit.to)).toBe(expected);
  });
  it('does not edit an identical percentage', () => {
    const result = resolvePdfWidthTarget('![[Paper.pdf|75%]]', 5);
    if (result.kind !== 'target') throw new Error('Expected target');
    expect(planPdfWidthEdit(result.target, { unit: 'percent', value: 75 })).toBeNull();
  });
  it.each(['0%', '101%', '75.5%', '75%;color:red'])('protects invalid alias %s', alias => {
    expect(resolvePdfWidthTarget(`![[Paper.pdf|${alias}]]`, 5).kind).toBe('protected-alias');
  });
});
