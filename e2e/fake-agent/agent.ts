// Stands in for the real agent in every test: it costs nobody's plan, and its answers can be replayed.
// In a terminal it holds a conversation of its own, see talk().
// DUMMY_PROOF_FAKE_AGENT_SCENARIO names a JSON file, a list of steps played in order:
//   { "say": "text" }     prints a line
//   { "expect": "text" }  waits for a line, and fails if it is another one
//   and what an agent does with the plugin of its command line, see act()
import { execSync } from 'node:child_process';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { createInterface } from 'node:readline';
import { type Outcome, Plugin } from './plugin.ts';

// What a terminal puts around a paste once it is asked to.
const pasteStart = '\x1b[200~';
const pasteEnd = '\x1b[201~';

const flag = process.argv.indexOf('--plugin-dir');
let loaded: Plugin | undefined;
/** The plugin of its command line, loaded the first time it is of use. */
function plugin(): Plugin {
  if (flag < 0) throw new Error('no plugin on the command line');
  loaded ??= new Plugin(process.argv[flag + 1] ?? '', process.cwd());
  return loaded;
}

const told = ({ refused, context }: Outcome, otherwise: string): string =>
  refused === undefined ? (context ?? otherwise) : `refused: ${refused}`;

const after = (option: string) => {
  const at = process.argv.indexOf(option);
  return at < 0 ? undefined : process.argv[at + 1];
};

/** What the line of the settings of its command line prints, after its documentation (statusline, read on 2026-12-27). */
function statusLine(numbers: object): string {
  const { statusLine } = JSON.parse(readFileSync(after('--settings') ?? '', 'utf8'));
  const [folder, session_id] = [process.cwd(), after('--session-id') ?? after('--resume')];
  const said = {
    session_id,
    cwd: folder,
    workspace: { current_dir: folder, project_dir: folder },
    ...numbers,
  };
  return execSync(statusLine.command, { input: JSON.stringify(said), encoding: 'utf8' }).trimEnd();
}

/**
 * Does one thing the real agent does, and says what came of it:
 *   { "use": "Write", "input": {…} }       uses one of its own tools, if no hook refuses; "about": what it tells of its session
 *   { "stop": true, "with": {} }           ends its turn, if no hook sends it back
 *   { "event": "SessionStart", "with": {} } tells the hooks of anything else
 *   { "status": {…} }                       has its status line run, with these numbers
 *   { "tools": true }                      lists the tools of the server
 *   { "call": "prove", "input": {…} }      calls one of them
 */
async function act(step: Record<string, unknown>): Promise<string> {
  const input = Object(step.input) as Record<string, unknown>;
  if (typeof step.use === 'string') {
    const outcome = await plugin().tell(
      'PreToolUse',
      { ...Object(step.about), tool_name: step.use, tool_input: input },
      step.use,
    );
    if (outcome.refused !== undefined) return told(outcome, '');
    if (step.use === 'Write') {
      // The real one makes the folders of the file.
      await mkdir(dirname(String(input.file_path)), { recursive: true });
      await writeFile(String(input.file_path), String(input.content));
    }
    if (step.use === 'Bash') execSync(String(input.command), { stdio: 'ignore' });
    // Nobody is started: it says with what one would have been.
    if (step.use === 'Agent') return `started ${JSON.stringify(outcome.input ?? input)}`;
    const done = outcome.isAllowed ? 'done, and nobody was asked' : 'done';
    return told(await plugin().tell('PostToolBatch', { tool_calls: [] }), done);
  }
  if (step.stop) {
    const about = { stop_hook_active: false, ...Object(step.with) };
    return told(await plugin().tell('Stop', about), 'stopped');
  }
  if (typeof step.event === 'string') return told(await plugin().tell(step.event, Object(step.with)), 'told');
  if (step.status) return statusLine(Object(step.status));
  if (step.tools) return JSON.stringify(await plugin().request('tools/list', {}));
  if (typeof step.call === 'string') {
    return JSON.stringify(await plugin().request('tools/call', { name: step.call, arguments: input }));
  }
  throw new Error(`unknown step ${JSON.stringify(step)}`);
}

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
        console.log(await act(step));
      }
    }
  } finally {
    input.close();
    loaded?.close();
  }
}

/**
 * Reads keys the way the real one does: a paste is one block, Enter validates, Escape interrupts, and both
 * together make a new line. It says what its command line has it begin with, repeats every message it receives, and
 * knows ten:
 *   {"stop":true}  does one thing with its plugin, see act()
 *   where         prints its command line, its folder, the terminal it believes to be in and its process
 *   say "\\u001b"  prints a JSON string as it is, control characters included
 *   slowly ["a"]  prints a list of strings one after the other, with a pause between them
 *   has NAME      says whether this variable is in its environment
 *   lines 300     prints that many numbered lines
 *   flows 300     prints that many numbered lines, one every millisecond or so
 *   work          works until it is interrupted
 *   deaf          stays when its terminal closes, until it is stopped
 *   bye           leaves
 * DUMMY_PROOF_FAKE_AGENT_OWN names a file of what it does by itself, by how the message that has it do so begins, and at its
 * "start". A step {"wait":true} has it stay there until it is started again, and do the rest then. A list of lists: the first time, the second time…
 */
function talk(): void {
  const { stdin, stdout } = process;
  const print = (text: string) => stdout.write(`${text}\r\n`);
  let keys = '';
  let message = '';
  let working = false;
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
  /** Sent back for a box: what the app would have told it to go on with, done once, or the proof of it alone. */
  const sentBack = (why: string): object[] =>
    [...why.matchAll(/^- ([\w-]+): /gm)].flatMap(([, box]) => {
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
    turns = turns.then(turn).catch((error: Error) => print(`error: ${error.message}`));
  };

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
      for (const [i, piece] of JSON.parse(rest).entries()) setTimeout(() => stdout.write(piece), 200 * i);
    } else if (word === 'has') {
      print(process.env[rest] ? 'has it' : 'has not');
    } else if (word === 'lines') {
      print(Array.from({ length: Number(rest) }, (_, i) => `line ${i + 1}`).join('\r\n'));
    } else if (word === 'flows') {
      let line = 0;
      const flow = setInterval(() => {
        print(`flow ${++line}`);
        if (line === Number(rest)) clearInterval(flow);
      }, 1);
    } else if (message.startsWith('{')) {
      const step = JSON.parse(message) as Record<string, unknown>;
      inTurn(async () => print(await act(step)));
    } else if (message === 'work') {
      working = true;
      print('working');
    } else if (message === 'deaf') {
      process.on('SIGHUP', () => {});
      setInterval(() => {}, 1_000);
      print('deaf');
    } else if (message === 'bye') {
      print('goodbye');
      loaded?.close();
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

  const session = process.argv.indexOf('--session-id');
  const prompt = session < 0 ? undefined : process.argv[session + 2];
  inTurn(() => goOn([...(own.start ?? []), ...(prompt ? doneFor(prompt) : [])]));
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
  if (prompt) print(`begins with ${JSON.stringify(prompt)}`);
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
