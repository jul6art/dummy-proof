import { execFileSync } from 'node:child_process';
import { cp, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ask,
  type BoxTemplate,
  finishBatch,
  gateOf,
  note,
  noteStrays,
  noteTold,
  type Project,
  prove,
  readPack,
  readState,
  refusalToRun,
  refusalToStop,
  reopenBatch,
  setBreakdown,
  startBatch,
  strangersOf,
  untold,
  useKeys,
  whereOf,
} from '@dummy-proof/engine';
import {
  answerStrangers,
  fillIdentity,
  goOn,
  isToGoOn,
  returnsOf,
  returnTo,
  rule,
  runBatches,
  setPace,
  sign,
  stopAfter,
  toRun,
  waive,
} from '@dummy-proof/engine/person';
import { afterEach, describe, expect, it } from 'vitest';
import { installation } from './helpers/keys.ts';
import { box, folder, put, text } from './helpers/project.ts';
import { agreeTo, git, repository, tests } from './helpers/repository.ts';

const core = await readPack(fileURLToPath(new URL('../../pack-core', import.meta.url)));
const commit: BoxTemplate = box('commit', { type: 'commit' });
const boxes = [box('written', { type: 'file', path: 'src/last.js', contains: 'done' }), commit];
const question = {
  text: 'Which hours?',
  why: 'The slots need them',
  options: ['Mornings', 'All day'],
  recommended: 'Mornings',
};

async function write(project: Project, path: string, words: string): Promise<void> {
  await mkdir(dirname(join(project.root, path)), { recursive: true });
  await writeFile(join(project.root, path), words);
}
const read = (project: Project, path: string): Promise<string | undefined> =>
  readFile(join(project.root, path), 'utf8').catch(() => undefined);

/** A project at its development, in a repository, with four batches: each one needs the one before, but for the last. */
async function planned(identity: object = {}): Promise<Project> {
  const project = await repository({ ready: { type: 'file', path: 'ready.md' } });
  const at = async (stage: number) =>
    put(
      project,
      'state.json',
      (await text(project, 'state.json')).replace(/"stage": \d/, `"stage": ${stage}`),
    );
  const list = (['base', 'slots', 'booking', 'notes'] as const).map((id, i) => ({
    id,
    record: `docs/adr/000${i + 1}-${id}.md`,
    needs: { base: [], slots: ['base'], booking: ['slots'], notes: [] }[id],
    isFoundation: i === 0,
  }));
  for (const { id, record } of list)
    await write(project, record, `# The batch ${id}\n\n- **Status**: Accepted\n`);
  await write(project, 'src/first.js', 'first\n');
  await fillIdentity(project, { acceptance: 'tests/acceptance/{batch}/', ...identity });
  await at(3);
  await setBreakdown(project, list);
  await at(4);
  const stage = (await text(project, 'stages/0.yaml')).replace('stage: 0', 'stage: 4');
  await put(project, 'stages/4.yaml', stage);
  git(project, 'add', '-A');
  git(project, 'commit', '-qm', 'The breakdown');
  await noteStrays(project);
  return project;
}

/** What the agent does in a batch: its code, then its commit. */
async function made(project: Project, id: string, { message = `feat: the batch ${id}` } = {}): Promise<void> {
  await write(project, 'src/last.js', `${id} is done\n`);
  await write(project, `src/${id}.js`, `${id}\n`);
  expect((await prove(project, { batch: id }, 'written')).passed).toBe(true);
  git(project, 'add', '-A');
  git(project, 'commit', '-qm', message);
  expect(await prove(project, { batch: id }, 'commit')).toMatchObject({ passed: true, batches: [id] });
}
const statusOf = async (project: Project) =>
  Object.fromEntries((await readState(project)).batches.map(({ id, status }) => [id, status]));
const next = async () => boxes;

/** The batches are done one after the other. */
async function done(project: Project, ...ids: string[]): Promise<void> {
  for (const id of ids) {
    await startBatch(project, id, boxes);
    await made(project, id);
    await goOn(project, next);
  }
}

