import { linesOfChange } from './diff';

const text = (before: string | undefined, after: string) =>
  linesOfChange(before, after).map((line) =>
    line.kind === 'skipped'
      ? `… ${line.count}`
      : `${{ same: ' ', added: '+', removed: '-' }[line.kind]}${line.text}`,
  );

describe('what a file would become', () => {
  it('is all of a new one', () => {
    expect(text(undefined, 'a\n\nb\n')).toEqual(['+a', '+', '+b']);
    expect(text(undefined, 'a')).toEqual(['+a']);
  });

  it('is the lines that go and the ones that come, with a few around them', () => {
    const before = Array.from({ length: 12 }, (_, i) => `line ${i}`);
    const after = before.with(5, 'other').toSpliced(6, 1);
    expect(text(before.join('\n'), after.join('\n'))).toEqual([
      '… 2',
      ' line 2',
      ' line 3',
      ' line 4',
      '-line 5',
      '-line 6',
      '+other',
      ' line 7',
      ' line 8',
      ' line 9',
      '… 2',
    ]);
    expect(text('a\nb\nc\n', 'a\nc\nb\n')).toHaveLength(5);
  });

  it('shows an end of line that is another, and one that is missing', () => {
    expect(text('a\r\n', 'a\n')).toEqual(['-a\r', '+a', ' ']);
    expect(text('a', 'a\n')).toEqual([' a', '+']);
    expect(text('a\n', 'a\n')).toEqual(['… 2']);
  });

  it('gives back both texts, whatever they are, and does not hang on two long ones', () => {
    let seed = 7;
    const random = (below: number) => {
      seed = (seed * 48_271) % 2_147_483_647;
      return seed % below;
    };
    for (let round = 0; round < 200; round++) {
      const some = () => Array.from({ length: random(9) }, () => 'abc'[random(3)]).join('\n');
      const [before, after] = [some(), some()];
      const lines = linesOfChange(`${before}\n\n\n\n!`, `${after}\n\n\n\n?`);
      const side = (kind: string) =>
        lines
          .flatMap((one) => (one.kind !== 'skipped' && ['same', kind].includes(one.kind) ? [one.text] : []))
          .join('\n');
      const cut = lines.some(({ kind }) => kind === 'skipped');
      if (!cut) expect([side('removed'), side('added')]).toEqual([`${before}\n\n\n\n!`, `${after}\n\n\n\n?`]);
    }
    const long = (sign: string) => Array.from({ length: 5_000 }, (_, i) => `${sign}${i}`).join('\n');
    expect(linesOfChange(long('a'), long('b'))).toHaveLength(10_000);
  });

  it('says what little has changed in two long ones', () => {
    // Every second line is an empty one, as in a code: no place to know a text by.
    const before = Array.from({ length: 12_000 }, (_, i) => (i % 2 ? '' : `line ${i}`));
    const after = before.with(10, 'first').toSpliced(6_000, 2).with(11_900, 'last');
    const started = performance.now();
    const lines = linesOfChange(before.join('\n'), after.join('\n'));
    expect(performance.now() - started).toBeLessThan(2_000);
    const of = (kind: string) =>
      lines.flatMap((one) => (one.kind === kind && 'text' in one ? [one.text] : []));
    expect(of('added')).toEqual(['first', 'last']);
    expect(of('removed')).toHaveLength(4);
    expect(of('removed')).toEqual(expect.arrayContaining(['line 10', 'line 6000', 'line 11902']));
  });
});
