import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  amendmentsOf,
  askAboutPoints,
  type BoxTemplate,
  endReview,
  gateOf,
  isOfPoint,
  lookOf,
  noteTold,
  type Project,
  pendingOf,
  prove,
  readState,
  refusalToWrite,
  reportsOf,
  setScreens,
  startBatch,
  startReview,
  strangersOf,
  untested,
  untold,
  useKeys,
} from '@dummy-proof/engine';
import {
  acceptRecords,
  answerStrangers,
  fillIdentity,
  goOn,
  lookAt,
  type Pictured,
  printOfShots,
  rule,
  runBatches,
  takeOut,
  takeScreens,
  writeCorrections,
} from '@dummy-proof/engine/person';
import { describe, expect, it, onTestFinished } from 'vitest';
import { at, boxes, change, developed, marks, next, said, write } from './helpers/developed.ts';
import { installation } from './helpers/keys.ts';
import { box, text } from './helpers/project.ts';
import { git } from './helpers/repository.ts';

const day = () => {
  const now = new Date();
  const two = (one: number) => String(one).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
};
const picture = (name: string, address: string): Pictured => ({
  name,
  address,
  shots: [
    { device: 'desktop', width: 1280, height: 800, image: Buffer.from(`${name} on a computer`) },
    { device: 'phone', width: 390, height: 844, image: Buffer.from(`${name} on a phone`) },
  ],
});
const booking = picture('Booking', 'http://localhost:3000/book?day=2');
const slips = {
  picture: 0,
  device: 'phone',
  x: 0.6,
  y: 0.8,
  text: 'The “Book” button | slips\nunder',
} as const;
const french = { picture: 0, device: 'desktop', x: 0.62, y: 0.3, text: 'Not translated: “Suivant”' } as const;
const slot = { picture: 0, device: 'desktop', x: 0.7, y: 0.74, text: 'The slot is not shown again' } as const;
const three = [slips, french, slot];
const batch = () => `corrections-${day()}`;
const path = () => `docs/corrections/${day()}.md`;

/** The report, its record accepted, its tests written, and its batch at work. */
const each = { 'P-1': 'one', 'P-2': 'two', 'P-3': 'three' };
async function planned(tests: Record<string, string> = each, its = boxes) {
  const project = await developed('base');
  await writeCorrections(project, [booking], three);
  await write(project, change, said({ Adds: `\`${batch()}\`` }));
  for (const [name, words] of Object.entries(tests))
    await write(project, `tests/acceptance/${batch()}/${name}.js`, words);
  await acceptRecords(project, await marks(project, change));
  await startBatch(project, batch(), its);
  return project;
}