describe('a batch', () => {
  it('does not start before the ones it needs are done', async () => {
    const project = await planned();
    await expect(startBatch(project, 'slots', boxes)).rejects.toThrow('The batch slots needs base');
    await expect(runBatches(project, ['slots'], boxes)).rejects.toMatchObject({
      code: 'too-soon',
      message: 'These batches are not done: slots needs base',
    });
    await expect(runBatches(project, [], boxes)).rejects.toMatchObject({ code: 'unknown' });
    expect((await statusOf(project)).slots).toBe('todo');
    // One that needs nothing does not wait for the others.
    await runBatches(project, ['notes'], boxes);
    expect(await statusOf(project)).toMatchObject({ base: 'todo', notes: 'in-progress' });
    // One at a time.
    await expect(runBatches(project, ['base'], boxes)).rejects.toMatchObject({ code: 'too-soon' });
  });

  it('keeps the commit it was started from, in its file', async () => {
    const project = await planned();
    const head = git(project, 'rev-parse', 'HEAD').trim();
    await startBatch(project, 'base', boxes);
    expect(await text(project, 'batches/base/batch.yaml')).toContain(`from: ${head}`);
  });
});

describe('the commit of a batch', () => {
  it('has all of the project, comes after the start, and names the batch', async () => {
    const project = await planned();
    await startBatch(project, 'base', [commit]);
    const proven = () => prove(project, { batch: 'base' }, 'commit');
    expect(await proven()).toMatchObject({ passed: false, reason: 'no-commit' });
    await write(project, 'src/base.js', 'base\n');
    await write(project, 'src/é.js', 'accents\n');
    expect(await proven()).toMatchObject({ reason: 'not-committed', files: ['src/base.js', 'src/é.js'] });
    git(project, 'add', '-A');
    git(project, 'commit', '-qm', 'feat: the database');
    // «database» has the name of the batch inside, and is another word.
    expect(await proven()).toMatchObject({ reason: 'batch-not-named' });
    git(project, 'commit', '-q', '--amend', '-m', 'feat: the first pages\n\nThe batch base.');
    const kept = await proven();
    expect(kept).toMatchObject({ passed: true, commit: git(project, 'rev-parse', 'HEAD').trim() });
    expect(await gateOf(project, { batch: 'base' })).toMatchObject({ open: true });
    // What the engine writes is never all committed; a file of the project is.
    await write(project, 'src/base.js', 'later\n');
    const { boxes: seen } = await gateOf(project, { batch: 'base' });
    expect(seen[0]).toMatchObject({ status: 'empty' });
  });

  it('is nowhere without a repository', async () => {
    const project = await planned();
    await startBatch(project, 'base', [commit]);
    await rm(join(project.root, '.git'), { recursive: true });
    expect(await prove(project, { batch: 'base' }, 'commit')).toMatchObject({ reason: 'no-repository' });
  });

  it('is pushed when the identity sheet says each batch', async () => {
    const project = await planned({ push: 'each-batch' });
    await startBatch(project, 'base', boxes);
    // Nowhere to push it to.
    await made(project, 'base');
    const far = await folder();
    execFileSync('git', ['init', '-q', '--bare', far]);
    git(project, 'remote', 'add', 'origin', far);
    const proven = () => prove(project, { batch: 'base' }, 'commit');
    expect(await proven()).toMatchObject({ passed: false, reason: 'not-pushed' });
    expect(await refusalToRun(project, 'git push origin HEAD')).toBeUndefined();
    git(project, 'push', '-q', 'origin', 'HEAD');
    expect(await proven()).toMatchObject({ passed: true });
    expect(execFileSync('git', ['log', '-1', '--format=%s', '--all'], { cwd: far, encoding: 'utf8' })).toBe(
      'feat: the batch base\n',
    );
  });

  it('is not pushed when it says on request, and never when it says never', async () => {
    const asked = await planned({ push: 'on-request' });
    git(asked, 'remote', 'add', 'origin', await folder());
    await startBatch(asked, 'base', boxes);
    await made(asked, 'base');
    expect(await refusalToRun(asked, 'git push')).toBeUndefined();

    const never = await planned({ push: 'never' });
    git(never, 'remote', 'add', 'origin', await folder());
    const pushes = [
      'git push',
      'cd src && git -C .. push origin master',
      'git push --tags',
      'git send-pack origin',
    ];
    for (const command of pushes)
      expect(await refusalToRun(never, command), command).toContain('never pushed');
    for (const command of ['git stash push -- src', 'git log --grep push', 'git status', 'git push --help'])
      expect(await refusalToRun(never, command), command).toBeUndefined();
    await startBatch(never, 'base', boxes);
    await made(never, 'base');
  });

  it('is refused while a box is empty, and the refusal names it', async () => {
    const project = await planned();
    const command = 'git add -A && git commit -m "feat: base"';
    // At no batch, there is nothing to wait for.
    expect(await refusalToRun(project, command)).toBeUndefined();
    await startBatch(project, 'base', boxes);
    const refused = await refusalToRun(project, command);
    expect(refused).toContain('The batch "base" has one commit, at its end');
    expect(refused).toContain('The box written');
    expect(refused).not.toContain('The box commit');
    await waive(project, { batch: 'base' }, 'written', 'not this time');
    expect(await refusalToRun(project, command)).toBeUndefined();
    // A command wrote where the stage does not allow it: the gate is not open either.
    await write(project, 'docs/specs.md', '# Something else\n');
    expect(await refusalToRun(project, command)).toContain('- docs/specs.md: it changed');
  });

  it('is not refused where the gate asks for no commit', async () => {
    const project = await planned();
    await startBatch(project, 'base', [box('other')]);
    expect(await refusalToRun(project, 'git commit -m x')).toBeUndefined();
  });
});

