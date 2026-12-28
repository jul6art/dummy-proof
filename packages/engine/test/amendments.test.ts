import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  amendmentsOf,
  breakdownOf,
  changedIn,
  gateOf,
  noteTold,
  openProject,
  type Project,
  pendingOf,
  toSign as printOf,
  prove,
  rangeOf,
  readState,
  recordsOf,
  refusalToStop,
  refusalToWrite,
  startBatch,
  untold,
} from '@dummy-proof/engine';
import {
  acceptRecords,
  deliveryOf,
  goOn,
  refuseChange,
  returnsOf,
  returnTo,
  runBatches,
  sign,
  signBox,
  waive,
} from '@dummy-proof/engine/person';
import { describe, expect, it } from 'vitest';
import {
  accept,
  at,
  boxes,
  change,
  developed,
  four,
  made,
  marks,
  next,
  read,
  recordAt,
  recordOf,
  said,
  specs,
  statusOf,
  write,
} from './helpers/developed.ts';
import { killed, put, text } from './helpers/project.ts';
import { git } from './helpers/repository.ts';

describe('a change of decision', () => {
  it('is a new record: the one that was accepted is not written again', async () => {
    const project = await developed('base');
    expect(await refusalToWrite(project, recordOf('slots'))).toContain(
      'A decision that changes is a new record',
    );
    expect(await refusalToWrite(project, change)).toBeUndefined();
    await write(project, change, said({ Reopens: '`base`' }));
    expect(await refusalToWrite(project, change)).toBeUndefined();
    // By a command, no hook sees it: the gate does.
    await write(project, recordOf('slots'), 'Another decision\n');
    expect((await gateOf(project, { stage: 4 })).strays).toEqual([recordOf('slots')]);
    await write(project, change, said({ Reopens: '`base`' }));
    // It is not a new one either.
    expect((await amendmentsOf(project)).map(({ path }) => path)).toEqual([change]);
  });

  it('says what it does, in English and in French, on one line or on several', async () => {
    const project = await developed('base', 'slots');
    const does = {
      replaces: [{ path: recordOf('slots') }, { path: recordOf('base'), part: 'It has base.' }],
      reopens: ['slots', 'base'],
      adds: ['zones'],
      drops: ['notes'],
      specs: ['The day', 'Zones'],
      problems: [],
    };
    const english = said({
      Supersedes: 'ADR-0002, ADR-0001 ("It has base.")',
      Reopens: '`slots`, and\n  `base`',
      Adds: '`zones` (needs `base`)',
      Drops: '`notes`',
      Specs: '`The day`, `Zones`',
    });
    await write(project, change, english);
    // What it drops is replaced by it, without a word more.
    const replaces = [...does.replaces, { path: recordOf('notes') }];
    // The two of them cannot be built from the same record.
    const problems = [{ why: 'same-record', about: change }];
    expect(await amendmentsOf(project)).toMatchObject([{ ...does, replaces, problems }]);
    const french = english
      .replace('Supersedes**:', 'Remplace** :')
      .replace('Reopens**:', 'Rouvre** :')
      .replace('Adds**:', 'Ajoute** :')
      .replace('Drops**:', 'Retire** :')
      .replace('Specs**:', 'Specs** :')
      .replace('Status**: Proposed', 'Statut** : Proposée');
    await write(project, change, french);
    expect(await amendmentsOf(project)).toMatchObject([{ ...does, replaces, problems }]);
    // What is not said is named as the record names it.
    await write(project, change, french.replace('Retire** : `notes`', 'Retire** : les notes'));
    expect((await amendmentsOf(project))[0]?.problems).toContainEqual({ why: 'unsaid', about: 'Retire' });
  });

  it.each<[string, Record<string, string>, object]>([
    ['says nothing of the batches', { Reopens: '' }, { why: 'unsaid', about: 'Reopens' }],
    ['says it without a name', { Drops: 'the notes' }, { why: 'unsaid', about: 'Drops' }],
    ['replaces what nobody accepted', { Supersedes: 'ADR-0012' }, { why: 'no-record', about: 'ADR-0012' }],
    [
      'replaces words that are not there',
      { Supersedes: 'ADR-0001 ("Never")' },
      { why: 'no-record', about: 'ADR-0001 (Never)' },
    ],
    ['opens again what is not planned', { Reopens: '`other`' }, { why: 'no-batch', about: 'other' }],
    ['needs what is not planned', { Adds: '`zones` (needs `other`)' }, { why: 'no-batch', about: 'other' }],
    ['adds one that is there', { Adds: '`slots`' }, { why: 'taken', about: 'slots' }],
    ['adds one that is no name', { Adds: '`../zones`' }, { why: 'taken', about: '../zones' }],
    [
      'forgets the batch of what it replaces',
      { Supersedes: 'ADR-0002' },
      { why: 'unplaced', about: 'slots' },
    ],
    [
      'goes in a circle',
      { Reopens: '`slots` (needs `booking`)' },
      { why: 'circle', about: 'slots > booking > slots' },
    ],
    ['drops what the others are built on', { Drops: '`base`' }, { why: 'foundation', about: 'base' }],
    [
      'names a record that is not there',
      { Adds: '`zones` (ADR-0010)' },
      { why: 'no-record', about: 'ADR-0010' },
    ],
  ])('is not accepted when it %s', async (_, lines, problem) => {
    const project = await developed();
    await write(project, change, said(lines));
    const [seen] = await amendmentsOf(project);
    expect(seen?.problems).toContainEqual(problem);
    const before = await text(project, 'state.json');
    await expect(accept(project)).rejects.toMatchObject({ code: 'damaged' });
    expect(await text(project, 'state.json')).toBe(before);
    expect(await read(project, change)).toBe(said(lines));
    // The agent puts it right: the person is not asked for it.
    expect((await pendingOf(project)).some((one) => 'change' in one)).toBe(false);
  });

  it('takes effect when the person accepts it, and not before', async () => {
    const project = await developed('base', 'slots', 'booking', 'notes');
    expect((await prove(project, { stage: 4 }, 'batches')).passed).toBe(true);
    expect((await readState(project)).status).toBe('gate-ready');
    await write(project, change, said({ Supersedes: 'ADR-0002', Reopens: '`slots`' }));
    expect(await statusOf(project)).toMatchObject({ slots: 'done' });
    expect(await pendingOf(project)).toContainEqual({
      change: { path: change, number: '0009', title: 'A day has a time zone' },
    });
    // The agent can stop: the person has something to read.
    expect(await refusalToStop(project)).toBeUndefined();
    const [seen] = await amendmentsOf(project);
    // What is built on it is said, whoever forgot it.
    expect(seen).toMatchObject({ unnamed: ['booking'], goesBack: false, problems: [] });

    await accept(project);
    expect(await statusOf(project)).toEqual({
      base: 'done',
      slots: 'reopened',
      booking: 'done',
      notes: 'done',
    });
    expect((await readState(project)).status).toBe('open');
    expect((await gateOf(project, { stage: 4 })).boxes[0]).toMatchObject({ status: 'empty' });
    const gate = await gateOf(project, { batch: 'slots' });
    expect(gate.boxes.map(({ status }) => status)).toEqual(Array(4).fill('empty'));
    expect(await read(project, recordOf('slots'))).toMatch(
      /^- \*\*Status\*\*: Superseded by ADR-0009 — 20\d\d-/m,
    );
    expect(await recordAt(project, recordOf('slots'))).toMatchObject({
      status: 'superseded',
      replacedBy: [change],
    });
    // From now on, the batch is made from the new one.
    expect(await recordAt(project, change)).toMatchObject({
      status: 'accepted',
      batch: 'slots',
      needs: ['base'],
    });
    expect(await changedIn(project.root)).toMatchObject([
      { record: change, replaced: [recordOf('slots')], reopened: ['slots'], added: [], dropped: [] },
    ]);
    // The delivery record lists it, with the day it was decided.
    const about = { at: '2026-01-10T09:00:00.000Z', product: '1.0.0', packs: [], brief: false };
    expect((await deliveryOf(project, about)).changes).toMatchObject([
      { at: expect.stringMatching(/^20\d\d-/), title: 'A day has a time zone', reopened: ['slots'] },
    ]);
    // The records are the doing of the person, and nobody changes them any more.
    expect(gate.strays).toEqual([]);
    expect(await refusalToWrite(project, change)).toContain('does not change any more');
    await expect(accept(project)).rejects.toMatchObject({ code: 'changed' });
  });

  /** All that the project keeps, but what git knows nothing of. */
  const kept = async (project: Project) => {
    const names = await readdir(join(project.root, '.dummy-proof'), { recursive: true, withFileTypes: true });
    const files = names
      .filter((one) => one.isFile() && !/^journal\.jsonl$|^lock$|\.tmp$/.test(one.name))
      .map((one) => join(one.parentPath, one.name));
    const all = [...files, ...four.map((id) => join(project.root, recordOf(id))), join(project.root, change)];
    return Object.fromEntries(
      await Promise.all(all.sort().map(async (one) => [one, await readFile(one, 'utf8')])),
    );
  };
  const whole = {
    Reopens: '`slots`',
    Supersedes: 'ADR-0001 ("It has base.")',
    Adds: '`zones` (needs `base`)',
    Specs: '`The day`',
  };
  const effects = { base: 'done', slots: 'reopened', booking: 'todo', notes: 'todo', zones: 'todo' };

  it('takes effect as a whole, or not at all', async () => {
    const project = await developed('base', 'slots');
    await write(project, change, said(whole));
    const before = await kept(project);
    // Its last batch cannot be written: the ones before it are.
    const obstacle = join(project.root, '.dummy-proof/batches/zones/batch.yaml');
    await mkdir(obstacle, { recursive: true });
    await expect(accept(project)).rejects.toThrow();
    expect(await kept(project)).toEqual(before);
    expect((await pendingOf(project)).filter((one) => 'change' in one)).toHaveLength(1);
    await rm(obstacle, { recursive: true });
    await accept(project);
    expect(await statusOf(project)).toEqual(effects);
  });

  it('is accepted again when the program was killed in the middle', async () => {
    const project = await developed('base', 'slots');
    await write(project, change, said(whole));
    const before = await kept(project);
    const here = (name: string) => fileURLToPath(new URL(`./helpers/${name}`, import.meta.url));
    // Killed once the batches are written, and the word of the person.
    const child = spawn(
      process.execPath,
      [
        '--import',
        new URL('./helpers/killed.ts', import.meta.url).href,
        here('accept.ts'),
        project.root,
        JSON.stringify(await marks(project, change)),
      ],
      { stdio: 'inherit' },
    );
    expect(await once(child, 'exit')).toEqual(killed);
    expect(await text(project, 'person.jsonl')).toContain('change-0009');
    // Whoever opens it next, even to read, has it as it was.
    const again = await openProject(project.root);
    expect(await kept(project)).toEqual(before);
    await accept(again);
    expect(await statusOf(project)).toEqual(effects);
  });

  it('is told to the agent, and the range waits for that', async () => {
    const project = await developed('base');
    await runBatches(project, ['slots', 'notes'], boxes);
    await write(project, change, said({ Reopens: '`base`' }));
    await made(project, 'slots');
    // The next batch can be the one it is about.
    expect((await readState(project)).next).toEqual(['notes']);
    await accept(project);
    const [answer] = await untold(project);
    expect(answer).toMatchObject({ change: { record: change, reopened: ['base'], added: [], specs: [] } });
    expect(await goOn(project, next)).toEqual({});
    await noteTold(project, await untold(project));
    await expect(goOn(project, next)).rejects.toThrow('needs base, that is not done');
  });

  it('replaces one decision of a record, and the rest of it stays', async () => {
    const project = await developed('base', 'slots');
    await write(project, change, said({ Supersedes: 'ADR-0002 ("It has slots.")', Reopens: '`slots`' }));
    await accept(project);
    expect(await read(project, recordOf('slots'))).toMatch(
      /^- \*\*Status\*\*: Accepted — \S+ ; superseded in part by ADR-0009 — \S+$/m,
    );
    const record = await recordAt(project, recordOf('slots'));
    expect(record).toMatchObject({ status: 'accepted', batch: 'slots', replacedBy: [change] });
    expect((await gateOf(project, { stage: 4 })).strays).toEqual([]);
  });
});

