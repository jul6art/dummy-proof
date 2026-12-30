import { Terminal } from '@xterm/xterm';
import { find } from './find';
import { widths } from './widths';

async function printed(text: string, cols = 20): Promise<Terminal> {
  const terminal = new Terminal({ cols, rows: 5, scrollback: 10_000, allowProposedApi: true });
  terminal.unicode.register(widths);
  terminal.unicode.activeVersion = widths.version;
  await new Promise<void>((done) => terminal.write(text, done));
  return terminal;
}

describe('finding words in a terminal', () => {
  it('gives every place, whatever the case, from the oldest line to the last', async () => {
    const { buffer } = await printed('Test one\r\nnothing\r\na test, a TEST\r\n');
    expect(find(buffer.active, 'test')).toEqual([
      { row: 0, column: 0, length: 4 },
      { row: 2, column: 2, length: 4 },
      { row: 2, column: 10, length: 4 },
    ]);
  });

  it('follows a long line over the rows it takes', async () => {
    const { buffer } = await printed(`${'x'.repeat(17)}folded end`);
    expect(find(buffer.active, 'folded')).toEqual([{ row: 0, column: 17, length: 6 }]);
    expect(find(buffer.active, 'end')).toEqual([{ row: 1, column: 4, length: 3 }]);
  });

  it('counts the wide characters for the two places they take', async () => {
    const { buffer } = await printed('日本 été 🙂 ok');
    expect(find(buffer.active, 'été')).toEqual([{ row: 0, column: 5, length: 3 }]);
    expect(find(buffer.active, '本')).toEqual([{ row: 0, column: 2, length: 2 }]);
    expect(find(buffer.active, 'ok')).toEqual([{ row: 0, column: 12, length: 2 }]);
  });

  it('does not join two lines, and finds nothing for nothing', async () => {
    const { buffer } = await printed('one\r\ntwo');
    expect(find(buffer.active, 'onetwo')).toEqual([]);
    expect(find(buffer.active, '')).toEqual([]);
    expect(find(buffer.active, 'a.c')).toEqual([]);
  });

  it('answers at once in the longest history a terminal keeps', async () => {
    const { buffer } = await printed(`${'some words of the agent\r\n'.repeat(12_000)}needle`, 100);
    const start = performance.now();
    expect(find(buffer.active, 'needle')).toHaveLength(1);
    expect(find(buffer.active, 'agent').length).toBeGreaterThan(9_000);
    // Some thirty milliseconds, and up to a second on a machine that has too much to do.
    expect(performance.now() - start).toBeLessThan(4_000);
  });
});
