// An agent that draws all over the terminal and has the mouse, as the real ones do when their settings ask for it
// (Claude Code, fullscreen; Codex, alternate screen: their documentation, read on 2026-12-28).

/** How its settings have it draw. `colours`: the ones of its theme, by what they are for. */
export interface Look {
  isWhole: boolean;
  colours: Record<string, string>;
  /** What opens its search: the key that opens the whole conversation first, when it has one. */
  search: { opens?: string; key: string };
}

const names = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white'];

/** What prints in a colour of a theme: one of the sixteen first by its name, or any one by its number. */
function painted(colour: string | undefined, text: string, isBehind = false): string {
  const number = colour?.match(/^ansi256\((\d+)\)$/)?.[1];
  if (number) return `\x1b[${isBehind ? 48 : 38};5;${number}m${text}\x1b[${isBehind ? 49 : 39}m`;
  const [, name = '', bright] = colour?.match(/^ansi:([a-z]+)(Bright)?$/) ?? [];
  const at = names.indexOf(name);
  if (at < 0) throw new Error(`not a colour of the terminal: ${colour}`);
  return `\x1b[${at + (bright ? 90 : 30) + (isBehind ? 10 : 0)}m${text}\x1b[${isBehind ? 49 : 39}m`;
}

/** What the person sent before, the last one at the end. */
const sent = ['book a table for two', 'now with the free hours', 'add the booking page'];

const long = Array.from({ length: 5 }, (_, i) => `    ✓ books the slot ${i + 1}`);

/** Draws until it is told to leave, and gives back what takes the keys. It says nothing of its own of a key it does not know. */
export function drawWhole(
  { colours, search }: Look,
  write: (text: string) => void,
  size: () => [columns: number, rows: number],
  leave: () => void,
): { takes(keys: string): void; draw(): void } {
  let isOpen = false;
  /** The whole conversation is open, at one of the messages of the person: from the last one, up. */
  let transcript = false;
  let at = 0;
  let field = '';
  let searched: string | undefined;
  let pressed: string | undefined;
  let isCopied = false;
  // The theme names the colour of its own marks after the agent.
  const { claude: mark } = colours;
  const draw = () => {
    const [columns, rows] = size();
    const fold = isOpen ? long : [painted(colours.inactive, '    … 5 lines, click to open them')];
    const lines = [
      `${painted(mark, '●')} The booking page is ready. This is what changed:`,
      '',
      painted(colours.userMessageBackground, ' > add the booking page'.padEnd(columns), true),
      '',
      `${painted(colours.success, '●')} Ran the tests`,
      ...fold,
      '',
      `${painted(colours.success, '●')} Updated booking.ts`,
      painted(colours.diffRemoved, "  12 - const slots = 'none';".padEnd(columns), true),
      [
        painted(colours.diffAdded, '  12 + const slots = ', true),
        painted(colours.diffAddedWord, 'freeOf(day)', true),
        painted(colours.diffAdded, ' '.repeat(Math.max(0, columns - 32)), true),
      ].join(''),
    ];
    const edge = (left: string, right: string) =>
      painted(colours.promptBorder, `${left}${'─'.repeat(columns - 2)}${right}`);
    const side = painted(colours.promptBorder, '│');
    const said = searched === undefined ? field || 'type a message' : `search: ${searched}`;
    const input = `${side} > ${said}`;
    write('\x1b[?2026h\x1b[2J');
    const shown = transcript && at > 0 ? [` > ${sent.at(-at)}`, '', '● answered at length', ''] : [];
    for (const [i, line] of [...shown, ...lines].slice(0, rows - 4).entries())
      write(`\x1b[${i + 1};1H${line}`);
    write(
      `\x1b[${rows - 3};1H${edge('╭', '╮')}\x1b[${rows - 2};1H${input}\x1b[${rows - 2};${columns}H${side}`,
    );
    write(`\x1b[${rows - 1};1H${edge('╰', '╯')}`);
    write(
      `\x1b[${rows};1H${painted(colours.inactive, transcript ? '  Showing the transcript · ctrl+o to go back' : isCopied ? '  copied' : '  ready')}`,
    );
    write('\x1b[?2026l');
  };
  // Its own screen, the mouse and its place by numbers.
  write('\x1b[?1049h\x1b[?1000;1002;1006h\x1b[?25l');
  draw();
  return {
    draw,
    takes(keys) {
      // Pressed and let go in one instant, both can come at once.
      const mouse = [...keys.matchAll(/\[<0;(\d+;\d+)([Mm])/g)];
      if (mouse.length > 0) {
        for (const [, place, end] of mouse) {
          if (end === 'M') pressed = place;
          else if (place === pressed) isOpen = !isOpen;
          // It copies what was selected, by the terminal: there is nothing else for it on this system.
          else {
            write(`\x1b]52;c;${Buffer.from('const slots = freeOf(day)').toString('base64')}\x07`);
            isCopied = true;
          }
        }
      } else if (keys === search.opens) {
        [transcript, at, searched] = [!transcript, 0, undefined];
      } else if (transcript && searched !== undefined && (keys === '\r' || keys === '\x1b')) {
        searched = undefined;
      } else if (transcript && searched === undefined && ['q', '\x1b', '\x03'].includes(keys)) {
        [transcript, at] = [false, 0];
      } else if (transcript && searched === undefined && (keys === '{' || keys === '}')) {
        at = Math.min(sent.length, Math.max(0, at + (keys === '{' ? 1 : -1)));
      } else if (keys === search.key && (transcript || !search.opens)) {
        searched = '';
      } else if (keys === 'q' && searched === undefined && !field) {
        write('\x1b[?1000;1002;1006l\x1b[?25h\x1b[?1049l');
        leave();
        return;
      } else if (searched !== undefined && !keys.startsWith('\x1b')) {
        searched += keys;
      } else if (!transcript && keys >= ' ') {
        field += keys;
      }
      draw();
    },
  };
}