describe('the corrections that the person asks for', () => {
  it('are a report with a line for each pin: its screen, its width, its place, its words and its image', async () => {
    const project = await developed('base');
    const report = await writeCorrections(
      project,
      [booking, picture('Home', 'http://localhost:3000/')],
      three,
    );
    expect(report).toMatchObject({ path: path(), batch: batch() });
    const lines = (await readFile(join(project.root, path()), 'utf8')).split('\n');
    const rows = lines.filter((line) => line.startsWith('| P-'));
    expect(rows).toEqual([
      `| P-1 | Booking, http://localhost:3000/book?day=2 | phone, 390 px | 234 × 675 of 390 × 844 | The “Book” button \\| slips under | ![P-1](${day()}/booking-phone.png) |`,
      `| P-2 | Booking, http://localhost:3000/book?day=2 | desktop, 1280 px | 794 × 240 of 1280 × 800 | Not translated: “Suivant” | ![P-2](${day()}/booking-desktop.png) |`,
      `| P-3 | Booking, http://localhost:3000/book?day=2 | desktop, 1280 px | 896 × 592 of 1280 × 800 | The slot is not shown again | ![P-3](${day()}/booking-desktop.png) |`,
    ]);
    // The images that have a pin, and no other.
    const image = await readFile(join(project.root, `docs/corrections/${day()}/booking-phone.png`), 'utf8');
    expect(image).toBe('Booking on a phone');
    expect(existsSync(join(project.root, `docs/corrections/${day()}/home-phone.png`))).toBe(false);
    // The person wrote it: the stage does not hold it against the agent, that cannot change it.
    expect((await gateOf(project, { stage: 4 })).strays).toEqual([]);
    expect(await refusalToWrite(project, path())).toBeDefined();
  });

  it('are written in the language of the documents', async () => {
    const project = await developed('base');
    await fillIdentity(project, { documentsLanguage: 'fr' });
    await writeCorrections(project, [booking], [slips]);
    const written = await readFile(join(project.root, path()), 'utf8');
    expect(written).toContain('| Point | Écran | Largeur |');
    expect(written).toContain('| téléphone, 390 px | 234 × 675 sur 390 × 844 |');
  });

  it('are told to the agent once, and are another report the next time', async () => {
    const project = await developed('base');
    await writeCorrections(project, [booking], three);
    const waiting = await untold(project);
    expect(waiting).toMatchObject([{ corrections: { path: path(), batch: batch(), points: 3 } }]);
    await noteTold(project, waiting);
    expect(await untold(project)).toEqual([]);
    const second = await writeCorrections(project, [booking], [slot]);
    expect(second).toMatchObject({ path: `docs/corrections/${day()}-2.md`, batch: `${batch()}-2` });
    expect((await reportsOf(project)).map(({ points }) => points.length)).toEqual([3, 1]);
  });

  it('are refused without a pin, without its words, with a key in them, or before there is a product', async () => {
    const project = await developed('base');
    for (const [pins, code] of [
      [[], 'damaged'],
      [[{ ...slips, text: ' ' }], 'damaged'],
      [[{ ...slips, picture: 3 }], 'damaged'],
      [[{ ...slips, x: 1.2 }], 'damaged'],
      [[{ ...slips, y: -0.1 }], 'damaged'],
      [[{ ...slips, text: `sk-${'a'.repeat(30)}` }], 'secret'],
    ] as const)
      await expect(writeCorrections(project, [booking], [...pins])).rejects.toMatchObject({ code });
    await at(project, 2);
    await expect(writeCorrections(project, [booking], three)).rejects.toMatchObject({ code: 'too-soon' });
    expect(existsSync(join(project.root, 'docs/corrections'))).toBe(false);
  });

  it('leave the keys of an address and of a title out of what is written', async () => {
    const project = await developed('base');
    const key = `sk-${'a'.repeat(30)}`;
    const home = 'http://localhost:3000';
    const pictures = [
      picture('Sign in', `${home}/in?token=${key}`),
      picture('Sign in', `${home}/in?day=2#${key}`),
      picture('Reset', `${home}/reset/${key}?day=2`),
      picture(key, `http://me:secret-of-mine-1@localhost:3000/account?day=2#top`),
    ];
    const pins = pictures.map((_, i) => ({ ...slips, picture: i }));
    const { points } = await writeCorrections(project, pictures, pins);
    expect(points.map(({ screen, address }) => [screen, address])).toEqual([
      ['Sign in', `${home}/in`],
      // Two pages with the same title are not the same screen, nor the same image.
      ['Sign in 2', `${home}/in?day=2`],
      ['Reset', `${home}/`],
      ['/account', `${home}/account?day=2#top`],
    ]);
    expect(new Set(points.map(({ image }) => image)).size).toBe(4);
    for (const one of [
      await readFile(join(project.root, path()), 'utf8'),
      await text(project, 'person.jsonl'),
    ])
      expect(one).not.toMatch(/sk-a|secret-of-mine/);
  });

  it('are words, whatever a pin or the title of a page has in it', async () => {
    const project = await developed('base');
    const words = 'a \\ `run` <b>x</b> [a](http://x) *b* _c_ | d';
    await writeCorrections(project, [picture(words, 'http://localhost:3000/')], [{ ...slips, text: words }]);
    const lines = (await readFile(join(project.root, path()), 'utf8')).split('\n');
    const [row = ''] = lines.filter((line) => line.startsWith('| P-1'));
    const plain = 'a \\\\ \\`run\\` \\<b>x\\</b> \\[a\\](http://x) \\*b\\* \\_c\\_ \\| d';
    expect(row.split(plain)).toHaveLength(3);
  });

  it('wake up an agent that had said that it was blocked', async () => {
    const project = await developed('base');
    const state = JSON.parse(await text(project, 'state.json'));
    const blocked = 'Nothing left';
    await write(project, '.dummy-proof/state.json', JSON.stringify({ ...state, blocked }));
    expect((await readState(project)).blocked).toBeDefined();
    await writeCorrections(project, [booking], [slips]);
    expect((await readState(project)).blocked).toBeUndefined();
  });

  it('are a batch to do: the stage does not end while nobody has planned it', async () => {
    const project = await developed('base', 'slots', 'booking', 'notes');
    const place = { stage: 4 };
    expect(await prove(project, place, 'batches')).toMatchObject({ passed: true });
    await writeCorrections(project, [booking], three);
    expect((await gateOf(project, place)).open).toBe(false);
    const proof = await prove(project, place, 'batches');
    expect(proof).toMatchObject({ passed: false, reason: 'batches-left', batches: [batch()] });
  });
});