describe('a change of decision that the person refuses', () => {
  const why = 'The days are the ones of the clinic.\nNothing else.';
  const said1 = why.replace('\n', ' ');
  const refuse = async (project: Project, reason = why, ...paths: string[]) =>
    refuseChange(project, await marks(project, change, ...paths), reason);
  const proposed = said({ Supersedes: 'ADR-0002', Reopens: '`slots`', Specs: '`The day`' });

  it('says so with the day and the reason, and nothing else moves', async () => {
    const project = await developed('base', 'slots', 'booking');
    await write(project, change, proposed);
    const files = ['state.json', 'batches/slots/batch.yaml', 'batches/booking/batch.yaml', 'stages/4.yaml'];
    const all = async () => [
      await Promise.all(files.map((name) => text(project, name))),
      await read(project, recordOf('slots')),
      await read(project, 'docs/specs.md'),
    ];
    const before = await all();
    await refuse(project);
    expect(await all()).toEqual(before);
    const day = new Date().toISOString().slice(0, 10);
    expect(await read(project, change)).toBe(
      proposed.replace('Status**: Proposed', `Status**: Refused — ${day}: ${said1}`),
    );
    expect(await recordAt(project, change)).toMatchObject({ status: 'refused', reason: said1 });
    expect(await amendmentsOf(project)).toEqual([]);
    expect((await pendingOf(project)).some((one) => 'change' in one)).toBe(false);
    // The engine wrote it: no file is out of place.
    expect((await gateOf(project, { stage: 4 })).strays).toEqual([]);
    // It is refused once.
    await expect(refuse(project)).rejects.toMatchObject({ code: 'changed' });
    await expect(accept(project)).rejects.toThrow();
  });

  it('says why, in French too, without a key nor the rest of the record hidden', async () => {
    const project = await developed('base');
    await write(project, change, said({}));
    for (const [wrong, code] of [
      ['', 'damaged'],
      [' \n', 'damaged'],
      ['a'.repeat(401), 'damaged'],
      [`Use sk-${'a'.repeat(30)}`, 'secret'],
    ] as const)
      await expect(refuse(project, wrong), wrong).rejects.toMatchObject({ code });
    await expect(refuseChange(project, { [change]: 'another' }, why)).rejects.toMatchObject({
      code: 'changed',
    });
    expect(await amendmentsOf(project)).toHaveLength(1);
    expect(await read(project, change)).toBe(said({}));
    await write(project, change, said({}).replace('Status**: Proposed', 'Statut** : Proposée'));
    await refuse(project, 'Non <!-- $& ici');
    expect(await read(project, change)).toMatch(/^- \*\*Statut\*\* : Refusée — \S+ : Non &lt;!-- \$& ici$/m);
  });

  it('lets the range go on, once the agent knows it', async () => {
    const project = await developed('base');
    await runBatches(project, ['slots', 'notes'], boxes);
    await write(project, change, said({ Reopens: '`base`' }));
    await made(project, 'slots');
    expect((await readState(project)).next).toEqual(['notes']);
    await refuse(project);
    expect(await goOn(project, next)).toEqual({});
    expect(await untold(project)).toEqual([
      { id: 'refuse-0009-time-zones', refused: { record: change, reason: said1 } },
    ]);
    await noteTold(project, await untold(project));
    expect(await untold(project)).toEqual([]);
    expect(await goOn(project, next)).toEqual({ started: 'notes' });
  });

  it('is not written again by the agent, and keeps its number', async () => {
    const project = await developed('base');
    await write(project, change, said({ Reopens: '`base`' }));
    await refuse(project);
    expect(await refusalToWrite(project, change)).toContain('is refused: it does not change any more');
    const other = change.replace(/-[^-]*\.md$/, '-other.md');
    expect(await refusalToWrite(project, other)).toContain('has this number already');
    expect(await refusalToWrite(project, 'docs/adr/0010-other.md')).toBeUndefined();
    // By a command, no hook sees it.
    const refused = (await read(project, change)) ?? '';
    await write(project, change, said({ Reopens: '`base`' }));
    expect((await gateOf(project, { stage: 4 })).strays).toEqual([change]);
    expect((await recordAt(project, change))?.status).toBe('refused');
    expect(await amendmentsOf(project)).toEqual([]);
    await write(project, change, refused);
    await write(project, other, said({ Reopens: '`base`' }));
    expect((await amendmentsOf(project))[0]?.problems).toEqual([{ why: 'number', about: 'ADR-0009' }]);
    // Its file gone, the number is taken all the same.
    await rm(join(project.root, change));
    expect((await amendmentsOf(project))[0]?.problems).toEqual([{ why: 'number', about: 'ADR-0009' }]);
  });

  it('is not one because the agent wrote so', async () => {
    const project = await developed('base');
    await write(project, change, said({ Reopens: '`base`' }).replace('Proposed', 'Refused — 2026-01-01: no'));
    expect((await recordAt(project, change))?.status).toBe('proposed');
    expect((await pendingOf(project)).some((one) => 'change' in one)).toBe(true);
    await refuse(project);
    expect(await recordAt(project, change)).toMatchObject({ status: 'refused', reason: said1 });
  });

  it('has a reason that hides nothing, and that replaces no decision', async () => {
    const project = await developed('base');
    await write(project, change, said({}));
    await refuse(project, `<details><summary>no</summary> 3 < 4, superseded in part by ADR-0001`);
    expect(await read(project, change)).toContain(
      ': &lt;details>&lt;summary>no&lt;/summary> 3 < 4, superseded in part by ADR-0001',
    );
    const record = await recordAt(project, change);
    expect(record).toMatchObject({ status: 'refused' });
    expect(record?.replacedBy ?? []).toEqual([]);
  });

  it('is said to the agent each time, even for two records of the same number', async () => {
    const project = await developed('base');
    const other = change.replace('time-zones', 'another-way');
    await write(project, change, said({ Reopens: '`base`' }));
    await write(project, other, said({ Reopens: '`base`' }));
    // One after the other: each one has its own reason.
    const both = await marks(project, change, other);
    await expect(refuseChange(project, both, why)).rejects.toThrow('One change of decision');
    await refuse(project);
    await noteTold(project, await untold(project));
    await refuseChange(project, await marks(project, other), 'Nor this one');
    expect(await untold(project)).toMatchObject([{ refused: { record: other, reason: 'Nor this one' } }]);
  });

  it('takes with it the records that it alone brings, as the person read them', async () => {
    const project = await developed('base');
    const zones = 'docs/adr/0010-zones.md';
    await write(project, change, said({ Adds: '`zones` (ADR-0010, needs `base`)' }));
    await write(
      project,
      zones,
      ((await read(project, recordOf('notes'))) ?? '').replace(/Accepted — \S+/, 'Proposed'),
    );
    await expect(refuse(project)).rejects.toThrow('does not come with these records');
    await expect(refuse(project, why, zones, recordOf('base'))).rejects.toMatchObject({ code: 'changed' });
    await refuse(project, why, zones);
    const refused = (await recordsOf(project)).filter(({ status }) => status === 'refused');
    expect(refused.map(({ path }) => path)).toEqual([change, zones]);
    expect(await amendmentsOf(project)).toEqual([]);
  });

  it('leaves the records that another change brings too', async () => {
    const project = await developed('base');
    const [zones, other] = ['docs/adr/0010-zones.md', 'docs/adr/0011-more-zones.md'];
    const adds = { Adds: '`zones` (ADR-0010, needs `base`)' };
    await write(project, change, said(adds));
    await write(project, other, said(adds).replace('ADR-0009', 'ADR-0011'));
    const record = (await read(project, recordOf('notes'))) ?? '';
    await write(project, zones, record.replace(/Accepted — \S+/, 'Proposed'));
    await refuse(project);
    const statuses = (await recordsOf(project)).map(({ path, status }) => [path, status]);
    expect(statuses).toContainEqual([change, 'refused']);
    expect(statuses).toContainEqual([zones, 'proposed']);
    expect(await amendmentsOf(project)).toMatchObject([{ path: other, brings: [zones] }]);
    // The last one takes it along.
    await refuseChange(project, await marks(project, other, zones), why);
    expect(await amendmentsOf(project)).toEqual([]);
  });

  it('is not in the delivery record', async () => {
    const project = await developed('base', 'slots', 'booking', 'notes');
    const made = { app: '1.0.0', agent: '2.0.0' };
    const before = await deliveryOf(project, made as never);
    await write(project, change, said({ Reopens: '`base`' }));
    await refuse(project);
    expect(await deliveryOf(project, made as never)).toEqual(before);
  });

  it('is only one once the breakdown is signed', async () => {
    const project = await developed('base');
    await write(project, change, said({ Reopens: '`base`' }));
    const state = JSON.parse(await text(project, 'state.json'));
    await put(project, 'state.json', JSON.stringify({ ...state, stage: 3 }));
    await expect(refuse(project)).rejects.toMatchObject({ code: 'not-at-work' });
  });
});