describe('a suite with fewer tests', () => {
  it('does not fill the box of the next batch', async () => {
    const suite = (count: number) => tests([count, 0, 0, 0, 0], { atLeast: 'last-batch' });
    const listOf = (count: number) => [box('suite', suite(count))];
    const project = await planned();
    const commands = [5, 4].map((count) => (suite(count) as { command: string[] }).command);
    const agreed = await agreeTo(project, ...commands);
    await startBatch(agreed, 'base', listOf(5));
    expect(await prove(agreed, { batch: 'base' }, 'suite')).toMatchObject({ passed: true });
    await finishBatch(agreed);
    await startBatch(agreed, 'slots', listOf(4));
    expect(await prove(agreed, { batch: 'slots' }, 'suite')).toMatchObject({ passed: false });
    expect(await goOn(agreed, next)).toEqual({});
    expect((await statusOf(agreed)).slots).toBe('in-progress');
  });
});

describe('a range of batches', () => {
  it('goes from one to the next by itself, until a question waits for the person', async () => {
    const project = await planned();
    expect(isToGoOn(await readState(project))).toBe(false);
    expect(await runBatches(project, ['booking', 'base', 'slots'], boxes)).toEqual([
      'base',
      'slots',
      'booking',
    ]);
    expect(await readState(project)).toMatchObject({ batch: 'base', next: ['slots', 'booking'] });
    // Its gate is not open.
    expect(await goOn(project, next)).toEqual({});
    await made(project, 'base');
    expect(isToGoOn(await readState(project))).toBe(true);
    expect(await goOn(project, next)).toEqual({ finished: 'base', started: 'slots' });
    expect(await statusOf(project)).toMatchObject({ base: 'done', slots: 'in-progress', booking: 'todo' });
    expect(await readState(project)).toMatchObject({ next: ['booking'] });

    await made(project, 'slots');
    await ask(project, [question]);
    expect(await goOn(project, next)).toEqual({ finished: 'slots' });
    expect(await goOn(project, next)).toEqual({});
    expect(await statusOf(project)).toMatchObject({ slots: 'done', booking: 'todo' });
    // It is held, and not lost.
    expect(await readState(project)).toMatchObject({ next: ['booking'] });
    const [asked] = (await whereOf(project)).pending;
    if (!asked || !('id' in asked)) throw new Error('no question');
    await rule(project, [{ id: asked.id, answer: 'Mornings' }]);
    expect(isToGoOn(await readState(project))).toBe(true);
    // The agent does not know it yet.
    expect(await goOn(project, next)).toEqual({});
    await noteTold(project, await untold(project));
    expect(await goOn(project, next)).toEqual({ started: 'booking' });
    expect((await readState(project)).next).toBeUndefined();
    await made(project, 'booking');
    expect(await goOn(project, next)).toEqual({ finished: 'booking' });
    expect(isToGoOn(await readState(project))).toBe(false);

    const marks = git(project, 'tag', '--list', 'dummy-proof/*').trim().split('\n');
    expect(marks).toEqual(['base', 'booking', 'slots'].map((id) => `dummy-proof/batch-${id}`));
    for (const id of ['base', 'slots', 'booking']) {
      const subject = git(project, 'log', '-1', '--format=%s', `dummy-proof/batch-${id}`).trim();
      expect(subject).toBe(`feat: the batch ${id}`);
    }
  });

  it('waits for the end of the turn of the agent, that is writing something else', async () => {
    const project = await planned();
    expect(await runBatches(project, ['base', 'slots'], boxes, true)).toEqual(['base', 'slots']);
    expect(await readState(project)).toMatchObject({ next: ['base', 'slots'] });
    expect((await statusOf(project)).base).toBe('todo');
    expect(await goOn(project, next)).toEqual({ started: 'base' });
    expect((await readState(project)).next).toEqual(['slots']);
    // With a batch at work, there is nothing to wait for.
    await expect(runBatches(project, ['booking'], boxes, true)).rejects.toMatchObject({ code: 'too-soon' });
  });

  it('ends with the batch at work when the person says so', async () => {
    const project = await planned();
    await stopAfter(project);
    await runBatches(project, ['base', 'slots'], boxes);
    await stopAfter(project);
    expect((await readState(project)).next).toBeUndefined();
    await made(project, 'base');
    expect(await goOn(project, next)).toEqual({ finished: 'base' });
    expect((await statusOf(project)).slots).toBe('todo');
    // Between two batches, the agent can stop: the person starts the next one.
    await note(project, 'session-start');
    expect(await refusalToStop(project)).toBeUndefined();
    expect(await whereOf(project)).toMatchObject({ status: 'waiting', for: 'batch' });
  });

  it('is for the stage of the development alone', async () => {
    const project = await planned();
    await put(project, 'state.json', (await text(project, 'state.json')).replace('"stage": 4', '"stage": 5'));
    await expect(runBatches(project, ['base'], boxes)).rejects.toMatchObject({ code: 'not-at-work' });
    await expect(returnTo(project, 'base', [])).rejects.toMatchObject({ code: 'not-at-work' });
    expect(await goOn(project, next)).toEqual({});
    expect(await returnsOf(project)).toEqual({});
  });

  it('refuses a state whose next batches are not of the list', async () => {
    const project = await planned();
    const state = JSON.parse(await text(project, 'state.json'));
    await put(project, 'state.json', JSON.stringify({ ...state, next: ['elsewhere'] }));
    await expect(readState(project)).rejects.toMatchObject({ code: 'damaged' });
  });
});

