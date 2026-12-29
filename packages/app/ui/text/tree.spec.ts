import { foldersOf, found, rowsOf, treeOf } from './tree';

const paths = ['b.txt', 'src/pages/home.ts', 'src/a10.ts', 'src/a9.ts', 'docs/a.md', '.env.example'];
const drawn = (open: string[]) =>
  rowsOf(treeOf(paths), new Set(open)).map((row) =>
    row.kind === 'more'
      ? `+${row.count}`
      : `${'  '.repeat(row.level - 1)}${row.kind === 'folder' ? (row.isOpen ? '▾' : '▸') : '·'}${row.name}`,
  );

describe('the tree of the files', () => {
  it('has the folders first, and what is in the ones that are open', () => {
    expect(drawn([])).toEqual(['▸docs', '▸src', '·.env.example', '·b.txt']);
    expect(drawn(['src'])).toEqual([
      '▸docs',
      '▾src',
      '  ▸pages',
      '  ·a9.ts',
      '  ·a10.ts',
      '·.env.example',
      '·b.txt',
    ]);
    expect(drawn(['src/pages'])).toHaveLength(4);
    expect(foldersOf('src/pages/home.ts')).toEqual(['src', 'src/pages']);
    expect(foldersOf('b.txt')).toEqual([]);
  });

  it('says how many more there are in a folder that has too many', () => {
    const many = Array.from({ length: 10_000 }, (_, i) => `many/${i}.txt`);
    const rows = rowsOf(treeOf(many), new Set(['many']));
    expect(rows).toHaveLength(502);
    expect(rows.at(-1)).toEqual({ kind: 'more', path: 'many/…', level: 2, count: 9_500 });
  });

  it('is looked in by words, wherever they are in the path', () => {
    expect(found(paths, 'SRC a').files).toEqual(['src/a9.ts', 'src/a10.ts', 'src/pages/home.ts']);
    expect(found(paths, 'home').files).toEqual(['src/pages/home.ts']);
    expect(found(paths, 'nothing')).toEqual({ files: [], count: 0 });
    const many = Array.from({ length: 300 }, (_, i) => `${i}.txt`);
    expect(found(many, 'txt')).toMatchObject({ count: 300, files: { length: 200 } });
  });
});
