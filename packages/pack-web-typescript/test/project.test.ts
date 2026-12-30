import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createProject,
  endReview,
  fieldsOfStack,
  gateOf,
  gatesOf,
  identityOf,
  kitOf,
  noteStrays,
  offeredOf,
  outputOf,
  type Project,
  packsOf,
  printedFor,
  prove,
  readPack,
  recordsOf,
  setBreakdown,
  setScreens,
  setWorkarounds,
  startBatch,
  startReview,
  templateOf,
  waitingIn,
} from '@dummy-proof/engine';
import {
  acceptRecords,
  agree,
  approveKit,
  commitKit,
  fillIdentity,
  goOn,
  keepBrief,
  keepUsual,
} from '@dummy-proof/engine/person';
import { expect, it, onTestFinished } from 'vitest';

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const sources = { core: at('../../pack-core'), packs: '/nowhere' };
/** The tools of the project are its own: what the runner of this test says of itself is not for them. */
const env = Object.fromEntries(
  Object.entries(process.env).filter(([name]) => !/^(VITEST|npm_config_)/i.test(name)),
);

async function folder(): Promise<string> {
  const path = await realpath(await mkdtemp(join(tmpdir(), 'pack-')));
  onTestFinished(() => rm(path, { recursive: true, force: true, maxRetries: 10 }));
  return path;
}
const git = (root: string, ...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8' });
async function write({ root }: Project, path: string, words: string): Promise<void> {
  await mkdir(dirname(join(root, path)), { recursive: true });
  await writeFile(join(root, path), words);
}

/** A repository that is not the one of the person of this machine. */
async function repository(): Promise<string> {
  const root = await folder();
  git(root, 'init', '-q');
  const settings = {
    'user.name': 'Somebody',
    'user.email': 'somebody@example.com',
    'commit.gpgsign': 'false',
  };
  for (const [name, value] of Object.entries({ ...settings, 'maintenance.auto': 'false' }))
    git(root, 'config', name, value);
  git(root, 'config', 'core.excludesFile', '/dev/null');
  git(root, 'config', 'core.autocrlf', 'false');
  return root;
}

/** At the kickoff, with the pack taken, and what the person alone can say. */
async function kickedOff(root: string, adopts = false): Promise<Project> {
  const { stages } = await readPack(sources.core);
  const its = await createProject(root, { documents: 'repository', checklist: stages[0] ?? [], adopts });
  const project = { ...its, agreements: join(await folder(), 'agreements.json') };
  await keepBrief(project, [{ from: 'Typed', text: 'A calendar for a clinic, in TypeScript' }]);
  await fillIdentity(project, {
    name: 'Clinic',
    purpose: 'internal',
    license: 'MIT',
    packs: ['core', 'web-typescript'],
  });
  return project;
}

/** The person agrees to each command that waits, as the app shows them. */
async function agreeToAll(project: Project): Promise<string[]> {
  const waiting = await waitingIn(project, sources);
  expect(await agree(project, sources, waiting?.print ?? '')).toBe(true);
  return waiting?.commands.map((one) => one.join(' ')) ?? [];
}

const day = `export const hours = (from: number, to: number): number => to - from;\n`;
const testOf = (batch: string) => `import { expect, it } from 'vitest';
import { hours } from '../../../src/${batch}.ts';

it('counts the hours of a day', () => {
  expect(hours(8, 18)).toBe(10);
});
`;

it('takes a project through its first batch, with the real tools', async () => {
  const project = await kickedOff(await repository());
  const { root } = project;

  // The person takes what is usual: nobody asks for the folders, nor for the command of the tests.
  expect(Object.keys(await offeredOf(project, sources)).sort()).toEqual(
    [...fieldsOfStack, 'acceptance'].sort(),
  );
  await keepUsual(project, sources);
  const { values, missing } = await identityOf(project);
  expect(missing).toEqual([]);
  expect([...fieldsOfStack, 'acceptance'].filter((name) => !(name in values))).toEqual([]);

  // They read each file, and what is installed is in one of them.
  const kit = await kitOf(project, sources, { holder: 'Somebody' });
  if (!kit) throw new Error('No kit');
  const paths = kit.files.map(({ path }) => path);
  for (const path of [
    'package.json',
    'tsconfig.json',
    'biome.json',
    'vitest.config.ts',
    'docs/claude/typescript.md',
  ])
    expect(paths).toContain(path);
  await approveKit(project, sources, { print: kit.print, files: paths, holder: 'Somebody' });
  await commitKit(project, sources, 'Start the project');
  // Stands for their `npm install`.
  await symlink(at('../../../node_modules'), join(root, 'node_modules'), 'junction');
  expect(git(root, 'status', '--porcelain')).not.toContain('node_modules');

  // The stages between the two are the ones of the neutral pack, and have their own tests.
  const goTo = async (stage: number) => {
    const [state, first] = ['.dummy-proof/state.json', '.dummy-proof/stages/0.yaml'].map((path) =>
      join(root, path),
    );
    if (!state || !first) return;
    await writeFile(state, (await readFile(state, 'utf8')).replace(/"stage": \d/, `"stage": ${stage}`));
    const its = (await readFile(first, 'utf8')).replace('stage: 0', `stage: ${stage}`);
    await writeFile(join(root, `.dummy-proof/stages/${stage}.yaml`), its);
  };
  await goTo(3);
  await write(project, 'docs/specs.md', '# Clinic\n\nA day has hours.\n');
  const batches = [
    { id: 'day', record: 'docs/adr/0001-day.md', needs: [], isFoundation: true },
    { id: 'week', record: 'docs/adr/0002-week.md', needs: ['day'], isFoundation: false },
  ];
  for (const { id, record } of batches) {
    await write(
      project,
      record,
      `# The batch ${id}\n\n- **Status**: Proposed\n\n## Decision\n\nIt has a ${id}.\n`,
    );
    await write(project, `tests/acceptance/${id}/hours.test.ts`, testOf(id));
  }
  await setBreakdown(project, batches);
  await acceptRecords(
    project,
    Object.fromEntries((await recordsOf(project)).map(({ path, print }) => [path, print])),
  );
  await goTo(4);
  git(root, 'add', '-A');
  git(root, 'commit', '-qm', 'docs: the breakdown');

  // What the stages before have written is theirs, as when one stage follows another.
  await rm(join(root, '.dummy-proof/proofs/raw/reference.json'));
  await noteStrays(project);
  const { batch: checklist } = await packsOf(project, sources);
  await startBatch(project, 'day', checklist);
  const place = { batch: 'day' };
  const said = async (box: string, isRight = false) => {
    let { reason, files } = await prove(project, place, box, { env });
    // Windows with too much to do does not start all the programs of a tool. As the agent would, once more.
    if (reason === 'no-report' || (isRight && reason === 'exit-code')) {
      console.warn(`"${box}" says ${reason}:\n${await printedFor(project, place, box)}`);
      ({ reason, files } = await prove(project, place, box, { env }));
    }
    return reason ? { reason, ...(files ? { files } : {}) } : 'passed';
  };
  expect(await said('lint')).toMatchObject({ reason: 'not-agreed' });
  expect(await agreeToAll(project)).toEqual([
    'npm test',
    'npx --no -- tsc --noEmit --diagnostics',
    'npx --no -- biome ci --error-on-warnings',
    'npx --no -- vitest run --coverage',
  ]);

  expect(await said('acceptance-red')).toBe('passed');
  // Code that does what it should, and that is not right for all that: each box says no.
  // It loads the file beside it, and no test has a function of that one run.
  await write(
    project,
    'src/day.ts',
    `import './hour.ts';\n\n${day.replace('to - from', 'to - from as any')}`,
  );
  await write(project, 'src/hour.ts', 'export const minutes = (hours: number): string => hours * 60;\n');
  expect(await said('acceptance-tests')).toBe('passed');
  expect(await said('types')).toMatchObject({ reason: 'exit-code' });
  expect(await said('lint')).toMatchObject({ reason: 'exit-code' });
  expect(await said('coverage')).toEqual({ reason: 'not-exercised', files: ['src/hour.ts'] });

  await write(project, 'src/day.ts', day);
  await write(project, 'src/hour.ts', 'export const minutes = (hours: number): number => hours * 60;\n');
  await write(
    project,
    'src/hour.test.ts',
    "import { expect, it } from 'vitest';\nimport { minutes } from './hour.ts';\n\nit('has minutes', () => {\n  expect(minutes(2)).toBe(120);\n});\n",
  );
  // What only the tests use is beside them, and is not code of the product.
  await write(project, 'tests/clock.ts', 'export const noon = (): number => 12;\n');
  // A file of types has no line to run, and the ones that start something are run by no test.
  await write(project, 'src/slot.ts', 'export type Slot = { from: number; to: number };\n');
  await write(project, 'src/main.ts', "import { hours } from './day.ts';\n\nconsole.log(hours(8, 18));\n");
  await write(project, 'src/worker/main.ts', "console.log('at work');\n");
  await write(project, 'docs/handoff.md', '# Handoff\n\nThe batch day is over, week comes next.\n');
  await setScreens(project, []);
  await setWorkarounds(project, []);
  for (const id of ['acceptance-tests', 'types', 'lint', 'coverage'])
    expect([id, await said(id, true)]).toEqual([id, 'passed']);
  await startReview(project);
  await endReview(project);
  // All the others too, whatever the neutral pack asks for.
  const { boxes } = await gateOf(project, place);
  for (const { id, status } of boxes)
    if (status === 'empty' && id !== 'commit') expect([id, await said(id, true)]).toEqual([id, 'passed']);
  git(root, 'add', '-A');
  git(root, 'commit', '-qm', 'feat: the batch day');
  expect(await said('commit')).toBe('passed');
  expect(await gateOf(project, place)).toMatchObject({ missing: [], strays: [], open: true });
  // The acceptance test of the next one is red all along, and holds nothing.
  expect(await goOn(project, async () => checklist)).toMatchObject({ finished: 'day' });
});

it('puts no file on the code of a project that was there before', async () => {
  const root = await repository();
  await writeFile(join(root, 'index.ts'), 'export {};\n');
  await writeFile(join(root, 'package.json'), '{ "name": "clinic" }\n');
  git(root, 'add', '-A');
  git(root, 'commit', '-qm', 'Before');
  const project = await kickedOff(root, true);
  await keepUsual(project, sources);
  const kit = await kitOf(project, sources, { holder: 'Somebody' });
  const paths = kit?.files.map(({ path }) => path) ?? [];
  expect(paths).toContain('CLAUDE.md');
  expect(paths.filter((path) => /json$|\.ts$|typescript/.test(path))).toEqual([]);
  expect(kit?.files.find(({ path }) => path === 'CLAUDE.md')?.text).not.toContain('typescript.md');
  // The agent reads them when a batch puts the tools in place.
  const settings = JSON.parse(await templateOf(project, sources, 'package.json'));
  expect(settings.devDependencies).toHaveProperty('vitest');
  // It has the boxes, and what is usual.
  expect((await packsOf(project, sources)).batch.map(({ id }) => id)).toContain('coverage');
  expect((await identityOf(project)).values.testCommand).toEqual(['npm', 'test']);
});

/** A registry on this machine, that knows a flaw of this severity in what the project uses. */
async function registryWith(
  flaws: { name: string; severity: string }[],
): Promise<{ url: string; asked: string[] }> {
  const asked: string[] = [];
  const server = createServer((request, response) => {
    asked.push(request.url ?? '');
    request.resume();
    response.setHeader('content-type', 'application/json');
    if (!request.url?.endsWith('/advisories/bulk')) return void response.writeHead(404).end('{}');
    const known = flaws.map(({ name, severity }, id) => [
      name,
      [{ id, url: 'https://example.org/flaw', title: 'A flaw', severity, vulnerable_versions: '<2.0.0' }],
    ]);
    response.end(JSON.stringify(Object.fromEntries(known)));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  onTestFinished(() => void server.close());
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`, asked };
}

it('refuses to go online with a serious flaw in what the project uses, once the person took that gate', async () => {
  const its = await kickedOff(await repository());
  await fillIdentity(its, { goesOnline: 'yes' });
  const late = async () => (await packsOf(its, sources)).stages[6]?.map(({ id }) => id) ?? [];
  expect(await late()).not.toContain('dependencies');
  expect((await gatesOf(its, sources)).find(({ name }) => name === 'dependencies')?.isOn).toBe(false);
  await fillIdentity(its, { gates: ['secrets', 'dependencies'] });
  expect(await late()).toContain('dependencies');

  // The box alone, at the gate of a project that has nothing else to do.
  const box = (await packsOf(its, sources)).stages[6]?.find(({ id }) => id === 'dependencies');
  const root = await repository();
  const made = await createProject(root, { documents: 'repository', checklist: box ? [box] : [] });
  const project = { ...made, agreements: join(await folder(), 'agreements.json') };
  const uses = { dependencies: { clock: '1.0.0' }, devDependencies: { hammer: '1.0.0' } };
  const at = { version: '1.0.0' };
  await write(project, 'package.json', JSON.stringify({ name: 'clinic', version: '1.0.0', ...uses }));
  const lock = {
    ...{ name: 'clinic', version: '1.0.0', lockfileVersion: 3, requires: true },
    packages: {
      '': { name: 'clinic', version: '1.0.0', ...uses },
      'node_modules/clock': at,
      'node_modules/hammer': { ...at, dev: true },
    },
  };
  await write(project, 'package-lock.json', JSON.stringify(lock));
  const audit = async (registry: string) => {
    // npm keeps what it learned of a flaw: each time starts from nothing, and nothing is left on this machine. Its settings
    // are said here: the ones of the npm that runs this test would come before those of a file.
    const its = { npm_config_registry: registry, npm_config_cache: await folder() };
    const more = { npm_config_update_notifier: 'false', npm_config_fetch_retries: '0' };
    return prove(project, { stage: 0 }, 'dependencies', { env: { ...env, ...its, ...more } });
  };
  const said = async (...flaws: { name: string; severity: string }[]) => {
    const { url, asked } = await registryWith(flaws);
    const { reason } = await audit(url);
    // What npm stopped for is a flaw that it names. Anything else is said by its own words.
    const words = reason === 'exit-code' ? await outputOf(project, { stage: 0 }, 'dependencies') : undefined;
    const why = words === undefined || words.includes('A flaw') ? reason : words;
    return [why ?? 'passed', asked.length > 0];
  };
  // Nothing is asked of another machine before the person agrees to it.
  expect(await said()).toEqual(['not-agreed', false]);
  expect(await agreeToAll(project)).toEqual(['npm audit --omit=dev --audit-level=high']);
  expect(await said()).toEqual(['passed', true]);
  expect(await said({ name: 'clock', severity: 'high' })).toEqual(['exit-code', true]);
  expect(await said({ name: 'clock', severity: 'critical' })).toEqual(['exit-code', true]);
  // Known, and less serious: the person reads it in what npm said, and it holds nothing.
  expect(await said({ name: 'clock', severity: 'moderate' })).toEqual(['passed', true]);
  // Only for the work: it does not go online.
  expect(await said({ name: 'hammer', severity: 'critical' })).toEqual(['passed', true]);
  // A registry that does not answer says nothing of the flaws.
  expect((await audit('http://127.0.0.1:9/')).passed).toBe(false);
});
