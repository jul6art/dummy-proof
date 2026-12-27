import { Terminal } from '@xterm/xterm';
import { addressesOn } from './addresses';
import { widths } from './widths';

async function printed(text: string, cols = 40) {
  const terminal = new Terminal({ cols, rows: 5, scrollback: 100, allowProposedApi: true });
  terminal.unicode.register(widths);
  terminal.unicode.activeVersion = widths.version;
  await new Promise<void>((done) => terminal.write(text, done));
  return (row: number) => addressesOn(terminal.buffer.active, row);
}

describe('the addresses that the agent writes', () => {
  it('are found with their place, without what ends the sentence', async () => {
    const on = await printed('Go to http://localhost:3000/a, (or b).\r\nNothing: file:///etc/hosts');
    expect(on(0)).toEqual([
      { text: 'http://localhost:3000/a', range: { start: { x: 7, y: 1 }, end: { x: 29, y: 1 } } },
    ]);
    expect(on(1)).toEqual([]);
    expect(on(4)).toEqual([]);
  });

  it('go on over the rows that a long one takes, and stop at the frame around them', async () => {
    const on = await printed('│https://clinic.localhost/appointments│ 日 HTTPS://a.test!', 20);
    const long = {
      text: 'https://clinic.localhost/appointments',
      range: { start: { x: 2, y: 1 }, end: { x: 18, y: 2 } },
    };
    for (const row of [0, 1, 2])
      expect(on(row)).toEqual([
        long,
        { text: 'HTTPS://a.test', range: { start: { x: 4, y: 3 }, end: { x: 17, y: 3 } } },
      ]);
  });
});