describe('the return to a batch', () => {
  it('puts the files back in a new commit, keeps the history, and undoes the ones that came after', async () => {
    const project = await planned();
    await done(project, 'base', 'slots');
    const before = await text(project, 'person.jsonl').catch(() => '');
    await runBatches(project, ['booking', 'notes'], boxes);
    expect(await returnsOf(project)).toEqual({ slots: ['booking'], base: ['slots', 'booking'] });
    // It is what they were told, and nothing else.
    await expect(returnTo(project, 'base', ['slots'])).rejects.toMatchObject({ code: 'changed' });
    await expect(returnTo(project, 'booking', [])).rejects.toMatchObject({ code: 'changed' });
    await expect(returnTo(project, '../elsewhere', [])).rejects.toMatchObject({ code: 'changed' });
    await write(project, 'src/more.js', 'not committed\n');
    await expect(returnTo(project, 'base', ['slots', 'booking'])).rejects.toMatchObject({
      code: 'not-committed',
      message: 'Not in any commit: src/more.js',
    });
    expect(await read(project, 'src/more.js')).toBe('not committed\n');
    git(project, 'stash', 'push', '-qu', '--', 'src');

    const commits = git(project, 'log', '--format=%H').trim().split('\n');
    await returnTo(project, 'base', ['slots', 'booking']);
    expect(git(project, 'log', '-1', '--format=%s').trim()).toBe('Return to batch base');
    expect(git(project, 'log', '--format=%H').trim().split('\n').slice(1)).toEqual(commits);
    expect(await read(project, 'src/last.js')).toBe('base is done\n');
    expect(await read(project, 'src/slots.js')).toBeUndefined();
    expect(await statusOf(project)).toEqual({ base: 'done', slots: 'todo', booking: 'todo', notes: 'todo' });
    const state = await readState(project);
    expect(state).toMatchObject({ batch: 'base' });
    expect(state.next).toBeUndefined();
    // What was done to the project is written down, and what the person did before is still there.
    const kept = await text(project, 'person.jsonl');
    expect(kept.startsWith(before)).toBe(true);
    expect(kept).toContain('"act":"return"');
    // No file is one that a command changed.
    expect((await gateOf(project, { stage: 4 })).strays).toEqual([]);

    // The batches start again from there, and there is something to return to again.
    expect(await returnsOf(project)).toEqual({});
    await done(project, 'slots');
    expect(await returnsOf(project)).toEqual({ base: ['slots'] });
    await returnTo(project, 'base', ['slots']);
    expect(await read(project, 'src/last.js')).toBe('base is done\n');
  });

  it('leaves alone what is beside the project in its repository', async () => {
    const alone = await planned();
    const around = await folder();
    const project = { ...alone, root: join(around, 'clinic') };
    await cp(alone.root, project.root, { recursive: true });
    await rename(join(project.root, '.git'), join(around, '.git'));
    const outer = { ...project, root: around };
    git(outer, 'add', '-A');
    git(outer, 'commit', '-qm', 'In a larger one');
    await done(project, 'base', 'slots');
    await writeFile(join(around, 'other.txt'), 'of another project\n');
    git(outer, 'add', 'other.txt');
    await returnTo(project, 'base', ['slots']);
    expect(await read(project, 'src/slots.js')).toBeUndefined();
    const written = git(outer, 'show', '--format=', '--name-only', '--no-renames', 'HEAD').trim().split('\n');
    expect(written).toEqual(['clinic/src/last.js', 'clinic/src/slots.js']);
    expect(git(outer, 'status', '--porcelain', '--', 'other.txt')).toBe('A  other.txt\n');
  });

  it('makes a commit of its own when nothing has to go back', async () => {
    const project = await planned();
    await done(project, 'base');
    await startBatch(project, 'slots', boxes);
    const commits = git(project, 'rev-list', '--count', 'HEAD');
    await returnTo(project, 'base', ['slots']);
    expect(git(project, 'rev-list', '--count', 'HEAD')).toBe(commits);
    expect((await statusOf(project)).slots).toBe('todo');
  });

  it('says that git has not done it, and leaves the files as they were', async () => {
    const project = await planned();
    await done(project, 'base', 'slots');
    git(project, 'config', 'commit.gpgsign', 'true');
    git(project, 'config', 'gpg.program', '/nowhere/gpg');
    await expect(returnTo(project, 'base', ['slots'])).rejects.toMatchObject({ code: 'git' });
    expect(await read(project, 'src/last.js')).toBe('slots is done\n');
    expect(git(project, 'status', '--porcelain', '--', 'src')).toBe('');
    expect((await statusOf(project)).slots).toBe('done');
  });
});

