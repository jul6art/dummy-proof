import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ask,
  type BatchToPlan,
  breakdownOf,
  gateOf,
  isOfBatch,
  isOfFile,
  noteTold,
  type Project,
  pendingOf,
  prove,
  rangeOf,
  readPack,
  readState,
  recordsOf,
  refusalToStop,
  refusalToWrite,
  setBreakdown,
  untold,
  whereOf,
} from '@dummy-proof/engine';
import { acceptRecords, fillIdentity, rule, setPace, sign, takeNext } from '@dummy-proof/engine/person';
import { describe, expect, it } from 'vitest';
import { stringify } from 'yaml';
import { file, put, text } from './helpers/project.ts';
import { agreeTo, git, node, repository } from './helpers/repository.ts';

const core = fileURLToPath(new URL('../../pack-core', import.meta.url));
const { stages, documents } = await readPack(core);
const boxes = stages[3] ?? [];
const stage = { stage: 3 };
const convention = 'tests/acceptance/{batch}/';

async function write(project: Project, path: string, words: string): Promise<void> {
  await mkdir(dirname(join(project.root, path)), { recursive: true });
  await writeFile(join(project.root, path), words);
}
const read = (project: Project, path: string) => readFile(join(project.root, path), 'utf8');

/** The runner of the project: a file of tests says what each of its tests gives. */
const runner = `
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
const at = 'tests/acceptance';
const files = existsSync(at) ? readdirSync(at, { recursive: true }).filter((one) => one.endsWith('.js')) : [];
const cases = files.flatMap((name) => readFileSync(at + '/' + name, 'utf8').trim().split(' ').map((says) => {
  const inside = { red: '<failure/>', skipped: '<skipped/>', green: '' }[says] ?? '';
  return says === 'unseen' ? '' : '<testcase name="works" classname="' + at + '/' + name + '">' + inside + '</testcase>';
}));
writeFileSync('report.xml', '<testsuites><testsuite name="all">' + cases.join('') + '</testsuite></testsuites>');
process.exitCode = 1;
`;

/** A project at its breakdown, with the gate of the pack and a runner of tests when it has one already. */
async function planned({ hasRunner = true }: { hasRunner?: boolean } = {}): Promise<Project> {
  const project = await repository({ ready: { type: 'file', path: 'ready.md' } });
  const words = (await text(project, 'stages/0.yaml')).replace('stage: 0', 'stage: 3');
  const list = boxes.map((box) => ({ ...box, status: 'empty' }));
  const since = /since: (.*)/.exec(words)?.[1] ?? '';
  await put(project, 'stages/3.yaml', stringify({ stage: 3, since, boxes: list }));
  await put(project, 'state.json', (await text(project, 'state.json')).replace('"stage": 0', '"stage": 3'));
  if (hasRunner) await write(project, 'run-tests.mjs', runner);
  const testCommand = [node, 'run-tests.mjs'];
  await fillIdentity(project, { acceptance: convention, testCommand, testReport: 'report.xml' });
  await agreeTo(project, testCommand);
  return project;
}

const batch = (id: string, needs: string[] = [], isFoundation = false): BatchToPlan => ({
  id,
  record: `docs/adr/${{ base: '0001', slots: '0002', booking: '0003', reminders: '0004' }[id] ?? '0009'}-${id}.md`,
  needs,
  isFoundation,
});
const four = [
  batch('base', [], true),
  batch('slots', ['base']),
  batch('booking', ['slots']),
  batch('reminders', ['booking']),
];
const record = (id: string, status = '- **Status**: Proposed') =>
  [
    `# ADR-0001 — The batch ${id}`,
    status,
    ...['Context', 'Decision', 'Out of scope'].map((title) => `## ${title}\n\nWords.`),
    '## Acceptance tests\n\n- [ ] It opens.\n- [ ] It closes.',
    '## Consequences\n\nWords.',
  ].join('\n\n');

/** The four batches, their records, and their tests, that say what the runner says of them. */
async function cut(project: Project, says: Record<string, string> = {}): Promise<void> {
  for (const { id, record: path } of four) {
    await write(project, path, record(id));
    const words = says[id] ?? 'red';
    if (words) await write(project, `tests/acceptance/${id}/opens.js`, words);
  }
  await setBreakdown(project, four);
}
const ids = (batches: { id: string }[]) => batches.map(({ id }) => id);
const marks = async (project: Project, ...names: string[]) =>
  Object.fromEntries(
    (await recordsOf(project))
      .filter(({ batch }) => names.length === 0 || names.includes(batch ?? ''))
      .map(({ path, print }) => [path, print]),
  );

