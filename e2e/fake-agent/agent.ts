// Stands in for the real agent in every test: it costs nobody's plan, and its answers can be replayed.
// In a terminal it holds a conversation of its own, see talk().
// DUMMY_PROOF_FAKE_AGENT_SCENARIO names a JSON file, a list of steps played in order:
//   { "say": "text" }     prints a line
//   { "expect": "text" }  waits for a line, and fails if it is another one
//   and what an agent does with the plugin of its command line, see act()
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { isUnstarted, type Outcome, Plugin } from './plugin.ts';
import { talk } from './talk.ts';
import type { Look } from './whole-screen.ts';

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

/** The shell of its lines, and of its commands: on Windows, the one of Git when it is there, or PowerShell. */
function shell(line: string): [file: string, args: string[]] {
  if (process.platform !== 'win32') return ['/bin/sh', ['-c', line]];
  const bash = 'C:\\Program Files\\Git\\bin\\bash.exe';
  return existsSync(bash) ? [bash, ['-c', line]] : ['powershell.exe', ['-NoProfile', '-Command', line]];
}

/** Runs a line, and says what it prints. */
function runIn([file, args]: ReturnType<typeof shell>, input = ''): string {
  for (let tries = 1; ; tries++) {
    const { status, stdout, stderr, error } = spawnSync(file, args, { input, encoding: 'utf8' });
    if (status === 0) return stdout;
    if (tries === 5 || !isUnstarted(status, stdout + stderr))
      throw error ?? new Error(`It ended with ${status}: ${[file, ...args].join(' ')}\n${stderr}`);
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100 * tries);
  }
}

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
  return runIn(shell(statusLine.command), JSON.stringify(said)).trimEnd();
}

/** How the settings of its command line have it draw. A theme of a plugin is a file of it, by its name. */
function look(): Look {
  const { tui, theme = '' } = JSON.parse(readFileSync(after('--settings') ?? '', 'utf8'));
  const file = theme.match(/^custom:dummy-proof:([\w-]+)$/)?.[1];
  const path = file && join(after('--plugin-dir') ?? '', 'themes', `${file}.json`);
  const colours = path ? JSON.parse(readFileSync(path, 'utf8')).overrides : {};
  return { isWhole: tui === 'fullscreen', colours, search: { opens: '\x0f', key: '/' } };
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
    if (step.use === 'Bash') runIn(shell(String(input.command)));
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

let isBegun = false;
/** The same, in a session: the real one tells its hooks that it begins before it calls any tool. */
async function actInSession(step: Record<string, unknown>): Promise<string> {
  if (step.call && !isBegun) await act({ event: 'SessionStart', with: { source: 'startup' } });
  isBegun ||= Boolean(step.call ?? step.event);
  return act(step);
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

const scenario = process.env.DUMMY_PROOF_FAKE_AGENT_SCENARIO;
if (process.argv.includes('--version')) {
  // The words of the real one: the app reads them. It is one that
  // the plugin takes, and no real one has this number.
  console.log('2.1.9999 (Claude Code)');
} else if (scenario) {
  // No process.exit(): it can cut what is still being written to a pipe.
  await play(scenario).catch((error: Error) => {
    console.error(`fake agent: ${error.message}`);
    process.exitCode = 1;
  });
} else if (process.stdin.isTTY) {
  const session = process.argv.indexOf('--session-id');
  const prompt = session < 0 ? undefined : process.argv[session + 2];
  talk({ act: actInSession, prompt, look, close: () => loaded?.close() });
}
