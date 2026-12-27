import { type Block, blocksOf, type Inline, inlinesOf } from '@dummy-proof/engine/markdown';
import { describe, expect, it } from 'vitest';

const wordsOf = (inlines: Inline[]): string =>
  inlines
    .map((one) =>
      'text' in one ? one.text : `${wordsOf(one.inlines)}${one.kind === 'link' ? ` ${one.address}` : ''}`,
    )
    .join('');
const textOf = (blocks: Block[]): string =>
  blocks
    .map((block) => {
      if (block.kind === 'rule') return '';
      if (block.kind === 'code') return `${block.about} ${block.text}`;
      if (block.kind === 'quote') return textOf(block.blocks);
      if (block.kind === 'list') return block.items.map(textOf).join('\n');
      if (block.kind === 'table')
        return [block.head, ...block.rows].map((row) => row.map(wordsOf).join(' ')).join('\n');
      return wordsOf(block.inlines);
    })
    .join('\n');
const kinds = (text: string) => blocksOf(text).map(({ kind }) => kind);

describe('a document in Markdown', () => {
  it('has its titles, its lists, its tables, its quotes and its code', () => {
    const text = [
      '# The specs #',
      '',
      'Bookings\nwithout a phone.',
      '',
      '- One',
      '  with more',
      '  1. Deeper',
      '',
      '  And a paragraph',
      '- Two',
      '',
      '3. Three',
      '4. Four',
      '',
      '| Part | Choice |',
      '|---|:--|',
      '| Data | SQLite \\| none | too many |',
      '',
      '> Said\n> twice',
      '',
      '```sh run',
      '# not a title',
      '```',
      '***',
      'Under',
      '=====',
      '    kept  as it is',
    ].join('\n');
    const blocks = blocksOf(text);
    expect(blocks.map(({ kind }) => kind)).toEqual([
      'title',
      'text',
      'list',
      'list',
      'table',
      'quote',
      'code',
      'rule',
      'title',
      'code',
    ]);
    expect(blocks[0]).toEqual({ kind: 'title', level: 1, inlines: [{ kind: 'text', text: 'The specs' }] });
    const [first, second] = blocks.filter((one) => one.kind === 'list');
    expect(first?.items.map((one) => one.map(({ kind }) => kind))).toEqual([
      ['text', 'list', 'text'],
      ['text'],
    ]);
    expect([first?.start, second?.start]).toEqual([undefined, 3]);
    expect(textOf(blocks)).toContain('Data SQLite | none too many');
    expect(blocks[6]).toEqual({ kind: 'code', about: 'sh run', text: '# not a title' });
    expect(blocks[9]).toMatchObject({ text: 'kept  as it is' });
  });

  it('has its marks in a line, and leaves the ones that are only signs', () => {
    expect(inlinesOf('**bold _and_ `code`**, ~~old~~')).toEqual([
      {
        kind: 'strong',
        inlines: [
          { kind: 'text', text: 'bold ' },
          { kind: 'em', inlines: [{ kind: 'text', text: 'and' }] },
          { kind: 'text', text: ' ' },
          { kind: 'code', text: 'code' },
        ],
      },
      { kind: 'text', text: ', ' },
      { kind: 'strike', inlines: [{ kind: 'text', text: 'old' }] },
    ]);
    for (const plain of ['2 * 3 * 4', 'a_file_name', '**open', '`open', '[a] (b)', 'x < y > z', '_'])
      expect(inlinesOf(plain), plain).toEqual([{ kind: 'text', text: plain }]);
    expect(inlinesOf('\\*as it is\\*')).toEqual([{ kind: 'text', text: '*as it is*' }]);
  });

  it('hides nothing: a tag, a comment and the address of a link are texts', () => {
    const text = [
      '<script>alert(1)</script>',
      '<!-- not said -->',
      '[our site](https://example.com "and this")',
      '![](https://example.com/track.png)',
      '[ref]: javascript:alert(1)',
      '<details><summary>Small</summary>Hidden</details>',
    ].join('\n\n');
    const said = textOf(blocksOf(text));
    for (const words of [
      '<script>alert(1)</script>',
      '<!-- not said -->',
      'our site https://example.com "and this"',
      'https://example.com/track.png',
      '[ref]: javascript:alert(1)',
      'Hidden</details>',
    ])
      expect(said).toContain(words);
    expect(blocksOf('a\u202eb')).toEqual([{ kind: 'text', inlines: [{ kind: 'text', text: 'a\ufffdb' }] }]);
  });

  it('ends, whatever the text', () => {
    const start = Date.now();
    for (const piece of ['*a', '`', '[', '> ', '- ', '**_', '|-', '```\n', '![](', '    - a\n', '\\', '#']) {
      const text = piece.repeat(20_000);
      expect(textOf(blocksOf(text)).length, piece).toBeGreaterThanOrEqual(0);
    }
    expect(Date.now() - start).toBeLessThan(4_000);
    expect(kinds('')).toEqual([]);
    expect(kinds('```\nnever closed')).toEqual(['code']);
    expect(kinds('> '.repeat(50))).toEqual(['quote']);
  });
});