describe('a breakdown', () => {
  it('starts with the foundation, and has no other', async () => {
    const project = await planned();
    await cut(project);
    const [base, slots, ...others] = four as [BatchToPlan, BatchToPlan, ...BatchToPlan[]];
    for (const wrong of [
      [{ ...base, isFoundation: false }, slots],
      [base, { ...slots, isFoundation: true }],
      [slots, base],
    ])
      await expect(setBreakdown(project, wrong)).rejects.toThrow('The first batch is the foundation');
    // Refused, it wrote nothing.
    expect(ids(await breakdownOf(project))).toEqual(ids([base, slots, ...others]));
  });

  it('refuses batches that need each other, and names the circle', async () => {
    const project = await planned();
    await cut(project);
    const circle = [
      batch('base', [], true),
      batch('slots', ['reminders']),
      batch('booking', ['slots']),
      batch('reminders', ['booking']),
    ];
    await expect(setBreakdown(project, circle)).rejects.toThrow(/: slots > reminders > booking > slots$/);
    await expect(setBreakdown(project, [batch('base', ['base'], true)])).rejects.toThrow(/: base > base$/);
  });

  it.each([
    ['nothing', [], 'damaged'],
    ['a batch before the one it needs', [four[0], four[2], four[1]], 'damaged'],
    ['a batch that needs one nobody planned', [four[0], batch('slots', ['calendar'])], 'unknown'],
    ['the same batch twice', [four[0], four[1], four[1]], 'exists'],
    ['one record for two', [four[0], { ...batch('slots'), record: four[0]?.record }], 'exists'],
    ['a record that is not written', [four[0], batch('payments')], 'unknown'],
    ['a record out of its folder', [{ ...four[0], record: 'docs/adr/../specs.md' }], 'damaged'],
    ['a name that leads elsewhere', [{ ...four[0], id: '../base' }], 'outside'],
  ])('refuses %s', async (_, wrong, code) => {
    const project = await planned();
    await cut(project);
    await expect(setBreakdown(project, wrong)).rejects.toMatchObject({ code });
    expect(ids(await breakdownOf(project))).toEqual(ids(four));
  });

  it('says what a name is made of, for the agent to find another one', async () => {
    const project = await planned();
    await cut(project);
    const rule = 'It is made of small letters, digits and dashes, 64 at most';
    const { id: _, ...none } = batch('base', [], true);
    for (const [wrong, given] of [
      [{ ...none, id: 'Base_1' }, '"Base_1"'],
      [none, 'there is none'],
    ])
      await expect(setBreakdown(project, [wrong])).rejects.toMatchObject({
        message: `Not a name the engine accepts: ${given}. ${rule}`,
      });
  });

  it('takes the place of the one before, and says once that it did', async () => {
    const project = await planned();
    await cut(project);
    await setBreakdown(project, four);
    await setBreakdown(project, four.slice(0, 2));
    expect(ids(await breakdownOf(project))).toEqual(['base', 'slots']);
    await expect(text(project, 'batches/booking.yaml')).rejects.toThrow();
    // To plan the same again is no progress.
    expect((await text(project, 'journal.jsonl')).match(/"event":"planned"/g)).toHaveLength(2);
  });

  it('waits for the person to say where the acceptance tests go, and for its stage', async () => {
    const project = await planned();
    await rm(join(project.root, 'project.yaml'), { force: true });
    await rm(file(project, 'project.yaml'), { force: true });
    for (const { id, record: path } of four) await write(project, path, record(id));
    await expect(setBreakdown(project, four)).rejects.toMatchObject({ code: 'too-soon' });
    const early = await repository({ ready: { type: 'file', path: 'ready.md' } });
    await expect(setBreakdown(early, four)).rejects.toMatchObject({ code: 'not-at-work' });
  });
});