describe('a batch of corrections', () => {
  it('has the gate of any batch, and a test seen red for each point', async () => {
    const project = await planned({ 'P-1': 'one', 'P-2': 'two' });
    const place = { batch: batch() };
    const proof = await prove(project, place, 'red');
    expect(proof).toMatchObject({ passed: false, reason: 'points-not-tested', points: ['P-3'] });
    await write(project, `tests/acceptance/${batch()}/P-3.js`, 'three');
    expect(await prove(project, place, 'red')).toMatchObject({ passed: true });
    // The same boxes as the batch before it.
    const boxesOf = async (id: string) =>
      (await gateOf(project, { batch: id })).boxes.map(({ id, expects }) => [id, expects]);
    expect(await boxesOf(batch())).toEqual(await boxesOf('base'));
  });

  it('asks the person about a point that goes against a decision, and does it unless they take it out', async () => {
    const project = await planned({ 'P-1': 'one', 'P-2': 'two' });
    const place = { batch: batch() };
    const question = {
      text: 'ADR-0002 says that the slot is shown once. Change this decision?',
      options: ['Make a change of decision for it', 'Correct it all the same'],
      recommended: 'Make a change of decision for it',
      why: 'It is a decision, and not a defect',
    };
    const leave = 'Make a change of decision for it';
    await expect(askAboutPoints(project, batch(), ['P-9'], question, leave)).rejects.toMatchObject({
      code: 'unknown',
    });
    await expect(askAboutPoints(project, batch(), ['P-3'], question, 'Else')).rejects.toMatchObject({
      code: 'damaged',
    });
    const id = await askAboutPoints(project, batch(), ['P-3'], question, leave);
    expect(await pendingOf(project)).toMatchObject([{ id, question: { points: { ids: ['P-3'], leave } } }]);
    // As long as they have not answered, it is one of the batch.
    expect(await prove(project, place, 'red')).toMatchObject({ reason: 'points-not-tested' });
    // Only the answer that takes it out does: the other ones leave it in the batch.
    await rule(project, [{ id, answer: 'Correct it all the same' }]);
    expect(await prove(project, place, 'red')).toMatchObject({ reason: 'points-not-tested' });
    const again = await askAboutPoints(project, batch(), ['P-3'], question, leave);
    await rule(project, [{ id: again, answer: leave }]);
    expect(await prove(project, place, 'red')).toMatchObject({ passed: true });
    expect((await reportsOf(project))[0]?.points.map(({ isOut }) => isOut)).toEqual([false, false, true]);
  });

  it('can be asked about before it is planned, and has nothing to do when nothing is left', async () => {
    const project = await developed('base', 'slots', 'booking', 'notes');
    await writeCorrections(project, [booking], [slips]);
    const question = {
      text: 'The footer is fixed by ADR-0003. Keep it?',
      options: ['Leave it', 'Correct it'],
      recommended: 'Leave it',
      why: 'It was decided',
    };
    const id = await askAboutPoints(project, batch(), ['P-1'], question, 'Leave it');
    await rule(project, [{ id, answer: 'Leave it' }]);
    expect(await prove(project, { stage: 4 }, 'batches')).toMatchObject({ passed: true });
  });

  it('shows the screens of its points again, by their names, for the person to sign them', async () => {
    const project = await planned();
    await fillIdentity(project, { localAddress: ['http://localhost:3000'] });
    const home = { name: 'Home', address: 'http://localhost:3000/', steps: [] };
    await expect(setScreens(project, [])).rejects.toThrow('"Booking"');
    await expect(setScreens(project, [home])).rejects.toMatchObject({ code: 'damaged' });
    // Reached by another way, it is the same one.
    expect(await setScreens(project, [{ ...home, name: 'Booking' }, home])).toEqual(['booking', 'home']);
  });

  it('ends once the person has signed the new image of each point', async () => {
    const [red, green, suite, commit] = boxes as [BoxTemplate, BoxTemplate, BoxTemplate, BoxTemplate];
    const quality = box('quality', { type: 'review' });
    const project = await planned(each, [
      red,
      green,
      suite,
      quality,
      box('screens', { type: 'screens' }),
      commit,
    ]);
    const place = { batch: batch() };
    const passes = async (id: string) => {
      const { passed, reason } = await prove(project, place, id);
      expect([id, passed, reason]).toEqual([id, true, undefined]);
    };
    await fillIdentity(project, { localAddress: ['http://localhost:3000'] });
    await passes('red');
    await write(project, `src/${batch()}.js`, 'one two three\n');
    await passes('green');
    await passes('suite');
    await setScreens(project, [{ name: 'Booking', address: 'http://localhost:3000/book?day=2', steps: [] }]);
    await startReview(project);
    await endReview(project);
    await passes('quality');
    expect(await prove(project, place, 'screens')).toMatchObject({ passed: false });
    await takeScreens(project, async ({ device }) => ({
      image: Buffer.from(device),
      height: 900,
      blocked: [],
    }));
    // Taken again is not seen again: the person says it.
    expect(await prove(project, place, 'screens')).toMatchObject({ passed: false });
    const look = await lookOf(project, batch());
    if (!('taken' in look)) throw new Error(look.state);
    expect(look.taken.images.map(({ screen, device }) => [screen, device])).toEqual([
      ['booking', 'desktop'],
      ['booking', 'phone'],
    ]);
    await lookAt(project, printOfShots(look.taken.images, look.dropped), []);
    await passes('screens');
    git(project, 'add', '-A');
    git(project, 'commit', '-qm', `fix: ${batch()}`);
    await passes('commit');
    expect(await goOn(project, next)).toMatchObject({ finished: batch() });
  });

  it('leaves nothing behind when it is planned: its record adds it, and its report is in the commit', async () => {
    const project = await planned();
    expect(await amendmentsOf(project)).toEqual([]);
    expect((await readState(project)).batches.at(-1)).toMatchObject({ id: batch(), status: 'in-progress' });
    expect(git(project, 'status', '--porcelain', 'docs/corrections')).toContain('docs/corrections/');
    expect(await text(project, `batches/${batch()}/batch.yaml`)).toContain('id: red');
  });
});