describe('a batch that is opened again', () => {
  it('has its tests written again, kept once they are red, and its own commit', async () => {
    const project = await developed('base', 'slots');
    const test = 'tests/acceptance/slots/works.js';
    const place = { batch: 'slots' };
    expect(await refusalToWrite(project, test)).toContain('was accepted with its decision record');
    await write(project, change, said({ Supersedes: 'ADR-0002', Reopens: '`slots`' }));
    await accept(project);
    // Done, it starts from the commit where it starts again.
    expect(await text(project, 'batches/slots/batch.yaml')).not.toMatch(/^(from|finished|accepted):/m);
    expect(await refusalToWrite(project, test)).toBeUndefined();
    // The ones of the others stay as they were accepted.
    expect(await refusalToWrite(project, 'tests/acceptance/base/works.js')).toContain('was accepted');
    await startBatch(project, 'slots', boxes);
    // The code of before is there: these tests ask nothing new.
    expect(await prove(project, place, 'red')).toMatchObject({ passed: false, reason: 'green-tests' });
    expect(await prove(project, place, 'commit')).toMatchObject({ passed: false });
    await write(project, 'tests/acceptance/slots/zone.js', 'zone');
    expect(await prove(project, place, 'red')).toMatchObject({
      passed: true,
      count: { tests: 2, failures: 1 },
    });
    for (const one of [test, 'tests/acceptance/slots/zone.js'])
      expect(await refusalToWrite(project, one)).toContain('was accepted');
    expect((await gateOf(project, place)).strays).toEqual([]);
    await write(project, 'tests/acceptance/slots/zone.js', 'slots');
    expect((await gateOf(project, place)).strays).toEqual(['tests/acceptance/slots/zone.js']);
    await write(project, 'tests/acceptance/slots/zone.js', 'zone');
    await made(project, 'slots', 'slots zone');
    expect(await statusOf(project)).toMatchObject({ slots: 'done' });
    // Done again, it is a batch like the others.
    expect((await breakdownOf(project)).find(({ id }) => id === 'slots')?.reopenedBy).toBeUndefined();
  });

  it('does not hold the suite of the others, whose floor stays', async () => {
    const project = await developed('base', 'notes', 'slots');
    await write(project, change, said({ Reopens: '`notes`' }));
    await accept(project);
    const its = 'tests/acceptance/notes/works.js';
    await write(project, its, 'zone');
    await startBatch(project, 'booking', boxes);
    const suite = () => prove(project, { batch: 'booking' }, 'suite');
    await prove(project, { batch: 'booking' }, 'red');
    await write(project, 'src/booking.js', 'booking');
    // The last batch had three tests, one of them to come again, and this one brings its own.
    expect(await suite()).toMatchObject({ passed: true, atLeast: 3, toCome: 1, count: { tests: 3 } });
    await rm(join(project.root, 'tests/acceptance/base/works.js'));
    expect(await suite()).toMatchObject({ passed: true, count: { tests: 2 } });
    await rm(join(project.root, its));
    expect(await suite()).toMatchObject({ reason: 'fewer-tests' });
  });

  it('can have its tests written again in the middle of another batch', async () => {
    const project = await developed('base', 'slots');
    await startBatch(project, 'notes', boxes);
    await write(project, change, said({ Reopens: '`slots`' }));
    await accept(project);
    await write(project, 'tests/acceptance/slots/works.js', 'zone');
    await made(project, 'notes');
    // The next one starts with them there.
    await startBatch(project, 'booking', boxes).catch(() => undefined);
    expect(await statusOf(project)).toMatchObject({ slots: 'reopened', notes: 'done', booking: 'todo' });
  });

  it('goes on from where it had started when it was at work', async () => {
    const project = await developed('base');
    await startBatch(project, 'slots', boxes);
    const from = async () => /^from: (\w+)$/m.exec(await text(project, 'batches/slots/batch.yaml'))?.[1];
    const kept = () => text(project, 'proofs/raw/batches/slots/start.json');
    const [before, files] = [await from(), await kept()];
    await write(project, 'src/slots.js', 'slots');
    await write(project, change, said({ Reopens: '`slots`' }));
    await accept(project);
    expect(await statusOf(project)).toMatchObject({ slots: 'reopened' });
    git(project, 'commit', '-qm', 'docs: a time zone', '--', '.dummy-proof');
    await startBatch(project, 'slots', boxes);
    expect(await from()).toBe(before);
    // Its code was written since: it is still what the batch has changed.
    expect(await kept()).toBe(files);
  });

  it('is accepted alone, for each one moves the batches', async () => {
    const project = await developed('base', 'slots');
    const other = 'docs/adr/0010-notes.md';
    await write(project, change, said({ Reopens: '`slots`' }));
    await write(project, other, said({ Reopens: '`base`' }).replaceAll('0009', '0010'));
    expect(await amendmentsOf(project)).toHaveLength(2);
    await expect(accept(project, other)).rejects.toMatchObject({ code: 'too-soon' });
    expect(await statusOf(project)).toMatchObject({ base: 'done', slots: 'done' });
    await accept(project);
    expect(await amendmentsOf(project)).toMatchObject([{ path: other }]);
  });

  it.each([5, 7])('brings the project back to its development, from the stage %i', async (stage) => {
    const project = await developed('base', 'slots', 'booking', 'notes');
    await prove(project, { stage: 4 }, 'batches');
    await sign(project, (await gateOf(project, { stage: 4 })).print);
    await at(project, stage);
    const later = (await text(project, 'stages/0.yaml')).replace('stage: 0', `stage: ${stage}`);
    await put(project, `stages/${stage}.yaml`, later);
    await put(project, 'state.json', (await text(project, 'state.json')).replace('"signed"', '"open"'));
    expect(await prove(project, { stage }, 'ready')).toMatchObject({ passed: true });
    // At the last one, the project is delivered.
    await rm(join(project.root, '.dummy-proof/proofs/raw/reference.json'));
    if (stage === 7) await sign(project, (await gateOf(project, { stage })).print);
    // What the person saw of it, and joined to its boxes.
    const seen = [`stages/${stage}/ready`, 'batches/notes/ready', 'batches/base/ready'];
    for (const one of seen) await write(project, `.dummy-proof/joined/${one}/image.png`, 'an image');
    await write(project, change, said({ Reopens: '`notes`' }));
    expect(await amendmentsOf(project)).toMatchObject([{ goesBack: true, unnamed: [] }]);
    await accept(project);
    const isThere = (one: string) => existsSync(join(project.root, `.dummy-proof/joined/${one}/image.png`));
    expect(seen.map(isThere)).toEqual([false, false, true]);
    // What was proven on the way spoke of another product.
    for (const one of [4, stage])
      expect(await text(project, `stages/${one}.yaml`)).not.toMatch(/ticked|proof:/);
    expect(await readState(project)).toMatchObject({ stage: 4, status: 'open' });
    const gate = await gateOf(project, { stage: 4 });
    expect(gate).toMatchObject({ open: false, strays: [] });
    await runBatches(project, ['notes'], boxes);
  });
});

