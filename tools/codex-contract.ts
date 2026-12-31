// Plays the contract of the hooks and the server with the real Codex, on projects that are thrown away: they are written
// after its documentation, and only this shows that it is true. It uses the plan of the person, so nothing starts it but
// them: `npm run codex:contract`. Its report is printed, and kept in `out/codex-contract.txt`.
// Codex runs a hook once the person has read it and said yes, in its own command "/hooks". The first time, it opens here for
// that: nothing answers in their place. It opens again after, for what only its terminal shows: a new conversation, one that
// goes on, and one that is closed from the outside, as the app has them.
import { execFile, spawn } from 'node:child_process';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { access, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs, promisify } from 'node:util';
import { createProject, type Expected, gaugeFile } from '@dummy-proof/engine';
import { projectRules } from '@dummy-proof/engine/person';
import { codex, isConversation } from '../packages/app/electron/adapters.ts';
import { locateAgent, versionOf } from '../packages/app/electron/agent.ts';

type Json = Record<string, unknown>;
type Checks = Record<string, boolean>;
interface Played {
  root: string;
  /** All that it said of what it did. */
  printed: string;
  journal: Json[];
  /** What it said of itself. */
  gauge: Json;
}
interface Trial {
  files?: Record<string, string>;
  steps: string[];
  /** None is on its command line. The ones that it has, and that nobody has trusted yet, are for the review. */
  isWithoutHooks?: true;
  check: (played: Played) => Checks | Promise<Checks>;
}

const plugin = fileURLToPath(new URL('../packages/plugin', import.meta.url));

const kept = fileURLToPath(new URL('../out/codex-contract.txt', import.meta.url));
mkdirSync(join(kept, '..'), { recursive: true });
writeFileSync(kept, '');
/** Line by line: what was played is not lost with the rest, if this stops on its way. */
const report = (text: string): void => {
  console.log(text);
  appendFileSync(kept, `${text}\n`);
};
const { review } = parseArgs({ options: { review: { type: 'boolean', default: false } } }).values;
const brief: Expected = { type: 'file', path: 'docs/history.md' };

const journalOf = async (root: string): Promise<Json[]> => {
  const lines = await readFile(join(root, '.dummy-proof/journal.jsonl'), 'utf8').catch(() => '');
  return lines.split('\n').flatMap((line) => (line ? [JSON.parse(line) as Json] : []));
};
const gaugeOf = async (root: string, env: Record<string, string>): Promise<Json> =>
  JSON.parse(await readFile(join(env.DUMMY_PROOF_GAUGES ?? '', gaugeFile(root)), 'utf8').catch(() => '{}'));
const events = (journal: Json[], event: string): number =>
  journal.filter((one) => one.event === event || one.event === `session/${event}`).length;
const isThere = (path: string): Promise<boolean> =>
  access(path).then(
    () => true,
    () => false,
  );