describe('the gate of the development', () => {
  it('is ready when the last batch is done, and not before', async () => {
    const project = await planned();
    const stage = { stage: 4 };
    const list = (core.stages[4] ?? []).filter(({ id }) => id === 'batches');
    const words = await text(project, 'stages/4.yaml');
    const since = /since: (.*)/.exec(words)?.[1];
    await put(
      project,
      'stages/4.yaml',
      JSON.stringify({ stage: 4, since, boxes: list.map((one) => ({ ...one, status: 'empty' })) }),
    );
    await done(project, 'base', 'slots', 'booking');
    expect(await prove(project, stage, 'batches')).toMatchObject({
      reason: 'batches-left',
      batches: ['notes'],
    });
    expect(await readState(project)).toMatchObject({ status: 'open' });
    expect((await whereOf(project)).isToSign).toBe(false);
    await done(project, 'notes');
    expect(await prove(project, stage, 'batches')).toMatchObject({ passed: true });
    expect(await readState(project)).toMatchObject({ status: 'gate-ready' });
    expect((await whereOf(project)).isToSign).toBe(true);
    await sign(project, (await gateOf(project, stage)).print);
  });
});

describe('what a program writes in the state of a course', () => {
  afterEach(() => useKeys(undefined));

  /** The person has it from another day: they take on what is there, then each thing is done from the app. */
  async function watched(): Promise<Project> {
    useKeys(installation());
    const project = await planned();
    await takeOn(project);
    return project;
  }
  async function takeOn(project: Project): Promise<void> {
    const found = await strangersOf(project);
    await answerStrangers(project, { print: found?.print ?? '', isTaken: true });
    expect(await strangersOf(project)).toBeUndefined();
  }
  type Batches = { id: string; status: string }[];
  const change = async (project: Project, to: (batches: Batches) => Batches) => {
    const state = JSON.parse(await text(project, 'state.json'));
    await put(project, 'state.json', JSON.stringify({ ...state, batches: to(state.batches) }));
  };
  const saying = (id: string, status: string) => (batches: Batches) =>
    batches.map((one) => (one.id === id ? { ...one, status } : one));
  const linesOf = async (project: Project) => (await text(project, 'person.jsonl')).trim().split('\n');
  const keep = (project: Project, lines: string[]) => put(project, 'person.jsonl', `${lines.join('\n')}\n`);
  /** The place of a line of the app, by what it did, and to which batch. */
  const placeOf = (lines: string[], act: string, batch: string) =>
    lines.findLastIndex((line) => line.includes(`"act":"${act}"`) && line.includes(`"batch":"${batch}"`));

  it('does not have a batch be done again, once the person returned to the one before', async () => {
    const project = await watched();
    await done(project, 'base', 'slots');
    await returnTo(project, 'base', ['slots']);
    expect(await strangersOf(project)).toBeUndefined();
    await change(project, saying('slots', 'done'));
    expect(await strangersOf(project)).toMatchObject({ batches: ['slots'] });
    // They take it on: it is over, and nothing is asked once more.
    await takeOn(project);
  });

  it('takes no batch out of the breakdown that they signed', async () => {
    const project = await watched();
    await done(project, 'base');
    const before = await text(project, 'state.json');
    await change(project, saying('notes', 'dropped'));
    expect(await strangersOf(project)).toMatchObject({ out: ['notes'], batches: [] });
    const gate = await gateOf(project, { stage: 4 });
    expect(gate).toMatchObject({ open: false, moved: { out: ['notes'] } });
    await put(project, 'state.json', before);
    expect(await strangersOf(project)).toBeUndefined();
    // Out for good, when it is them.
    await change(project, saying('notes', 'dropped'));
    await takeOn(project);
  });

  it('has each line of the app count once, where the app wrote it', async () => {
    const project = await watched();
    await done(project, 'base', 'slots');
    await returnTo(project, 'base', ['slots']);
    await startBatch(project, 'slots', boxes);
    const before = await text(project, 'state.json');
    const lines = await linesOf(project);
    const close = lines[placeOf(lines, 'close', 'slots')] ?? '';
    const said = JSON.parse(close) as { signature: string };
    await change(project, saying('slots', 'done'));
    expect(await strangersOf(project)).toMatchObject({ batches: ['slots'] });
    // The end of the first time, once more, as it is or in another writing of the same signature, or put after the others.
    const again = JSON.stringify({ ...said, signature: `${said.signature}=` });
    for (const other of [
      [...lines, close],
      [...lines, again],
      [...lines.filter((one) => one !== close), close],
    ]) {
      await keep(project, other);
      expect(await strangersOf(project)).toMatchObject({ batches: ['slots'] });
    }
    await put(project, 'state.json', before);
    // Its new start is not there any more: the ones after it say so.
    await keep(
      project,
      lines.filter((_, at) => at !== placeOf(lines, 'return', 'base')),
    );
    const found = await strangersOf(project);
    expect(found?.gone).toEqual([expect.stringMatching(/^\.dummy-proof\/person\.jsonl \d+$/)]);
    expect((await gateOf(project, { batch: 'slots' })).open).toBe(false);
    await takeOn(project);
  });

  it('gives an old checklist to no batch', async () => {
    const project = await watched();
    await startBatch(project, 'base', boxes);
    const old = await text(project, 'batches/base/batch.yaml');
    const [first] = (await linesOf(project)).slice(-1);
    await made(project, 'base');
    await goOn(project, next);
    await reopenBatch(project, 'base');
    await startBatch(project, 'base', [...boxes, box('extra')]);
    await put(project, 'batches/base/batch.yaml', old);
    expect(await strangersOf(project)).toMatchObject({ checklist: true });
    await keep(project, [...(await linesOf(project)), first ?? '']);
    expect(await strangersOf(project)).toMatchObject({ checklist: true });
  });
});

describe('the batches of a project that nobody waits for', () => {
  it('follow each other until the person stops them, and start again when they say so', async () => {
    const project = await planned();
    expect(await toRun(project)).toEqual([]);
    await setPace(project, false);
    expect(await toRun(project)).toEqual(['base', 'slots', 'booking', 'notes']);
    await runBatches(project, await toRun(project), boxes);
    // One is at work, and the others come after it.
    expect(await toRun(project)).toEqual([]);
    await stopAfter(project);
    await made(project, 'base');
    expect(await goOn(project, next)).toEqual({ finished: 'base' });
    expect(await toRun(project)).toEqual([]);
    expect(await whereOf(project)).toMatchObject({ status: 'waiting', for: 'batch' });

    await runBatches(project, ['slots'], boxes);
    await made(project, 'slots');
    await goOn(project, next);
    expect(await toRun(project)).toEqual(['booking', 'notes']);
    // They go back to look at something: nothing starts behind them.
    await returnTo(project, 'base', ['slots']);
    expect(await toRun(project)).toEqual([]);
  });
});