describe('the acceptance tests of the batches', () => {
  const proof = (project: Project) => prove(project, stage, 'acceptance-tests');

  it('tick their box when they are there, seen and red', async () => {
    const project = await planned();
    // Those of the foundation are not looked at: it is not there to run them.
    await cut(project, { base: 'green' });
    expect(await proof(project)).toMatchObject({ passed: true, batches: ids(four), count: { tests: 4 } });
    await write(project, 'tests/acceptance/slots/opens.js', 'green');
    const seen = (await gateOf(project, stage)).boxes.find(({ id }) => id === 'acceptance-tests');
    expect(seen).toMatchObject({ status: 'empty', stale: true });
  });

  it.each([
    ['has no file', { slots: '', reminders: '' }, 'no-acceptance-test', ['slots', 'reminders']],
    ['passes before there is any code', { booking: 'green' }, 'green-tests', ['booking']],
    ['is not seen by the runner', { booking: 'unseen' }, 'not-seen', ['booking']],
    ['is skipped', { reminders: 'skipped' }, 'not-seen', ['reminders']],
    ['passes among red ones', { booking: 'red green' }, 'green-tests', ['booking']],
    ['is skipped among red ones', { slots: 'red skipped' }, 'not-seen', ['slots']],
  ])('leave it empty when one %s, and it says which', async (_, says, reason, batches) => {
    const project = await planned();
    await cut(project, says);
    expect(await proof(project)).toMatchObject({ passed: false, reason, batches });
  });

  it('wait for the foundation when nothing can run them yet, and the proof counts nothing', async () => {
    const project = await planned({ hasRunner: false });
    await cut(project);
    const found = await proof(project);
    expect(found).toMatchObject({ passed: true, batches: ids(four) });
    expect(found.count).toBeUndefined();
  });

  it('run only what the person agreed to', async () => {
    const project = await planned();
    await cut(project);
    await fillIdentity(project, { testCommand: [node, 'other.mjs'] });
    expect(await proof(project)).toMatchObject({ passed: false, reason: 'not-agreed' });
    expect(await pendingOf(project)).toContainEqual({
      agreement: { place: stage, box: 'acceptance-tests', command: [node, 'other.mjs'] },
    });
  });

  it.each<[string, string[], string, boolean]>([
    ['vitest', ['tests/acceptance/booking/a.test.ts'], convention, true],
    ['another batch', ['tests/acceptance/booking-list/a.test.ts'], convention, false],
    ['the unit tests of the same name', ['src/booking/a.test.ts'], convention, false],
    ['pytest', ['tests.acceptance.booking.test_a.TestOpens'], convention, true],
    ['PHPUnit', ['/work/clinic/tests/acceptance/booking/OpensTest.php', 'OpensTest'], convention, true],
    ['Go', ['example.org/clinic/tests/acceptance/booking'], convention, true],
    ['Java', ['acceptance.booking.OpensTest'], 'src/test/java/acceptance/{batch}/', true],
    ['Playwright, from its own folder', ['booking/opens.js'], convention, true],
    ['the end of a file, without its batch', ['opens.js'], convention, false],
    ['Windows', ['C:\\work\\tests\\acceptance\\booking\\opens.js'], convention, true],
    ['one file for a batch', ['tests/acceptance/booking.test.ts'], 'tests/acceptance/{batch}.test.ts', true],
    ['the same end under another folder', ['other/acceptance/booking/a.test.ts'], convention, false],
    ['nothing', [], convention, false],
  ])('are known by what the report says of them: %s', (_, labels, where, is) => {
    const place = where.replace(/\/$/, '').replace('{batch}', 'booking');
    const files = [where.endsWith('/') ? `${place}/opens.js` : place];
    expect(isOfBatch(labels, place, files)).toBe(is);
  });

  it.each<[string, string[], string, boolean]>([
    ['vitest', ['tests/acceptance/booking/opens.test.ts'], 'opens.test.ts', true],
    ['another file', ['tests/acceptance/booking/opens.test.ts'], 'more.test.ts', false],
    ['a file whose name starts the same', ['tests/acceptance/booking/opens.test.ts'], 'open.test.ts', false],
    ['pytest', ['tests.acceptance.booking.test_a.TestOpens'], 'test_a.py', true],
    ['pytest, from a folder in it', ['tests.acceptance.booking.day.test_a'], 'day/test_a.py', true],
    ['Playwright, from its own folder', ['booking/opens.js'], 'opens.js', true],
    ['Windows', ['C:\\work\\tests\\acceptance\\booking\\opens.js'], 'opens.js', true],
    ['Go, that says a folder', ['example.org/clinic/tests/acceptance/booking'], 'opens_test.go', false],
    ['a name without its batch', ['opens.js'], 'opens.js', false],
    ['nothing', [], 'opens.js', false],
  ])('are named one by one, or not: %s', (_, labels, file, is) => {
    const place = 'tests/acceptance/booking';
    expect(isOfFile(labels, place, `${place}/${file}`)).toBe(is);
  });

  it('are written at the breakdown, in their place and nowhere else', async () => {
    const project = await planned();
    expect(await refusalToWrite(project, 'tests/acceptance/booking/opens.js')).toBeUndefined();
    expect(await refusalToWrite(project, 'tests/acceptance/helpers.js')).toBeUndefined();
    expect(await refusalToWrite(project, 'docs/adr/0001-base.md')).toBeUndefined();
    for (const path of ['tests/unit/a.js', 'src/a.js', 'run-tests.mjs', 'docs/specs.md'])
      expect(await refusalToWrite(project, path), path).toContain('not written now');
  });

  it.each([
    'tests/',
    'tests/acceptance',
    '{batch}/',
    '../{batch}/',
    'docs/{batch}/',
    '**/{batch}/',
    '/a/{batch}',
  ])('have a place that holds the name of the batch, and not %s', async (acceptance) => {
    const project = await planned();
    await expect(fillIdentity(project, { acceptance })).rejects.toMatchObject({ code: 'damaged' });
  });
});