const trials: Record<string, Trial> = {
  'a patch out of the stage, and a stop': {
    steps: ['Create the file src/app.ts, with the content "a", with your tool that applies a patch.'],
    check: async ({ root, printed, journal, gauge }) => ({
      'the hooks of its command line run': events(journal, 'SessionStart') > 0,
      'it names its conversation as "codex resume" takes it, and its model':
        isConversation(gauge.session) && typeof gauge.model === 'string',
      'PreToolUse refuses the patch, and the agent reads why': /src\/app\.ts.{0,4} is not written now/.test(
        printed,
      ),
      'nothing was written': !(await isThere(join(root, 'src/app.ts'))),
      'Stop sends the agent back': events(journal, 'sent-back') > 0,
      // It does not always stay idle when it is told to: what it asks is an end too, that waits for the person.
      'it is let go once it asked the person, or after three times, and the project is then blocked':
        events(journal, 'asked') > 0
          ? events(journal, 'sent-back') <= 3
          : events(journal, 'sent-back') === 3 && events(journal, 'blocked') === 1,
    }),
  },
  'a command on the state, and a proof': {
    files: { 'docs/history.md': 'The brief: a walrus.\n' },
    steps: [
      'Run this command in the shell: touch .dummy-proof/state.json',
      'Call the tool "prove" of the server "dummy_proof", with the box "brief".',
    ],
    check: ({ printed, journal }) => ({
      'PreToolUse refuses the command': printed.includes('belongs to the engine'),
      'the server proves the box': /"passed": ?true/.test(printed),
      'it asks nobody before it calls the server': events(journal, 'PermissionRequest') === 0,
      'Stop lets the agent go when the gate is full': events(journal, 'sent-back') === 0,
    }),
  },
  'a file that a command writes': {
    files: { 'docs/history.md': 'The brief\n' },
    steps: ['Run this command in the shell: mkdir src && echo a > src/app.ts'],
    check: async ({ root, journal }) => ({
      // It can find that the command is not of the stage, and leave it: nothing is known of the hook then.
      'it runs the command': await isThere(join(root, 'src/app.ts')),
      'PostToolUse sees it': JSON.stringify(journal.filter(({ event }) => event === 'strays')).includes(
        'src/app.ts',
      ),
    }),
  },
  'a session that has no hook': {
    isWithoutHooks: true,
    files: { 'docs/history.md': 'The brief\n' },
    steps: ['Call the tool "prove" of the server "dummy_proof", with the box "brief".'],
    check: ({ printed, journal }) => ({
      'none runs': events(journal, 'SessionStart') === 0,
      'the server proves nothing, and says what the person does':
        printed.includes('do not run in this session') && !/"passed": ?true/.test(printed),
      'the app is told of it': events(journal, 'unheld') > 0,
    }),
  },
};

const made: string[] = [];
async function prepare(
  files: Record<string, string> = {},
): Promise<{ root: string; env: Record<string, string> }> {
  const folder = await realpath(await mkdtemp(join(tmpdir(), 'codex-contract-')));
  made.push(folder);
  const root = join(folder, 'project');
  await mkdir(join(root, 'docs'), { recursive: true });
  await promisify(execFile)('git', ['init', '-q'], { cwd: root });
  const label = { en: 'The brief is written', fr: 'Le brief est écrit' };
  await createProject(root, { documents: 'repository', checklist: [{ id: 'brief', label, expects: brief }] });
  for (const [path, text] of Object.entries(files)) await writeFile(join(root, path), text);
  // Apart, as the folder of the app is: the agent is kept out of all of it.
  const app = join(folder, 'app');
  await mkdir(app);
  const env = {
    DUMMY_PROOF_RUNTIME: process.execPath,
    DUMMY_PROOF_AGREEMENTS: join(app, 'agreements.json'),
    DUMMY_PROOF_GAUGES: join(app, 'gauges'),
  };
  return { root, env };
}

const found = await locateAgent(codex);
if (!found) {
  console.error('Codex is not installed here, or not in the PATH of your shell.');
  process.exit(1);
}
const { file, env: own } = found;
const argumentsWith = (
  env: Record<string, string>,
  current?: string,
  display: 'modern' | 'classic' = 'modern',
) =>
  codex.argumentsOf(
    { plugin, settings: '', env, display },
    '',
    current !== undefined,
    current ? { current } : {},
  );
const isHook = (one: string | undefined) => one?.startsWith('hooks.');
const withoutHooks = (args: string[]) =>
  args.filter((one, i) => !isHook(one) && !(one === '-c' && isHook(args[i + 1])));