describe('a batch that is added', () => {
  it('comes with its record, after the ones it needs', async () => {
    const project = await developed('base');
    const its = 'docs/adr/0010-zones.md';
    const lines = { Adds: '`zones` (ADR-0010, needs `base`)', Reopens: '`booking` (needs `zones`)' };
    await write(project, change, said(lines));
    await write(project, its, '# The zones\n\n- **Status**: Proposed\n- **Needs**: ADR-0001\n');
    // The record of the batch is not a change of its own.
    expect(await amendmentsOf(project)).toMatchObject([{ path: change, brings: [its], problems: [] }]);
    await expect(accept(project)).rejects.toMatchObject({ code: 'changed' });
    await expect(acceptRecords(project, await marks(project, its))).rejects.toMatchObject({
      code: 'not-at-work',
    });
    await accept(project, its);
    expect((await readState(project)).batches.map(({ id }) => id)).toEqual([
      'base',
      'slots',
      'notes',
      'zones',
      'booking',
    ]);
    expect(await recordAt(project, its)).toMatchObject({
      status: 'accepted',
      batch: 'zones',
      needs: ['base'],
    });
    expect(await breakdownOf(project)).toContainEqual(
      expect.objectContaining({ id: 'booking', needs: ['slots', 'zones'], status: 'todo' }),
    );
    // Its tests are written now, and they are kept once they are seen red.
    await write(project, 'tests/acceptance/zones/works.js', 'zones');
    await startBatch(project, 'zones', boxes);
    expect(await refusalToWrite(project, 'tests/acceptance/zones/works.js')).toBeUndefined();
    await made(project, 'zones');
    expect(await refusalToWrite(project, 'tests/acceptance/zones/works.js')).toContain('was accepted');
  });
});