describe('a point that the person takes out of a report', () => {
  const shownOut = async (project: Project) =>
    (await reportsOf(project))[0]?.points.map(({ id, isOut, outAt }) => [id, isOut, outAt !== undefined]);

  it('needs neither a test nor a screen, and stays in the report, that says who took it out and when', async () => {
    const project = await planned({ 'P-1': 'one', 'P-2': 'two' });
    const place = { batch: batch() };
    const before = await readFile(join(project.root, path()), 'utf8');
    expect(await prove(project, place, 'red')).toMatchObject({
      reason: 'points-not-tested',
      points: ['P-3'],
    });
    await takeOut(project, batch(), ['P-3']);
    expect(await prove(project, place, 'red')).toMatchObject({ passed: true });
    expect(await shownOut(project)).toEqual([
      ['P-1', false, false],
      ['P-2', false, false],
      ['P-3', true, true],
    ]);
    // What was asked that day is still there, to the last word.
    const after = await readFile(join(project.root, path()), 'utf8');
    expect(after).toBe(
      `${before}\nTaken out by the person on ${day()}: P-3. No test and no screen is asked for that any more.\n`,
    );
    // The engine wrote it: nobody has to let it go.
    expect((await gateOf(project, place)).strays).toEqual([]);
    expect((await readState(project)).batches.at(-1)).toMatchObject({ id: batch(), status: 'in-progress' });
  });

  it('does not ask for the screen that had this point alone', async () => {
    const project = await developed('base');
    await writeCorrections(
      project,
      [booking, picture('Rooms', 'http://localhost:3000/rooms')],
      [slips, { ...french, picture: 1 }],
    );
    await write(project, change, said({ Adds: `\`${batch()}\`` }));
    for (const one of ['P-1', 'P-2']) await write(project, `tests/acceptance/${batch()}/${one}.js`, one);
    await acceptRecords(project, await marks(project, change));
    await startBatch(project, batch(), boxes);
    await fillIdentity(project, { localAddress: ['http://localhost:3000'] });
    const screens = [{ name: 'Booking', address: 'http://localhost:3000/book', steps: [] }];
    await expect(setScreens(project, screens)).rejects.toThrow('"Rooms"');
    await takeOut(project, batch(), ['P-2']);
    expect(await setScreens(project, screens)).toEqual(['booking']);
  });

  it('lets the stage end once none is left in a report that nobody has planned', async () => {
    const project = await developed('base', 'slots', 'booking', 'notes');
    await writeCorrections(project, [booking], three);
    const place = { stage: 4 };
    expect(await prove(project, place, 'batches')).toMatchObject({ reason: 'batches-left' });
    await takeOut(project, batch(), ['P-1', 'P-2']);
    expect(await prove(project, place, 'batches')).toMatchObject({ reason: 'batches-left' });
    await takeOut(project, batch(), ['P-3']);
    expect(await prove(project, place, 'batches')).toMatchObject({ passed: true });
  });

  it('drops the batch with the last one, whether it is at work or in the range', async () => {
    const project = await planned();
    const state = await readState(project);
    await takeOut(project, batch(), ['P-1', 'P-2', 'P-3']);
    const statuses = async () => (await readState(project)).batches.map(({ status }) => status);
    expect(await statuses()).toEqual([...state.batches.slice(0, -1).map(({ status }) => status), 'dropped']);
    // The next one can start.
    await startBatch(project, 'slots', boxes);

    const other = await developed('base');
    await writeCorrections(other, [booking], [slips]);
    await write(other, change, said({ Adds: `\`${batch()}\`` }));
    await write(other, `tests/acceptance/${batch()}/P-1.js`, 'one');
    await acceptRecords(other, await marks(other, change));
    await runBatches(other, ['slots', batch()], boxes);
    expect((await readState(other)).next).toEqual([batch()]);
    await takeOut(other, batch(), ['P-1']);
    expect((await readState(other)).next).toBeUndefined();
  });

  it('drops a batch by the hand of the person, and nobody asks them who took it out', async () => {
    const project = await planned();
    useKeys(installation());
    onTestFinished(() => useKeys(undefined));
    const answer = async () =>
      answerStrangers(project, { print: (await strangersOf(project))?.print ?? '', isTaken: true });
    await answer();
    expect(await strangersOf(project)).toBeUndefined();
    await takeOut(project, batch(), ['P-1', 'P-2', 'P-3']);
    expect((await readState(project)).batches.at(-1)).toMatchObject({ status: 'dropped' });
    expect(await strangersOf(project)).toBeUndefined();
  });

  it('is told to the agent once, with the others that were taken out before it heard of them', async () => {
    const project = await developed('base');
    await writeCorrections(project, [booking], three);
    await noteTold(project, await untold(project));
    await takeOut(project, batch(), ['P-1']);
    await takeOut(project, batch(), ['P-3']);
    const about = { path: path(), batch: batch() };
    const answers = await untold(project);
    expect(answers).toMatchObject([{ takenOut: { ...about, points: ['P-1', 'P-3'], isNone: false } }]);
    await noteTold(project, answers);
    expect(await untold(project)).toEqual([]);
    await takeOut(project, batch(), ['P-2']);
    expect(await untold(project)).toMatchObject([{ takenOut: { ...about, points: ['P-2'], isNone: true } }]);
  });

  it('is out for good: nobody asks about it, and no answer puts it back', async () => {
    const project = await planned();
    const question = {
      text: 'ADR-0002 says otherwise. Keep it?',
      options: ['Leave it', 'Correct it'],
      recommended: 'Leave it',
      why: 'It was decided',
    };
    const [one, two] = [
      await askAboutPoints(project, batch(), ['P-1'], question, 'Leave it'),
      await askAboutPoints(project, batch(), ['P-1', 'P-2'], question, 'Leave it'),
    ];
    const waiting = async () =>
      (await pendingOf(project)).flatMap((one) => ('question' in one ? [one.id] : []));
    expect(await waiting()).toEqual([one, two]);
    await takeOut(project, batch(), ['P-1']);
    // The other one is about a point that is still there.
    expect(await waiting()).toEqual([two]);
    await rule(project, [{ id: two, answer: 'Correct it' }]);
    expect((await shownOut(project))?.map(([, isOut]) => isOut)).toEqual([true, false, false]);
    await expect(askAboutPoints(project, batch(), ['P-1'], question, 'Leave it')).rejects.toMatchObject({
      code: 'exists',
    });
  });

  it('is one of the report, and of a batch that is not over', async () => {
    const project = await planned();
    const lines = async () => (await text(project, 'person.jsonl').catch(() => '')).length;
    const before = await lines();
    for (const [name, ids, code] of [
      [batch(), ['P-9'], 'unknown'],
      [batch(), ['P-1', 'P-9'], 'unknown'],
      ['corrections-2020-01-01', ['P-1'], 'unknown'],
      [batch(), [], 'changed'],
    ] as const)
      await expect(takeOut(project, name, [...ids])).rejects.toMatchObject({ code });
    const file = join(project.root, '.dummy-proof/state.json');
    const state = await readFile(file, 'utf8');
    await writeFile(file, state.replace('"in-progress"', '"done"'));
    await expect(takeOut(project, batch(), ['P-1'])).rejects.toMatchObject({ code: 'changed' });
    expect(await lines()).toBe(before);
    expect((await shownOut(project))?.map(([, isOut]) => isOut)).toEqual([false, false, false]);
  });

  it('is out by the word of the person only, whatever a file says', async () => {
    const project = await planned();
    for (const file of [path(), '.dummy-proof/person.jsonl'])
      expect(await refusalToWrite(project, file)).toBeDefined();
    const report = await readFile(join(project.root, path()), 'utf8');
    await writeFile(join(project.root, path()), `${report}\nTaken out by the person on ${day()}: P-1.\n`);
    expect((await shownOut(project))?.map(([, isOut]) => isOut)).toEqual([false, false, false]);
    expect(await untold(project)).toMatchObject([{ corrections: { points: 3 } }, { change: {} }]);
  });

  it('is said in the language of the documents', async () => {
    const project = await developed('base');
    await fillIdentity(project, { documentsLanguage: 'fr' });
    await writeCorrections(project, [booking], [slips]);
    await takeOut(project, batch(), ['P-1']);
    const said = await readFile(join(project.root, path()), 'utf8');
    expect(said).toContain(`Retiré par la personne le ${day()} : P-1.`);
  });
});

