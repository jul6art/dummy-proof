// Stands in for the real agent in every test: it costs nobody's plan, and its answers can be replayed.
// In a terminal it holds a conversation of its own, see talk().
// DUMMY_PROOF_FAKE_AGENT_SCENARIO names a JSON file, a list of steps played in order:
//   { "say": "text" }     prints a line
//   { "expect": "text" }  waits for a line, and fails if it is another one
import { readFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';

// What a terminal puts around a paste once it is asked to.
const pasteStart = '\x1b[200~';
const pasteEnd = '\x1b[201~';

async function play(file: string): Promise<void> {
  const scenario = JSON.parse(await readFile(file, 'utf8')) as Record<string, unknown>[];
  const input = createInterface({ input: process.stdin });
  const typed = input[Symbol.asyncIterator]();
  try {
    for (const step of scenario) {
      if (typeof step.say === 'string') {
        console.log(step.say);
      } else if (typeof step.expect === 'string') {
        const line = await typed.next();
        if (line.done) throw new Error(`expected "${step.expect}", the input ended`);
        if (line.value !== step.expect) throw new Error(`expected "${step.expect}", read "${line.value}"`);
      } else {
        throw new Error(`unknown step ${JSON.stringify(step)}`);
      }
    }
  } finally {
    input.close();
  }
}

/**
 * Reads keys the way the real one does: a paste is one block, Enter validates, Escape interrupts, and both
 * together make a new line. It repeats every message it receives, and knows eight:
 *   where         prints its command line, its folder, the terminal it believes to be in and its process
 *   say "\\u001b"  prints a JSON string as it is, control characters included
 *   slowly ["a"]  prints a list of strings one after the other, with a pause between them
 *   has NAME      says whether this variable is in its environment
 *   lines 300     prints that many numbered lines
 *   work          works until it is interrupted
 *   deaf          stays when its terminal closes, until it is stopped
 *   bye           leaves
 */
function talk(): void {
  const { stdin, stdout } = process;
  const print = (text: string) => stdout.write(`${text}\r\n`);
  let keys = '';
  let message = '';
  let working = false;

  const answer = (): void => {
    const [word, rest] = [message.split(' ', 1)[0], message.slice(message.indexOf(' ') + 1)];
    print('');
    if (message === 'where') {
      const { TERM_PROGRAM, TERM_PROGRAM_VERSION, COLORTERM, TMUX } = process.env;
      const terminal = [TERM_PROGRAM, TERM_PROGRAM_VERSION, COLORTERM, TMUX];
      print(JSON.stringify({ args: process.argv.slice(2), cwd: process.cwd(), terminal, pid: process.pid }));
    } else if (word === 'say') {
      print(JSON.parse(rest));
    } else if (word === 'slowly') {
      for (const [i, piece] of JSON.parse(rest).entries()) setTimeout(() => stdout.write(piece), 40 * i);
    } else if (word === 'has') {
      print(process.env[rest] ? 'has it' : 'has not');
    } else if (word === 'lines') {
      print(Array.from({ length: Number(rest) }, (_, i) => `line ${i + 1}`).join('\r\n'));
    } else if (message === 'work') {
      working = true;
      print('working');
    } else if (message === 'deaf') {
      process.on('SIGHUP', () => {});
      setInterval(() => {}, 1_000);
      print('deaf');
    } else if (message === 'bye') {
      print('goodbye');
      stdin.setRawMode(false).pause();
    } else {
      print(`received ${JSON.stringify(message.split('\r'))}`);
    }
    message = '';
  };

  stdin.setRawMode(true).setEncoding('utf8');
  stdin.on('data', (typed: string) => {
    keys += typed;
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
      } else if (key === '\r') {
        answer();
      } else {
        const text = paste ?? key;
        message += text;
        stdout.write(text.replaceAll('\r', '\r\n'));
      }
    }
  });
  stdout.on('resize', () => print(`${stdout.columns}x${stdout.rows}`));
  // Asks the terminal to mark its pastes.
  print('\x1b[?2004hready');
}

const scenario = process.env.DUMMY_PROOF_FAKE_AGENT_SCENARIO;
if (process.argv.includes('--version')) {
  // The words of the real one: the app reads them. No real version is 0.0.0.
  console.log('0.0.0 (Claude Code)');
} else if (scenario) {
  // No process.exit(): it can cut what is still being written to a pipe.
  await play(scenario).catch((error: Error) => {
    console.error(`fake agent: ${error.message}`);
    process.exitCode = 1;
  });
} else if (process.stdin.isTTY) {
  talk();
}