describe('a batch that is dropped', () => {
  it('does not follow the one at work any more', async () => {
    const project = await developed('base');
    await runBatches(project, ['slots', 'notes', 'booking'], boxes);
    await write(project, change, said({ Drops: '`notes`' }));
    await accept(project);
    expect(await readState(project)).toMatchObject({ next: ['booking'] });
    expect(await statusOf(project)).toMatchObject({ slots: 'in-progress', notes: 'dropped' });
  });

  it('is not to be done any more, nor waited for, and keeps its history', async () => {
    const project = await developed('base', 'slots');
    await write(project, change, said({ Drops: '`notes`, `slots`' }));
    expect(await amendmentsOf(project)).toMatchObject([{ unnamed: ['booking'], problems: [] }]);
    await accept(project);
    expect(await statusOf(project)).toEqual({
      base: 'done',
      slots: 'dropped',
      booking: 'todo',
      notes: 'dropped',
    });
    for (const id of ['slots', 'notes'])
      expect(await recordAt(project, recordOf(id))).toMatchObject({
        status: 'superseded',
        replacedBy: [change],
      });
    expect(await text(project, 'batches/slots/batch.yaml')).toContain('batch: slots');
    await expect(startBatch(project, 'notes', boxes)).rejects.toThrow('was dropped');
    expect(rangeOf(await breakdownOf(project), ['notes', 'booking'])).toEqual({ order: ['booking'] });
    // Its tests can go.
    expect(await refusalToWrite(project, 'tests/acceptance/slots/works.js')).toBeUndefined();
    await startBatch(project, 'booking', boxes);
    for (const { id } of boxes) await waive(project, { batch: 'booking' }, id, 'Not what is tried here');
    await goOn(project, next);
    expect(await prove(project, { stage: 4 }, 'batches')).toMatchObject({ passed: true });
  });
});

