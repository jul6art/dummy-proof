import { Terminal } from '@xterm/xterm';
import { widthOf, widths } from './widths';

describe('the width of a character', () => {
  it.each([
    ['a', 1],
    ['é', 1],
    ['─', 1],
    ['✓', 1],
    ['●', 1],
    ['日', 2],
    ['한', 2],
    ['！', 2],
    ['🙂', 2],
    ['✅', 2],
    ['🚀', 2],
    ['\u0301', 0],
    ['\u200d', 0],
    ['\ufe0f', 0],
    ['\x07', 0],
  ])('%s takes %d', (character, width) => {
    expect(widthOf(character.codePointAt(0) as number)).toBe(width);
  });

  it.each([
    ['⚠️', 2],
    ['✔️', 2],
    ['❤️', 2],
    ['1️⃣', 2],
    ['🇫🇷', 2],
    ['🇫🇷🇱🇺', 4],
    ['👍🏽', 2],
    ['👨‍👩‍👧', 2],
    ['👩🏽‍💻', 2],
    ['🙂🙂', 4],
    ['12', 2],
    ['⚠', 1],
    ['e\u0301', 1],
  ])('%s takes %d in all', async (sign, width) => {
    const terminal = new Terminal({ cols: 20, rows: 2, allowProposedApi: true });
    terminal.unicode.register(widths);
    terminal.unicode.activeVersion = widths.version;
    await new Promise<void>((done) => terminal.write(`${sign}|`, done));
    const line = terminal.buffer.active.getLine(0);
    expect(line?.getCell(width)?.getChars()).toBe('|');
    expect(line?.translateToString(true)).toBe(`${sign}|`);
  });

  it('keeps an accent with its letter, and the next column where the agent puts it', async () => {
    const terminal = new Terminal({ cols: 20, rows: 2, allowProposedApi: true });
    terminal.unicode.register(widths);
    terminal.unicode.activeVersion = widths.version;
    await new Promise<void>((done) => terminal.write('e\u0301🙂|', done));
    const line = terminal.buffer.active.getLine(0);
    expect(line?.getCell(0)?.getChars()).toBe('e\u0301');
    expect(line?.getCell(1)?.getWidth()).toBe(2);
    expect(line?.getCell(3)?.getChars()).toBe('|');
  });
});