describe('the point that a test names', () => {
  it('is said by its name or by its file, and P-1 is not in P-12', () => {
    const test = (name: string, ...labels: string[]) => ({ name, labels, outcome: 'red' as const });
    for (const one of [
      test('P-1: the button'),
      test('p1 shows it'),
      test('works', 'a/P-1.js'),
      test('x P_1'),
    ])
      expect(isOfPoint(one, 'P-1'), JSON.stringify(one)).toBe(true);
    for (const one of [test('P-12'), test('works'), test('MAP-1'), test('P-2', 'a/P-3.js')])
      expect(isOfPoint(one, 'P-1'), JSON.stringify(one)).toBe(false);
  });

  it('is one, for each point: a test that names several of them is the one of none', () => {
    const test = (name: string, ...labels: string[]) => ({ name, labels, outcome: 'red' as const });
    const ids = ['P-1', 'P-2', 'P-3'];
    expect(untested(ids, [test('P-1, P-2 and P-3 at once')])).toEqual(ids);
    expect(untested(ids, [test('P-1'), test('P-2 and P-3'), test('P-3')])).toEqual(['P-2']);
    // What it is in can name them all, or the only one.
    const all = 'Corrections P-1, P-2, P-3';
    expect(untested(ids, [test('P-1', all), test('slips', all, 'a/P-2.js'), test('works', all)])).toEqual([
      'P-3',
    ]);
  });
});