describe('the specs', () => {
  const path = 'docs/specs.md';
  const writes = (project: Project, words: string) => refusalToWrite(project, path, async () => words);

  it('are written again where the change says, and nowhere else, then signed', async () => {
    const project = await developed('base');
    await write(project, change, said({ Reopens: '`base`', Specs: '`The day`, `Zones`' }));
    expect(await refusalToWrite(project, path)).toContain('is not written now');
    await accept(project);
    const day = specs.replace('A day is a date.', 'A day has a zone.').replace('From 8', 'From 9');
    expect(await writes(project, day)).toBeUndefined();
    // Whoever applies the change could know which lines it is about: from here, nobody can say which section they are of.
    expect(await refusalToWrite(project, path, async () => undefined)).toContain('Nobody can say from here');
    const zones = '## Zones\n\nOne for each clinic.\n\n### Their names\n\nThe ones of the calendar.\n';
    expect(await writes(project, `${day}\n${zones}`)).toBeUndefined();
    // A new one goes beside the others. Under one of them, it would be a part of what the change does not name.
    expect(await writes(project, `${day}\n#${zones}`)).toContain('"clinic > booking > zones"');
    expect(await writes(project, specs.replace('One person', 'Two people'))).toContain('"clinic > booking"');
    expect(await writes(project, specs.replace(/## Booking[\s\S]*/, ''))).toContain('"clinic > booking"');
    expect(await writes(project, `${specs}\n## Payment\n\nBy card.\n`)).toContain('"clinic > payment"');
    // The name of a section that is there is this one, and no other with the same title.
    expect(await writes(project, `${specs}\n### The day\n\nBy card.\n`)).toContain(
      '"clinic > booking > the day"',
    );
    expect(
      await writes(project, specs.replace('### Its hours', '### Its hours\n\n#### In summer')),
    ).toBeUndefined();

    const gate = async () => gateOf(project, { stage: 4 });
    const toSign = async () => (await pendingOf(project)).filter((one) => 'signature' in one);
    expect((await gate()).boxes.at(-1)).toMatchObject({ id: 'specs-0009', status: 'empty' });
    // Nothing is written yet: there is nothing to sign.
    expect(await toSign()).toEqual([]);
    await write(project, path, `${day}\n## Payment\n`);
    expect((await gate()).strays).toEqual([path]);
    await write(project, path, `${day}\n## Zones\n\nOne for each clinic.\n`);
    expect((await gate()).strays).toEqual([]);
    expect(await toSign()).toMatchObject([{ signature: { box: 'specs-0009', early: true } }]);
    const place = { stage: 4 };
    expect(
      (await signBox(project, place, 'specs-0009', await printOf(project, place, 'specs-0009'))).passed,
    ).toBe(true);
    // Signed, they are closed again, and known as they are.
    expect((await gate()).strays).toEqual([]);
    expect(await refusalToWrite(project, path)).toContain('is not written now');
    await write(project, path, specs);
    expect((await gate()).strays).toEqual([path]);
  });

  it('stay closed when the change touches none of them', async () => {
    const project = await developed('base');
    await write(project, change, said({ Reopens: '`base`' }));
    await accept(project);
    expect(await refusalToWrite(project, path)).toContain('is not written now');
    expect((await gateOf(project, { stage: 4 })).boxes.map(({ id }) => id)).toEqual(['batches']);
  });
});

describe('a return to a batch', () => {
  it('does not undo what the person has decided since', async () => {
    const project = await developed('base', 'slots');
    await write(project, change, said({ Supersedes: 'ADR-0003', Reopens: '`booking`' }));
    await accept(project);
    await write(project, 'tests/acceptance/booking/works.js', 'zone');
    git(project, 'add', '-A');
    git(project, 'commit', '-qm', 'docs: a day has a time zone');
    await returnTo(project, 'base', (await returnsOf(project)).base ?? []);
    expect(await read(project, 'src/slots.js')).toBeUndefined();
    expect(await read(project, 'tests/acceptance/booking/works.js')).toBe('zone');
    expect(await recordAt(project, change)).toMatchObject({ status: 'accepted', batch: 'booking' });
    expect(await recordAt(project, recordOf('booking'))).toMatchObject({ status: 'superseded' });
    expect(await statusOf(project)).toMatchObject({ base: 'done', slots: 'todo', booking: 'todo' });

    // What was decided before the batch was done is in its commit: the return brings the project back to that.
    for (const id of ['slots', 'booking', 'notes']) {
      await startBatch(project, id, boxes);
      await made(project, id, id === 'booking' ? 'zone' : id);
    }
    await write(project, 'tests/acceptance/booking/more.js', 'zone');
    git(project, 'add', '-A');
    git(project, 'commit', '-qm', 'test: one more');
    await returnTo(project, 'booking', (await returnsOf(project)).booking ?? []);
    expect(await read(project, 'tests/acceptance/booking/more.js')).toBeUndefined();
    expect(await read(project, 'tests/acceptance/booking/works.js')).toBe('zone');
  });
});
