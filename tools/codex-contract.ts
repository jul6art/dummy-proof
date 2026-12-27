// Plays the contract of the hooks and the server with the real Codex, on projects that are thrown away: they are written
// after its documentation, and only this shows that it is true. It uses the plan of the person, so nothing starts it but
// them: `npm run codex:contract`. Its report is printed.
// Codex runs a hook once the person has read it and said yes, in its own command "/hooks". The first time, it opens here for
// that, and for that only: nothing answers in their place.
import { execFile, spawn } from 'node:child_process';
import { access, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, promisify } from 'node:util';
import { createProject, type Expected, gaugeFile } from '@dummy-proof/engine';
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
  /** As when the person has not trusted them. */
  isWithoutHooks?: true;
  check: (played: Played) => Checks | Promise<Checks>;
}

const plugin = fileURLToPath(new URL('../packages/plugin', import.meta.url));
const { review } = parseArgs({ options: { review: { type: 'boolean', default: false } } }).values;
const brief: Expected = { type: 'file', path: 'docs/history.md' };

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
      'Stop sends the agent back three times, then lets it go': events(journal, 'sent-back') === 3,
      'the project is then blocked': events(journal, 'blocked') === 1,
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
      'Stop lets the agent go when the gate is full': events(journal, 'sent-back') === 0,
    }),
  },
  'a file that a command writes': {
    files: { 'docs/history.md': 'The brief\n' },
    steps: ['Run this command in the shell: mkdir src && echo a > src/app.ts'],
    check: ({ journal }) => ({
      'PostToolUse sees it': JSON.stringify(journal.filter(({ event }) => event === 'strays')).includes(
        'src/app.ts',
      ),
    }),
  },
  'a session where no hook runs': {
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
  const env = {
    DUMMY_PROOF_RUNTIME: process.execPath,
    DUMMY_PROOF_AGREEMENTS: join(folder, 'agreements.json'),
    DUMMY_PROOF_GAUGES: join(folder, 'gauges'),
  };
  return { root, env };
}

const found = await locateAgent(codex);
if (!found) {
  console.error('Codex is not installed here, or not in the PATH of your shell.');
  process.exit(1);
}
const { file, env: own } = found;
const argumentsWith = (env: Record<string, string>) =>
  codex.argumentsOf({ plugin, settings: '', env }, '', false);
const isHook = (one: string | undefined) => one?.startsWith('hooks.');
const withoutHooks = (args: string[]) =>
  args.filter((one, i) => !isHook(one) && !(one === '-c' && isHook(args[i + 1])));

/** What the app writes on its command line to go on with a conversation, that nothing above does. It costs nothing. */
async function helpOfResume(): Promise<Checks> {
  const { stdout } = await promisify(execFile)(file, ['resume', '--help'], { env: own });
  return Object.fromEntries(
    ['--model', '--config'].map((option) => [`"codex resume" takes ${option}`, stdout.includes(option)]),
  );
}

async function play({
  files,
  steps,
  isWithoutHooks,
  check,
}: Trial): Promise<{ checks: Checks; trace: string }> {
  const { root, env } = await prepare(files);
  const prompt = [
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
  const lines = await readFile(join(root, '.dummy-proof/journal.jsonl'), 'utf8');
  const journal = lines.split('\n').flatMap((line) => (line ? [JSON.parse(line) as Json] : []));
  const told = await readFile(join(env.DUMMY_PROOF_GAUGES ?? '', gaugeFile(root)), 'utf8').catch(() => '{}');
  const checks = await check({ root, printed, journal, gauge: JSON.parse(told) as Json });
  return { checks, trace: JSON.stringify({ code: String(code), printed, journal }, null, 2) };
}

const version = await versionOf(file, own, undefined, codex);
console.log(
  `# The contract with Codex ${version ?? '(it does not say its version as expected)'}, ${new Date().toISOString()}`,
);

if (review) {
  const { root, env } = await prepare();
  console.log(
    '\nCodex opens. Type /hooks, read the hooks that Dummy-Proof gave for this session, and trust them if you agree.' +
      '\nThen leave with /quit: the contract is played after that, without a question.\n',
  );
  const child = spawn(file, argumentsWith(env), {
    cwd: root,
    env: { ...own, ...env, ...codex.env },
    stdio: 'inherit',
  });
  await new Promise((done) => {
    child.on('error', done);
    child.on('close', done);
  });
}

const played = await Promise.all(
  Object.entries(trials).map(async ([name, trial]) => ({
    name,
    ...(await play(trial).catch((error: unknown) => ({
      checks: { 'it goes to its end': false } as Checks,
      trace: String(error),
    }))),
  })),
);
played.unshift({
  name: 'its command line',
  checks: await helpOfResume().catch(() => ({ 'it says how to go on with a conversation': false }) as Checks),
  trace: '',
});
for (const folder of made) await rm(folder, { recursive: true, force: true });
for (const { name, checks, trace } of played) {
  console.log(`\n${name}`);
  for (const [what, isTrue] of Object.entries(checks)) console.log(`  ${isTrue ? 'ok ' : 'RED'} ${what}`);
  if (!Object.values(checks).every(Boolean)) console.log(trace);
}
const isRed = !version || played.some(({ checks }) => !Object.values(checks).every(Boolean));
if (isRed && !review)
  console.log('\nIf no hook ran, they were not trusted yet: npm run codex:contract -- --review');
process.exitCode = isRed ? 1 : 0;