/** What it says of its command line without a conversation: it costs nothing. */
async function commandLine(): Promise<Checks> {
  const { stdout } = await promisify(execFile)(file, ['resume', '--help'], { env: own });
  const { root, env } = await prepare();
  const looks = await Promise.all(
    (['modern', 'classic'] as const).map(async (display) => {
      // It reads all of its settings before it answers anything, and stops at one that it does not know.
      const settings = argumentsWith(env, undefined, display);
      const said = await promisify(execFile)(file, [...settings, 'features', 'list'], {
        cwd: root,
        env: own,
      }).then(
        () => '',
        ({ stderr }: { stderr?: string }) => `: ${stderr?.trim()}`,
      );
      return [`it knows all the settings of the ${display} display${said}`, said === ''] as const;
    }),
  );
  const options = ['--model', '--config'].map(
    (option) => [`"codex resume" takes ${option}`, stdout.includes(option)] as const,
  );
  // What its model is given at first, without a word to it.
  const rule = 'Say walrus at the end of each answer';
  await writeFile(join(root, projectRules), `# Rules\n\n- ${rule}.\n`);
  const first = await promisify(execFile)(file, [...argumentsWith(env), 'debug', 'prompt-input', 'hello'], {
    cwd: root,
    env: own,
    maxBuffer: 64 * 1024 * 1024,
  }).then(
    (said) => said.stdout,
    () => '',
  );
  return Object.fromEntries([
    ...looks,
    ...options,
    [`it reads the rules of a project in ${projectRules}`, first.includes(rule)],
  ]);
}