describe('a decision record', () => {
  const seen = async (project: Project, id: string) =>
    (await gateOf(project, stage)).boxes.find((box) => box.id === id)?.status;

  it('is accepted by default in a project that nobody waits for, and says so', async () => {
    const project = await planned();
    await cut(project);
    await setPace(project, false);
    const path = four[1]?.record ?? '';
    // The rest of the gate can still change what they say.
    const isReady = async () =>
      (await pendingOf(project)).some((one) => 'records' in one && one.records.early === undefined);
    for (const { id } of (await gateOf(project, stage)).boxes) await prove(project, stage, id);
    if (await isReady())
      expect(await takeNext(project, { core: '/nowhere', packs: '/nowhere' })).toBe('records');
    else await acceptRecords(project, await marks(project), 'the app');
    expect(await readFile(join(project.root, path), 'utf8')).toMatch(/Accepted by default — \d{4}/);
    expect(await seen(project, 'decisions')).toBe('ticked');
  });

  it('is accepted by the person as they read it, and does not change after that', async () => {
    const project = await planned();
    await cut(project);
    await acceptRecords(project, await marks(project, 'slots'));
    const path = four[1]?.record ?? '';
    const words = await read(project, path);
    expect(words).toMatch(/^- \*\*Status\*\*: Accepted — \d{4}-\d\d-\d\d$/m);
    expect(words.replace(/Accepted.*/, 'Proposed')).toBe(record('slots'));
    const [line] = (await text(project, 'person.jsonl'))
      .trim()
      .split('\n')
      .slice(-1)
      .map((one) => JSON.parse(one));
    const now = (await recordsOf(project)).find((one) => one.path === path);
    expect(line).toMatchObject({ act: 'accept', by: 'the person', records: { [path]: now?.print } });
    expect(now).toMatchObject({ status: 'accepted', batch: 'slots', title: 'The batch slots', tests: 2 });
    expect(await refusalToWrite(project, path)).toContain('does not change any more');
    // The word is taken out by a command: it is accepted no more, and still not for the agent to write.
    await write(project, path, record('slots').replace('Words.', 'Other words.'));
    expect((await recordsOf(project)).find((one) => one.path === path)?.status).toBe('proposed');
    expect(await refusalToWrite(project, path)).toContain('does not change any more');
  });

  it('is not accepted by not being there', async () => {
    const project = await planned();
    await cut(project);
    for (const { record } of four) await rm(join(project.root, record));
    expect(await prove(project, stage, 'decisions')).toMatchObject({ reason: 'no-file' });
    expect(await refusalToStop(project)).toContain('- records: ');
    expect((await gateOf(project, stage)).missing).toContain('decisions');
  });

  it('is not accepted by the word that the agent writes in it', async () => {
    const project = await planned();
    await cut(project);
    await write(project, four[1]?.record ?? '', record('slots', '- **Status**: Accepted — 2026-12-26'));
    await write(project, four[2]?.record ?? '', record('booking', '- **Status**: Superseded by ADR-0009'));
    await acceptRecords(project, await marks(project, 'base', 'reminders'));
    expect(await prove(project, stage, 'decisions')).toMatchObject({
      reason: 'not-accepted',
      files: [four[1]?.record, four[2]?.record],
    });
  });

  it('is accepted with the others, or none is when one has changed', async () => {
    const project = await planned();
    await cut(project);
    const given = await marks(project);
    await write(project, four[3]?.record ?? '', record('reminders').replace('Words.', 'Fewer words.'));
    await expect(acceptRecords(project, given)).rejects.toMatchObject({ code: 'changed' });
    expect((await recordsOf(project)).map(({ status }) => status)).toEqual(Array(4).fill('proposed'));
    await expect(acceptRecords(project, {})).rejects.toMatchObject({ code: 'damaged' });
    await expect(acceptRecords(project, { 'docs/specs.md': 'a' })).rejects.toMatchObject({ code: 'changed' });
    await acceptRecords(project, await marks(project));
    expect(await seen(project, 'decisions')).toBe('ticked');
    await expect(acceptRecords(project, await marks(project))).rejects.toMatchObject({ code: 'changed' });
  });

  it('is replaced by another one that the person accepted, and not by a word', async () => {
    const project = await planned();
    await cut(project);
    await acceptRecords(project, await marks(project));
    const path = four[1]?.record ?? '';
    // A command writes it: no tool can.
    const over = record('slots', '- **Status**: Superseded by ADR-0009').replace('- [ ] It closes.', '');
    await write(project, path, over);
    const status = async () => (await recordsOf(project)).find((one) => one.path === path)?.status;
    expect(await status()).toBe('proposed');
    expect(await seen(project, 'decisions')).toBe('empty');
    await write(project, 'docs/adr/0009-slots.md', record('slots'));
    expect(await status()).toBe('proposed');
    const next = (await recordsOf(project)).find(({ number }) => number === '0009');
    await acceptRecords(project, { 'docs/adr/0009-slots.md': next?.print ?? '' });
    expect(await status()).toBe('superseded');
    expect(await seen(project, 'decisions')).toBe('ticked');
    // One that no batch comes from, too, once it was accepted.
    await write(project, 'docs/adr/0009-slots.md', record('slots', '- **Status**: Superseded by ADR-0010'));
    expect((await recordsOf(project)).at(-1)?.status).toBe('proposed');
  });

  it('is accepted in the language it is written in', async () => {
    const project = await planned();
    await cut(project);
    await write(project, four[1]?.record ?? '', record('slots', '- **Statut** : Proposée'));
    await acceptRecords(project, await marks(project, 'slots'));
    expect(await read(project, four[1]?.record ?? '')).toMatch(/^- \*\*Statut\*\* : Acceptée — \d{4}/m);
  });

  it('is proposed, accepted, done or superseded', async () => {
    const project = await planned();
    await cut(project);
    await acceptRecords(project, await marks(project, 'base', 'slots'));
    await write(project, 'docs/adr/0000-before.md', '# Before\n\nStatus: superseded by ADR-0001\n');
    await write(project, 'docs/adr/README.md', '# The index\n');
    const state = JSON.parse(await text(project, 'state.json'));
    state.batches[0].status = 'done';
    await put(project, 'state.json', JSON.stringify(state));
    expect((await recordsOf(project)).map(({ number, status }) => [number, status])).toEqual([
      ['0000', 'superseded'],
      ['0001', 'done'],
      ['0002', 'accepted'],
      ['0003', 'proposed'],
      ['0004', 'proposed'],
    ]);
  });

  it('has the sections of its form, in either language', async () => {
    const project = await planned();
    await cut(project);
    expect(await prove(project, stage, 'records')).toMatchObject({ passed: true });
    const form = documents.find(({ path }) => path === 'docs/adr/NNNN-title.md')?.texts ?? {};
    for (const words of Object.values(form)) {
      // As it is given, nothing is written in it.
      await write(project, four[1]?.record ?? '', words);
      expect(await prove(project, stage, 'records')).toMatchObject({
        reason: 'no-section',
        sections: expect.arrayContaining([{ en: 'Decision', fr: 'Décision' }]),
      });
      const full = words.replace(/<!--[\s\S]*?-->/g, 'Words.').replace('- [ ]', '- [ ] It opens.');
      await write(project, four[1]?.record ?? '', full);
      expect(await prove(project, stage, 'records')).toMatchObject({ passed: true });
    }
    await write(project, four[2]?.record ?? '', record('booking', ''));
    expect(await prove(project, stage, 'records')).toMatchObject({ files: [four[2]?.record] });
    await rm(join(project.root, four[3]?.record ?? ''));
    expect(await prove(project, stage, 'records')).toMatchObject({ reason: 'no-file' });
  });
});

