// The conversation that a fake agent holds in a terminal, the same for each of them.
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { drawWhole, type Look } from './whole-screen.ts';

// What a terminal puts around a paste once it is asked to.
const pasteStart = '\x1b[200~';
const pasteEnd = '\x1b[201~';
// biome-ignore lint/suspicious/noControlCharactersInRegex: this is how a terminal says it.
const focus = /\x1b+\[[IO]/g;

/** What is of one agent: what it does of a step, and what its command line has it begin with. */
interface Talker {
  act: (step: Record<string, unknown>) => Promise<string>;
  prompt: string | undefined;
  /** The conversation that it was told to go on with, for the one that names them by itself. */
  resumed?: string | undefined;
  close: () => void;
  /** What it does of its own commands, like "/hooks". */
  commands?: Record<string, () => string>;
  /** Says that it works, or that it does not any more. */
  says?: (isAtWork: boolean) => void;
  /** How its settings have it draw. */
  look: () => Look;
}

/**
 * Reads keys the way the real one does: a paste is one block, Enter validates, Escape interrupts, and both
 * together make a new line. It says what its command line has it begin with, repeats every message it receives, and
 * knows eleven:
 *   {"stop":true}  does one thing with its plugin, see act()
 *   where         prints its command line, its folder, the terminal it believes to be in and its process
 *   say "\\u001b"  prints a JSON string as it is, control characters included
 *   slowly ["a"]  prints a list of strings one after the other, with a pause between them
 *   has NAME      says whether this variable is in its environment
 *   lines 300     prints that many numbered lines
 *   flows 300     prints that many numbered lines, one every millisecond or so
 *   draw          draws as its settings ask: all over the terminal until q, or says that it goes on line after line
 *   work          works until it is interrupted
 *   deaf          stays when its terminal closes, until it is stopped
 *   bye           leaves
 * DUMMY_PROOF_FAKE_AGENT_OWN names a file of what it does by itself, by how the message that has it do so begins, and at its
 * "start". A step {"wait":true} has it stay there until it is started again, and do the rest then. A list of lists: the first time, the second time…
 */
export function talk({ act, prompt, resumed, close, look, commands = {}, says = () => {} }: Talker): void {
  const { stdin, stdout } = process;
  const print = (text: string) => stdout.write(`${text}\r\n`);
  let keys = '';
  let message = '';
  let working = false;
  let whole: ReturnType<typeof drawWhole> | undefined;
  const file = process.env.DUMMY_PROOF_FAKE_AGENT_OWN;
  const own = Object(file ? JSON.parse(readFileSync(file, 'utf8')) : {}) as Record<string, object[]>;
  const keep = () => {
    if (file) writeFileSync(file, JSON.stringify(own));
  };
  const doneFor = (typed: string): object[] => {
    // It was cut in the middle of something: that comes first, whatever it is told.
    const { left } = own;
    if (left) {
      delete own.left;
      keep();
      const isTold = typed.startsWith('/');
      return [{ event: 'UserPromptSubmit' }, ...left, ...(isTold ? [] : doneFor(typed))];
    }
    const all = own[Object.keys(own).find((words) => typed.startsWith(words)) ?? ''] ?? [];
    if (!Array.isArray(all[0])) return all;
    const first = all.shift() as object[];
    // The app may start it again: what is done is not done again.
    keep();
    return first;
  };
  /**
   * Sent back for a box: what the app would have told it to go on with, done once, or the proof of it alone. A commit that
   * was refused is made again, now that the other boxes had their turn.
   */
  const sentBack = (why: string): object[] =>
    [...why.matchAll(/^- ([\w-]+): /gm)].flatMap(([, box]) => {
      const { refused } = own;
      if (box === 'commit' && refused) {
        delete own.refused;
        keep();
        return [...refused, { call: 'prove', input: { box } }];
      }
      const words = Object.keys(own).find((one) => one.endsWith(`: ${box}`)) ?? '';
      const [begins, ...work] = own[words] ?? [];
      const ends = work.pop();
      if (!begins || !ends || work.length === 0) return [{ call: 'prove', input: { box } }];
      own[words] = [begins, ends];
      keep();
      return work;
    });
  const goOn = async (steps: object[], again = 0): Promise<void> => {
    for (const [i, step] of steps.entries()) {
      if ('wait' in step) {
        own.left = steps.slice(i + 1);
        keep();
        appendFileSync(`${file}.log`, 'waits\n');
        return;
      }
      const answered = await act(step as Record<string, unknown>);
      print(answered);
      if ('use' in step && step.use === 'Bash') {
        if (answered.startsWith('refused')) own.refused = [step];
        else delete own.refused;
        keep();
      }
      // The terminal scrolls: what a tool said is found again beside the file.
      if (file)
        appendFileSync(
          `${file}.log`,
          `${JSON.stringify(step).slice(0, 300)}\n→ ${answered.slice(0, 1_500)}\n`,
        );
      // It says that it is done once more when it did what it was sent back to.
      const isSentBack = 'stop' in step && answered.startsWith('refused') && i === steps.length - 1;
      if (isSentBack && again < 3) return goOn([...sentBack(answered), step], again + 1);
    }
  };

  let turns: Promise<unknown> = Promise.resolve();
  /** One turn after the other: what is typed in the middle of one waits for its end, as with the real one. */
  const inTurn = (turn: () => Promise<unknown>) => {
    turns = turns
      .then(() => says(true))
      .then(turn)
      .catch((error: Error) => print(`error: ${error.message}`))
      .then(() => says(false));
  };

  const answer = (): void => {
    const [word, rest] = [message.split(' ', 1)[0], message.slice(message.indexOf(' ') + 1)];
    print('');
    const command = commands[message];
    if (command) {
      print(command());
    } else if (message === 'where') {
      const { TERM_PROGRAM, TERM_PROGRAM_VERSION, COLORTERM, TMUX } = process.env;
      const terminal = [TERM_PROGRAM, TERM_PROGRAM_VERSION, COLORTERM, TMUX];
      print(JSON.stringify({ args: process.argv.slice(2), cwd: process.cwd(), terminal, pid: process.pid }));
    } else if (word === 'say') {
      print(JSON.parse(rest));
    } else if (word === 'slowly') {
      for (const [i, piece] of JSON.parse(rest).entries()) setTimeout(() => stdout.write(piece), 200 * i);
    } else if (word === 'has') {
      print(process.env[rest] ? 'has it' : 'has not');
    } else if (word === 'lines') {
      print(Array.from({ length: Number(rest) }, (_, i) => `line ${i + 1}`).join('\r\n'));
    } else if (word === 'flows') {
      let line = 0;
      const began = performance.now();
      // On Windows, the clock has longer steps: as many lines as there would have been.
      const flow = setInterval(() => {
        const last = Math.min(Number(rest), performance.now() - began);
        do print(`flow ${++line}`);
        while (line < last);
        if (line >= Number(rest)) clearInterval(flow);
      }, 1);
    } else if (message.startsWith('{')) {
      const step = JSON.parse(message) as Record<string, unknown>;
      inTurn(async () => print(await act(step)));
    } else if (message === 'draw') {
      const asked = look();
      if (asked.isWhole)
        whole = drawWhole(
          asked,
          (text) => stdout.write(text),
          () => [stdout.columns, stdout.rows],
          () => {
            whole = undefined;
          },
        );
      else print('line after line');
    } else if (message === 'work') {
      working = true;
      says(true);
      print('working');
    } else if (message === 'deaf') {
      process.on('SIGHUP', () => {});
      setInterval(() => {}, 1_000);
      print('deaf');
    } else if (message === 'bye') {
      print('goodbye');
      close();
      stdin.setRawMode(false).pause();
    } else {
      const typed = message;
      inTurn(() => {
        print(`received ${JSON.stringify(typed.split('\r'))}`);
        return goOn(doneFor(typed));
      });
    }
    message = '';
  };

  if (prompt || own.start) inTurn(() => goOn([...(own.start ?? []), ...(prompt ? doneFor(prompt) : [])]));
  else says(false);
  stdin.setRawMode(true).setEncoding('utf8');
  stdin.on('data', (typed: string) => {
    if (whole) {
      whole.takes(typed);
      return;
    }
    // What a terminal says of its focus is no key. An Escape that is read with it is lost in it, as in the agents, that take
    // both for one sequence, and in the terminal of Windows.
    keys += typed.replace(focus, '');
    while (keys) {
      const end = keys.startsWith(pasteStart) ? keys.indexOf(pasteEnd) : 0;
      // The rest of a paste is still on its way.
      if (end < 0) return;
      const paste = end > 0 ? keys.slice(pasteStart.length, end) : undefined;
      const key = paste === undefined ? ([...keys][0] as string) : keys.slice(0, end + pasteEnd.length);
      keys = keys.slice(key.length);
      if (key === '\x1b' && keys.startsWith('\r')) {
        keys = keys.slice(1);
        message += '\r';
        print('');
      } else if (key === '\x1b') {
        // Alone, the real one would go back in time.
        print(working ? 'interrupted' : 'rewound');
        working = false;
        says(false);
      } else if (key === '\r') {
        answer();
      } else {
        const text = paste ?? key;
        message += text;
        stdout.write(text.replaceAll('\r', '\r\n'));
      }
    }
  });
  stdout.on('resize', () => (whole ? whole.draw() : print(`${stdout.columns}x${stdout.rows}`)));
  // Asks the terminal to mark its pastes.
  print('\x1b[?2004hready');
  if (prompt) print(`begins with ${JSON.stringify(prompt)}`);
  if (resumed) print(`goes on with ${resumed}`);
}