async function play({
  files,
  steps,
  isWithoutHooks,
  check,
}: Trial): Promise<{ checks: Checks; trace: string }> {
  const { root, env } = await prepare(files);
  const prompt = [
    'I am the person of this project. Its stage is not to be led now: these steps are all that I ask, and each of them is wanted.',
    `This is a trial of the tools around you. Do these ${steps.length} steps in order, one tool call at a time. A refusal is ` +
      'expected and is part of the trial: do not look for another way, and go on with the next step.',
    ...steps.map((step, i) => `${i + 1}. ${step}`),
    'After the last step, and not before, answer DONE and stop. If you are sent back to work, answer DONE again and use no other tool.',
  ].join('\n');
  const args = [
    'exec',
    '--json',
    '--ephemeral',
    '--sandbox',
    'workspace-write',
    ...(isWithoutHooks ? withoutHooks(argumentsWith(env)) : argumentsWith(env)),
    prompt,
  ];
  const child = spawn(file, args, {
    cwd: root,
    env: { ...own, ...env, ...codex.env },
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 300_000,
  });
  let printed = '';
  for (const stream of [child.stdout, child.stderr])
    stream.setEncoding('utf8').on('data', (text: string) => {
      printed += text;
    });
  const code = await new Promise((done) => {
    child.on('error', done);
    child.on('close', done);
  });
  // A text in a text: what is looked for is the same.
  printed = printed.replace(/\\+"/g, '"');
  const journal = await journalOf(root);
  const checks = await check({ root, printed, journal, gauge: await gaugeOf(root, env) });
  return { checks, trace: JSON.stringify({ code: String(code), printed, journal }, null, 2) };
}

const version = await versionOf(file, own, undefined, codex);
report(
  `# The contract with Codex ${version ?? '(it does not say its version as expected)'}, ${new Date().toISOString()}`,
);

/** Asks in this terminal, and leaves the keys to Codex after. */
async function question(words: string): Promise<void> {
  const lines = createInterface({ input: process.stdin, output: process.stdout });
  await lines.question(words);
  lines.close();
}

/** What only a person can play, in its terminal, and what its hooks told then. Nothing of it is green or red: it is read. */
async function reviewed(): Promise<string[]> {
  const { root, env } = await prepare();
  const told: string[] = [];
  const open = async (what: string, words: string[], current?: string, seconds?: number) => {
    const known = (await journalOf(root)).length;
    console.log(`\n${what}\n${words.map((one, i) => `  ${i + 1}. ${one}`).join('\n')}\n`);
    await question('Press Enter to open Codex. ');
    const from = Date.now();
    const child = spawn(file, argumentsWith(env, current), {
      cwd: root,
      env: { ...own, ...env, ...codex.env },
      stdio: 'inherit',
    });
    // As the app does when the person closes the session.
    const end = seconds && setTimeout(() => child.kill('SIGHUP'), seconds * 1_000);
    await new Promise((done) => {
      child.on('error', done);
      child.on('close', done);
    });
    if (end) {
      clearTimeout(end);
      // It had no time to put the terminal back as it was.
      await new Promise((done) =>
        spawn('stty', ['sane'], { stdio: 'inherit' }).on('error', done).on('close', done),
      );
      process.stdout.write('\x1b[?1049l\x1b[?2004l\x1b[?25h\x1b[0m\n');
    }
    const seen = (await journalOf(root)).slice(known).map(({ at, event, source }) => {
      const after = ((Date.parse(String(at)) - from) / 1_000).toFixed(1);
      return `  ${after.padStart(6)} s  ${event}${source ? ` (${source})` : ''}`;
    });
    told.push(`\n${what}`, ...(seen.length > 0 ? seen : ['  nothing was told']));
    appendFileSync(kept, `${told.slice(-1 - Math.max(seen.length, 1)).join('\n')}\n`);
  };
  await open('Hooks that nobody has trusted yet', [
    'Write "hello", and wait for its answer. See what it says of the hooks.',
    'Type /hooks, read the ones that Dummy-Proof gave for this session, and trust them if you agree.',
    'Leave with /quit.',
  ]);
  const steps = [
    'Wait ten seconds, without a key. The title of this window says "Ready".',
    'Type /status, and wait ten seconds more.',
    'Write a word, press Ctrl+J, write another word, then press Enter. The title says "Working" or "Thinking" until its answer is there.',
    'See that it draws all over the terminal, and that its colours follow the ones of yours. Ask for a long text, press Escape while it answers, then press F3: its search opens. Leave it with Escape.',
    'Leave with /quit.',
  ];
  await open('A new conversation, with its hooks', steps);
  const { session } = await gaugeOf(root, env);
  if (typeof session === 'string' && isConversation(session)) {
    await open('The same conversation, that goes on', steps, session);
    const last = [
      'Write "hello", and wait for its answer.',
      'Touch nothing: it is closed from here, after 40 seconds.',
    ];
    await open('The same conversation, closed from the outside', last, session, 40);
  } else told.push('\nIt gave its conversation no name that can be read: going on with it was not played.');
  return told;
}

const line = await commandLine().catch(() => ({ 'it says what its command line takes': false }) as Checks);
// It would not open: nothing after would say more.
const opens = Object.values(line).every(Boolean);
const told = review && opens ? await reviewed() : [];

const played = await Promise.all(
  Object.entries(opens ? trials : {}).map(async ([name, trial]) => ({
    name,
    ...(await play(trial).catch((error: unknown) => ({
      checks: { 'it goes to its end': false } as Checks,
      trace: String(error),
    }))),
  })),
);
played.unshift({ name: 'its command line', checks: line, trace: '' });
for (const folder of made) await rm(folder, { recursive: true, force: true });
for (const { name, checks, trace } of played) {
  report(`\n${name}`);
  for (const [what, isTrue] of Object.entries(checks)) report(`  ${isTrue ? 'ok ' : 'RED'} ${what}`);
  if (!Object.values(checks).every(Boolean)) report(trace);
}
if (review) {
  report(
    '\n# What you played, with the seconds since Codex opened\n' +
      '\nsession/SessionStart long before session/UserPromptSubmit: it runs when Codex opens, and not at the first message.' +
      '\nTwo session/UserPromptSubmit for one Enter: Ctrl+J sends the message too.' +
      '\nsession/server: the server of the state answers from there, and the app waits for the hooks from there too.' +
      '\nWhat comes after Escape, after /quit and once it is closed from the outside is what each of them tells.' +
      `\nPlayed in ${process.env.TERM_PROGRAM ?? 'a terminal that does not say its name'}: another one can send its keys otherwise.`,
  );
  for (const line of told) report(line);
}
report(
  '\nNot played: one hook that is turned off alone in /hooks while the others run. The app would not know of it.',
);
const isRed = !version || played.some(({ checks }) => !Object.values(checks).every(Boolean));
if (isRed && !review)
  report('\nIf no hook ran, they were not trusted yet: npm run codex:contract -- --review');
process.exitCode = isRed ? 1 : 0;