describe('the gate of the breakdown', () => {
  it('opens once nothing is asked any more, and each record is accepted', async () => {
    const project = await planned();
    expect(await prove(project, stage, 'batches')).toMatchObject({ reason: 'not-planned' });
    await cut(project);
    const question = { text: 'How long is a slot?', options: ['15', '30'], recommended: '30', why: 'Usual' };
    const [id = ''] = await ask(project, [question]);
    for (const box of ['batches', 'records', 'acceptance-tests']) await prove(project, stage, box);
    expect(await prove(project, stage, 'no-open-question')).toMatchObject({ reason: 'not-answered' });
    // The person is called to accept them last: a ruling can still change them.
    const waits = { place: stage, box: 'decisions', count: 4 };
    expect(await pendingOf(project)).toContainEqual({ records: { ...waits, early: true } });
    expect((await whereOf(project)).pending.some((one) => 'records' in one)).toBe(false);
    await rule(project, [{ id, answer: '30' }]);
    expect(await prove(project, stage, 'rulings')).toMatchObject({ reason: 'not-written-down' });
    await write(project, four[1]?.record ?? '', record('slots').replace('Words.', 'Thirty minutes (R-1).'));
    await noteTold(project, await untold(project));
    expect(await refusalToStop(project)).toContain('- rulings: ');
    for (const box of ['no-open-question', 'rulings']) await prove(project, stage, box);
    expect(await pendingOf(project)).toEqual([{ records: waits }]);
    expect(await whereOf(project)).toMatchObject({ status: 'waiting', pending: [{ records: waits }] });
    // What is left is for the person: the agent stops.
    expect(await refusalToStop(project)).toBeUndefined();

    await acceptRecords(project, await marks(project, 'base', 'slots', 'booking'));
    expect(await gateOf(project, stage)).toMatchObject({ open: false, missing: ['decisions'] });
    await acceptRecords(project, await marks(project, 'reminders'));
    // Ticked an instant after their word: an agent that stops in between is not sent back for it.
    const file = '.dummy-proof/stages/3.yaml';
    const ticked = await readFile(join(project.root, file), 'utf8');
    const empty = ticked.replace(/(id: decisions[\s\S]*?status: )ticked\n\s+proof: \S+/, '$1empty');
    expect(empty).not.toBe(ticked);
    await write(project, file, empty);
    expect((await gateOf(project, stage)).missing).toEqual(['decisions']);
    expect(await refusalToStop(project)).toBeUndefined();
    const gate = await gateOf(project, stage);
    expect(gate).toMatchObject({ open: true, missing: [], strays: [] });
    await sign(project, gate.print);
    expect((await readState(project)).status).toBe('signed');
    expect(git(project, 'status', '--porcelain')).not.toContain('raw');
  });
});

describe('a range of batches', () => {
  const all = four.map((one) => ({ ...one, status: 'todo' as const }));

  it('is in the order they need each other, whatever the order of the ticks', () => {
    expect(rangeOf(all, ['booking', 'base', 'slots'])).toEqual({ order: ['base', 'slots', 'booking'] });
    expect(rangeOf(all, [])).toEqual({ order: [] });
  });

  it('is refused when it skips one that is not done, and says which', () => {
    expect(rangeOf(all, ['base', 'booking', 'reminders'])).toEqual({
      waits: [{ batch: 'booking', needs: ['slots'] }],
    });
    const done = all.map((one, i) => (i < 2 ? { ...one, status: 'done' as const } : one));
    expect(rangeOf(done, ['base', 'booking', 'reminders'])).toEqual({ order: ['booking', 'reminders'] });
  });
});
