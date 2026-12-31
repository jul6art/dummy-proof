import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  advance,
  ask,
  type BoxTemplate,
  confirmFinding,
  endReview,
  gateOf,
  isSignedBy,
  lookOf,
  mockupsOf,
  noteModel,
  noteStrays,
  noteTold,
  openFinding,
  type Project,
  pendingOf,
  proposeMockup,
  prove,
  recordsOf,
  refusalToStop,
  resolveFinding,
  setBreakdown,
  setScreens,
  setWorkarounds,
  startBatch,
  startReview,
  strangersOf,
  toSign,
  untold,
  useKeys,
  workaroundsOf,
} from '@dummy-proof/engine';
import {
  acceptRecords,
  answerStrangers,
  chooseMockups,
  type Delivery,
  deliveryOf,
  fillIdentity,
  goOn,
  keepImages,
  lookAt,
  makeDelivery,
  printOfShots,
  rule,
  secretIn,
  signBox,
  sign as signStage,
  takeScreens,
  waive,
} from '@dummy-proof/engine/person';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { installation } from './helpers/keys.ts';
import { box, folder as emptyFolder, forAll, put, text } from './helpers/project.ts';
import { agreeTo, git, node, repository, tests } from './helpers/repository.ts';

const folder = '.dummy-proof/delivery';
const place = { stage: 5 };
const base = 'docs/adr/0001-base.md';
const made = { product: '1.2.3', packs: [{ name: 'core', version: '1.0.0' }], brief: false };
const image = Buffer.from('an image');

const batch: BoxTemplate[] = [
  box('green', { type: 'acceptance', holds: 'green' }),
  box('suite', tests([12, 0, 0, 2])),
  box('quality', { type: 'review' }),
  box('screens', { type: 'screens' }),
  box('commit', { type: 'commit' }),
  box('license', { type: 'file', path: 'LICENSE' }),
];
/** Three tests of the batch, that name their file. */
const runner = `
import { writeFileSync } from 'node:fs';
const one = '<testcase name="works" classname="tests/acceptance/base/works.js"/>';
writeFileSync('report.xml', '<testsuite name="all">' + one.repeat(3) + '</testsuite>');
`;
const stages: Record<number, BoxTemplate[]> = {
  1: [box('specs-signed', { type: 'signature', of: ['docs/specs.md'] })],
  4: [box('batches', { type: 'breakdown', holds: 'done' })],
  5: [box('made', { type: 'delivery' }), box('read', { type: 'signature', of: [folder] })],
};
const specs = `# Clinic

## Booking

One person, one slot. <script>alert(1)</script>

| Day | Hours |
|---|---|
| Monday | 8 to 18 |

See [the rules](https://example.org/rules).
`;

async function write(project: Project, path: string, words: string): Promise<void> {
  await mkdir(dirname(join(project.root, path)), { recursive: true });
  await writeFile(join(project.root, path), words);
}
const commit = (project: Project, words: string) => {
  git(project, 'add', '-A');
  git(project, 'commit', '-qm', words);
};
const listed = ({ id, label, expects }: BoxTemplate) =>
  `  - id: ${id}\n    label: ${JSON.stringify(label)}\n    expects: ${JSON.stringify(expects)}\n    status: empty\n`;

/** Goes to a stage, with its boxes. The gates before it have their own tests. */
async function at(project: Project, stage: number): Promise<void> {
  const [head = ''] = (await text(project, 'stages/0.yaml'))
    .replace('stage: 0', `stage: ${stage}`)
    .split('boxes:');
  const boxes = stages[stage] ?? [box('ready')];
  await put(project, `stages/${stage}.yaml`, `${head}boxes:\n${boxes.map(listed).join('')}`);
  const state = await text(project, 'state.json');
  await put(project, 'state.json', state.replace(/"stage": \d/, `"stage": ${stage}`));
}

const sign = async (project: Project, where: { stage: number }, id: string) =>
  signBox(project, where, id, (await toSign(project, where, id)) ?? '');

/** A project whose only batch is done, with one of each thing that its record tells. */
async function madeAt(more: object = {}, documents: Project['documents'] = 'repository'): Promise<Project> {
  const project = await repository({ ready: { type: 'file', path: 'ready.md' } }, documents);
  await write(project, 'docs/history.md', '# The brief\n\nAn agenda for my clinic, said in private.\n');
  await write(project, 'docs/specs.md', specs);
  const acceptance = [node, 'accept.mjs'];
  await write(project, 'accept.mjs', runner);
  await fillIdentity(project, {
    name: 'Clinic <b>',
    themes: ['light'],
    acceptance: 'tests/acceptance/{batch}/',
    localAddress: ['http://localhost:3000'],
    testCommand: acceptance,
    testReport: 'report.xml',
    ...more,
  });
  const [suite] = batch.flatMap(({ expects }) =>
    expects.type === 'tests' && expects.command ? [expects.command] : [],
  );
  const agreed = await agreeTo(project, acceptance, suite ?? []);
  await at(agreed, 1);
  await sign(agreed, { stage: 1 }, 'specs-signed');

  await at(agreed, 2);
  const about = {
    text: 'What is drawn?',
    options: ['home page', 'logo'],
    recommended: 'home page',
    why: 'It is first',
  };
  const [id = ''] = await ask(agreed, [{ ...about, about: 'mockups' }]);
  await rule(agreed, [{ id, answer: 'home page' }]);
  const drawing = { element: 'home-page', width: 390, height: 844 };
  for (const title of ['Two columns', 'The calendar first', 'One long list'])
    await proposeMockup(agreed, {
      ...drawing,
      title,
      drawings: [{ theme: 'light', text: `<!doctype html><title>${title}</title><p>${title}</p>` }],
    });
  const kept = (await mockupsOf(agreed)).elements[0]?.proposals.slice(1, 2) ?? [];
  await chooseMockups(agreed, [{ element: 'home-page', kept: kept.map(({ id, print }) => ({ id, print })) }]);
  await keepImages(agreed, async () => image);

  await at(agreed, 3);
  await write(
    agreed,
    base,
    '# The slots & the days\n\n- **Status**: Proposed\n\n## Decision\n\nA slot is an hour.\n',
  );
  await write(agreed, 'tests/acceptance/base/works.js', '//\n');
  await setBreakdown(agreed, [{ id: 'base', record: base, needs: [], isFoundation: true }]);
  await acceptRecords(
    agreed,
    Object.fromEntries((await recordsOf(agreed)).map(({ path, print }) => [path, print])),
  );

  await at(agreed, 4);
  commit(agreed, 'The breakdown');
  await noteStrays(agreed);
  await startBatch(agreed, 'base', batch);
  await noteModel(agreed, 'session', { model: 'claude-opus-5-6', effort: 'medium' });
  await noteModel(agreed, 'quality', { model: 'claude-haiku-5-5' });
  await write(agreed, 'src/base.js', 'export const slot = 1;\n');
  const its = { batch: 'base' };
  for (const one of ['green', 'suite']) expect((await prove(agreed, its, one)).reason).toBeUndefined();
  await setScreens(agreed, [{ name: 'Home page', address: 'http://localhost:3000/', steps: [] }]);
  await setWorkarounds(agreed, []);
  await reviewed(agreed);
  let count = 0;
  await takeScreens(agreed, async () => ({
    image: Buffer.from(`screen ${++count}`),
    height: 900,
    blocked: [],
  }));
  const look = await lookOf(agreed, 'base');
  if (!('taken' in look)) throw new Error('No screen was taken');
  await lookAt(agreed, printOfShots(look.taken.images, look.dropped), []);
  await waive(agreed, its, 'license', 'It is for one client, who has their own');
  commit(agreed, 'feat: the batch base');
  expect((await prove(agreed, its, 'commit')).reason).toBeUndefined();
  expect(await goOn(agreed, async () => batch)).toMatchObject({ finished: 'base' });
  expect(await prove(agreed, { stage: 4 }, 'batches')).toMatchObject({ passed: true });
  await signStage(agreed, (await gateOf(agreed, { stage: 4 })).print);
  await advance(agreed, stages[5] ?? []);
  return agreed;
}

/** The same one for each test, and a copy of it is theirs. */
const first = forAll(madeAt);
async function delivered(): Promise<Project> {
  const { root: model, documents } = first();
  const root = await emptyFolder();
  await cp(model, root, { recursive: true });
  return { root, documents };
}

/** A review that found something, that was corrected. */
async function reviewed(project: Project): Promise<void> {
  await startReview(project);
  await openFinding(project, {
    rule: { from: base, words: 'A slot is an hour.' },
    proof: { file: 'src/base.js', line: 1 },
    expected: 'A slot lasts an hour.',
  });
  await endReview(project);
  await write(project, 'src/base.js', 'export const slot = 60;\n');
  await resolveFinding(project, {
    finding: 'F-1',
    change: 'A slot counts its minutes',
    proof: 'src/base.js:1',
  });
  expect(await prove(project, { batch: 'base' }, 'green')).toMatchObject({ passed: true });
  await startReview(project);
  await confirmFinding(project, { finding: 'F-1', isFixed: true, why: 'It counts sixty minutes' });
  await endReview(project);
  expect(await prove(project, { batch: 'base' }, 'suite')).toMatchObject({ passed: true });
  expect(await prove(project, { batch: 'base' }, 'quality')).toMatchObject({ passed: true });
}

const print = vi.fn(async (page: string) => Buffer.from(`%PDF of ${(await readFile(page)).length}`));
const make = (project: Project, more: object = {}) => makeDelivery(project, { ...made, ...more }, print);
const page = (project: Project) => readFile(join(project.root, folder, 'index.html'), 'utf8');
const boxAt = async (project: Project, id = 'made') =>
  (await gateOf(project, place)).boxes.find((one) => one.id === id);
const at0 = { ...made, at: '2026-12-27T01:02:03.000Z' };

describe('the record that is signed', () => {
  const ours = installation();
  afterEach(() => useKeys(undefined));
  /** Begun before the app signed anything: the person takes on what was there, then goes on. */
  async function begun(): Promise<Project> {
    const project = await delivered();
    useKeys(ours);
    const found = await strangersOf(project);
    await answerStrangers(project, { print: found?.print ?? '', isTaken: true });
    return project;
  }
  const verifier = fileURLToPath(new URL('../../../tools/verify.ts', import.meta.url));
  /** What somebody has who got the folder, with nothing else than Node. */
  const verify = (at: string, ...key: string[]) => {
    const { status, stdout } = spawnSync(process.execPath, [verifier, at, ...key], { encoding: 'utf8' });
    return { status, said: stdout.trim() };
  };

  it('is looked at by anybody, without the project, and says when one letter has changed', async () => {
    const project = await begun();
    expect(await make(project)).toBeUndefined();
    expect(await page(project)).toContain(`with the key ${ours.key}`);
    expect(await prove(project, place, 'made')).toMatchObject({ passed: true });
    const given = join(await emptyFolder(), 'given');
    await cp(join(project.root, folder), given, { recursive: true });

    const good = verify(given, ours.key);
    expect(good.said).toContain('The record is as the person signed it.');
    expect(good.said).toMatch(
      /What the person did: 0 signed at the time, \d+ from elsewhere, that they took on/,
    );
    expect(good.said).toContain('The key is the one you gave.');
    expect(good.status).toBe(0);
    // Whole, and nothing says whose it is.
    expect(verify(given)).toMatchObject({
      status: 3,
      said: expect.stringContaining(`The key is ${ours.key}. Ask the person for theirs`),
    });
    expect(verify(given, installation().key)).toMatchObject({
      status: 1,
      said: expect.stringContaining('another key'),
    });

    const names = ['index.html', 'record.yaml', 'signatures.json', 'delivery-record.pdf'];
    for (const name of names) {
      const before = await readFile(join(given, name));
      const after = Buffer.from(before);
      after[after.length - 5] = (after[after.length - 5] ?? 0) ^ 1;
      await writeFile(join(given, name), after);
      expect(verify(given, ours.key), name).toMatchObject({ status: 1 });
      await writeFile(join(project.root, folder, name), after);
      expect(await prove(project, place, 'made'), name).toMatchObject({ reason: 'delivery-changed' });
      for (const at of [given, join(project.root, folder)]) await writeFile(join(at, name), before);
    }
    expect(verify(given, ours.key).status).toBe(0);
    await writeFile(join(given, 'more.html'), 'More');
    expect(verify(given, ours.key)).toEqual({ status: 1, said: 'Not in the record: "more.html"' });
    await rm(join(given, 'more.html'));
    await rm(join(given, 'index.html'));
    expect(verify(given, ours.key)).toEqual({ status: 1, said: 'Missing: "index.html"' });
    expect(verify(await emptyFolder())).toMatchObject({
      status: 1,
      said: expect.stringContaining('not signed'),
    });
  });

  it('is not another one, whole and without a key, or signed with a key of somebody else', async () => {
    const project = await begun();
    await make(project);
    expect(await prove(project, place, 'made')).toMatchObject({ passed: true });
    const at = join(project.root, folder);
    const names = ['record.yaml', 'index.html', 'signatures.json', 'delivery-record.pdf'];
    const [record = '', html = '', signatures = '', pdf = ''] = await Promise.all(
      names.map((name) =>
        readFile(join(at, name), 'latin1').then((text) => Buffer.from(text, 'latin1').toString()),
      ),
    );
    const sha = (text: string) => createHash('sha256').update(text).digest('hex');
    const other = '%PDF another record';
    const theirs = installation();
    const why = async () => (await prove(project, place, 'made')).reason;
    const put = (name: string, text: string) => writeFile(join(at, name), text);

    await put('delivery-record.pdf', other);
    const bare = html.replace(/<p class="quiet">[^<]*with the key[^<]*<\/p>\n/, '');
    expect(bare).not.toBe(html);
    await put('index.html', bare);
    const without = record
      .replace(sha(pdf), sha(other))
      .replace(/^key: .*\n/m, '')
      .replace(sha(html), sha(bare));
    await put('record.yaml', without);
    await rm(join(at, 'signatures.json'));
    expect(await why()).toBe('delivery-changed');

    const page = html.replaceAll(ours.key, theirs.key);
    const again = record
      .replace(sha(pdf), sha(other))
      .replaceAll(ours.key, theirs.key)
      .replace(sha(html), sha(page));
    await put('index.html', page);
    await put('record.yaml', again);
    const { signature: _, ...said } = JSON.parse(signatures);
    const files = {
      ...said.files,
      'index.html': sha(page),
      'delivery-record.pdf': sha(other),
      'record.yaml': sha(again),
    };
    const mine = { ...said, key: theirs.key, files };
    await put('signatures.json', JSON.stringify({ ...mine, signature: theirs.sign(JSON.stringify(mine)) }));
    expect(verify(at).status).toBe(3);
    expect(verify(at, ours.key).status).toBe(1);
    expect(await why()).toBe('delivery-changed');
    // As it was made, it is theirs.
    await put('index.html', html);
    await put('record.yaml', record);
    await put('signatures.json', signatures);
    await put('delivery-record.pdf', pdf);
    expect(await prove(project, place, 'made')).toMatchObject({ passed: true });
  });

  it('says how many of the acts were signed at the time, and counts the others apart', async () => {
    const at = await emptyFolder();
    const signed = (line: object, { key, sign } = ours) => {
      const said = { ...line, project: 'p', key };
      return { ...said, signature: sign(JSON.stringify(said)) };
    };
    const act = { act: 'sign', place: { stage: 1 } };
    const elsewhere = { ...act, project: 'q', key: ours.key };
    const acts = [
      signed(act),
      { ...signed(act), place: { stage: 2 } },
      signed(act, installation()),
      act,
      // Theirs, and for another project.
      { ...elsewhere, signature: ours.sign(JSON.stringify(elsewhere)) },
    ];
    const keep = (one: object) => writeFile(join(at, 'signatures.json'), JSON.stringify(one));
    await keep(signed({ files: {}, acts }));
    expect(verify(at, ours.key).said).toContain('1 signed at the time, 4 from elsewhere');
    await keep(signed({ files: {}, acts: [signed(act)] }));
    expect(verify(at, ours.key).said).toContain('What the person did: 1 signed at the time.');
    await keep({ ...signed({ files: {}, acts }), acts: [] });
    expect(verify(at, ours.key)).toMatchObject({ status: 1, said: expect.stringContaining('was changed') });
    await keep([]);
    expect(verify(at, ours.key).status).toBe(1);
  });

  it('shows what they signed, and nothing else of what they said', async () => {
    const project = await begun();
    await waive(project, place, 'made', 'For another day');
    await make(project);
    const said = JSON.parse(await readFile(join(project.root, folder, 'signatures.json'), 'utf8'));
    expect(isSignedBy(said, ours.key)).toBe(true);
    const acts = (said.acts as { act: string }[]).map(({ act }) => act);
    expect(new Set(acts)).toEqual(new Set(['sign', 'accept', 'waive']));
    const text = JSON.stringify(said);
    expect(text).toContain('It is for one client, who has their own');
    expect(text).not.toContain('For another day');
    expect(text).not.toContain('What is drawn?');
  });
});

describe('the delivery record', () => {
  it('lists what still stands for something else to follow, with its check, and not what was removed', async () => {
    const project = await delivered();
    const register = 'docs/workarounds.md';
    const one = (id: number, what: string) =>
      [
        `## W-${id} — ${what}\n`,
        '- **Where**: `src/base.js`',
        '- **Why**: The <b>next</b> version is not out',
        '- **How to remove it**: Take the version that has it',
        '- **Its check**: Version 2 is published',
        '- **Since**: 2026-12-27, batch `base`',
        '- **State**: in place',
      ].join('\n');
    const about = 'What stands until something else follows. The tools of the project write this file.';
    const says = (...all: string[]) =>
      write(project, register, `${['# Workarounds', about, ...all].join('\n\n')}\n`);
    const lookedUp = one(1, 'The version is pinned').replace(
      '- **Since**',
      '- **Looked up by**: `version`, `https://example.org/a`, `2.0`\n- **Since**',
    );
    await says(lookedUp, one(2, 'A rule is off'));
    const lookup = (await workaroundsOf(project))[0]?.lookup;
    const look = { at: at0.at, lookup, state: 'ready', command: ['a'], said: '<b>2.1</b>' };
    await write(project, '.dummy-proof/lookups.yaml', JSON.stringify({ 'W-1': look }));
    const check = 'Version 2 is published';
    expect((await deliveryOf(project, at0)).workarounds).toMatchObject([
      { id: 'W-1', what: 'The version is pinned', check, batch: 'base' },
      { id: 'W-2', what: 'A rule is off', check },
    ]);
    commit(project, 'docs: the register');
    await make(project);
    const words = await page(project);
    for (const said of [
      'W-1 · The version is pinned',
      'W-2 · A rule is off',
      check,
      'The &lt;b&gt;next&lt;/b&gt; version',
      'ready to remove (&lt;b&gt;2.1&lt;/b&gt;)',
    ])
      expect(words).toContain(said);
    await says(one(2, 'A rule is off'));
    commit(project, 'fix: the version is not pinned any more');
    await make(project);
    expect(await page(project)).not.toContain('The version is pinned');
  });

  it('says nothing of its own gate: what the person signs there is the record itself', async () => {
    const project = await delivered();
    const before = await deliveryOf(project, at0);
    const again = box('again', { type: 'signature', of: ['docs/specs.md'] });
    await put(project, 'stages/5.yaml', `${await text(project, 'stages/5.yaml')}${listed(again)}`);
    await sign(project, place, 'again');
    expect((await boxAt(project, 'again'))?.status).toBe('ticked');
    // Made again later, it is still the same one.
    await at(project, 6);
    expect(await deliveryOf(project, at0)).toEqual(before);
  });

  it('holds what the project kept, each thing with its proof', async () => {
    const project = await delivered();
    const found = await deliveryOf(project, at0);
    const id = git(project, 'log', '-1', '--format=%H').trim();
    const day = expect.stringMatching(/^\d{4}-\d\d-\d\dT/);
    expect(found).toMatchObject({
      name: 'Clinic <b>',
      language: 'en',
      commit: { id, subject: 'feat: the batch base', at: day },
      specs: { text: specs, signed: [{ at: day, label: { en: 'The box specs-signed' } }] },
      records: [
        {
          number: '0001',
          title: 'The slots & the days',
          status: 'done',
          acceptedAt: day,
          batch: 1,
          replacedBy: [],
        },
      ],
      changes: [],
      batches: [
        {
          id: 'base',
          title: 'The slots & the days',
          status: 'done',
          finishedAt: day,
          commit: id,
          work: 'sub-agents',
          models: {
            session: [{ model: 'claude-opus-5-6', effort: 'medium' }],
            quality: [{ model: 'claude-haiku-5-5' }],
          },
          acceptance: { tests: 3, failures: 0 },
          suite: { tests: 12, skipped: 2 },
          findings: [
            {
              rule: { from: base, words: 'A slot is an hour.' },
              seen: 'src/base.js:1',
              expected: 'A slot lasts an hour.',
              corrected: expect.stringContaining('A slot counts its minutes'),
            },
          ],
        },
      ],
      visuals: [{ element: 'home page', title: 'The calendar first', theme: 'light' }],
      waivers: [
        {
          at: day,
          place: { batch: 'base' },
          what: 'license',
          reason: 'It is for one client, who has their own',
        },
      ],
      workarounds: [],
    });
    expect(found.batches[0]?.screens.map(({ name, device }) => [name, device])).toEqual([
      ['Home page', 'desktop'],
      ['Home page', 'phone'],
    ]);
    expect(found.history).toBeUndefined();
    expect((await deliveryOf(project, { ...at0, brief: true })).history).toContain('said in private');
  });

  it('is a page without a script that asks nothing of the network, where every word is a text', async () => {
    const project = await delivered();
    await make(project);
    const words = await page(project);
    expect(words).not.toMatch(/<script|<iframe|<link|<form|<object|javascript:|\son\w+=/i);
    // The addresses are written, and nothing leads to them nor comes from them.
    expect(words).not.toMatch(/(?:src|href|url|@import)\s*[=(]?\s*["']?(?:https?:)?\/\//i);
    expect(words).toContain(
      "content=\"default-src 'none'; img-src 'self' file:; style-src 'unsafe-inline'\"",
    );
    expect(words).toContain('<h1>Clinic &lt;b&gt;</h1>');
    expect(words).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(words).toContain('the rules <span class="quiet">(https://example.org/rules)</span>');
    expect(words).toContain('<td>Monday</td><td>8 to 18</td>');
    expect(words).toContain('<strong>1 / 1</strong> The batches');
    expect(words).toContain('<strong>10</strong> tests in the last suite');
    expect(words).toContain('10 green, 2 skipped');
    expect(words).toContain('<dt>Written with</dt><dd><code>claude-opus-5-6</code> (effort medium)</dd>');
    expect(words).toContain('<dt>Reviewed with</dt><dd><code>claude-haiku-5-5</code></dd>');
    expect(words).toContain('It is for one client, who has their own');
    expect(words).toContain('No workaround is in place.');
    expect(words).not.toContain('said in private');
    const images = [...words.matchAll(/<img src="([^"]+)"/g)].map(([, src]) => src ?? '');
    expect(images).toEqual([
      'images/screens/base/home-page-desktop-light.png',
      'images/screens/base/home-page-phone-light.png',
      'images/visuals/home-page-2-light.png',
    ]);
    for (const one of images)
      expect((await readFile(join(project.root, folder, one))).length).toBeGreaterThan(0);
    expect(await text(project, 'delivery/delivery-record.pdf')).toBe(`%PDF of ${Buffer.byteLength(words)}`);
  });

  it('names the tests that went away in a batch, each with its reason', async () => {
    const project = await delivered();
    await make(project);
    expect(await page(project)).not.toContain('Tests that no longer run');
    const [, proof] = /proof: (suite-\S+)/.exec(await text(project, 'batches/base/batch.yaml')) ?? [];
    const tests = [
      { name: 'tests/old.js > keeps <b>' },
      { name: 'tests/old.js > opens', why: 'Its screen & it' },
    ];
    await put(
      project,
      `proofs/${proof}.yaml`,
      `${await text(project, `proofs/${proof}.yaml`)}gone: ${JSON.stringify({ count: 5, tests })}\n`,
    );
    await make(project);
    const words = await page(project);
    expect(words).toContain('<h4>Tests that no longer run (5)</h4>');
    expect(words).toContain(
      '<li><code>tests/old.js &gt; keeps &lt;b&gt;</code><br><span class="quiet">No reason was given</span></li>',
    );
    expect(words).toContain('<li><code>tests/old.js &gt; opens</code><br>Its screen &amp; it</li>');
    expect(words).toContain('<li class="quiet">3 more</li>');
  });

  it('says which agent made a batch when it is not the usual one, and what was only asked of it', async () => {
    const project = await delivered();
    await make(project);
    for (const words of ['Codex', 'asked of it and not held'])
      expect(await page(project)).not.toContain(words);
    await write(
      project,
      '.dummy-proof/batches/base/batch.yaml',
      `${await text(project, 'batches/base/batch.yaml')}agent: codex\n`,
    );
    await make(project);
    const words = await page(project);
    expect(words).toContain('<dt>The agent</dt><dd>Codex</dd>');
    expect(words).toContain('Batches made with Codex: 1. One rule was asked of it and not held');
  });

  it('says what the person decided of the frank look, and nothing of it when there was none', async () => {
    const project = await delivered();
    expect(await deliveryOf(project, at0)).not.toHaveProperty('look');
    const what = {
      text: 'What comes of it?',
      options: ['go on', 'stop'],
      recommended: 'go on',
      why: 'It is wanted',
    };
    // It was asked at the planning, whose gate waited for it.
    await expect(ask(project, [{ ...what, about: 'market' }])).rejects.toMatchObject({ code: 'not-at-work' });
    const state = await text(project, 'state.json');
    const market = {
      ...box('market-ruling'),
      expects: { type: 'rulings', about: 'market' },
      status: 'empty',
    };
    await put(project, 'stages/1.yaml', JSON.stringify({ since: at0.at, boxes: [market] }));
    await put(project, 'state.json', JSON.stringify({ ...JSON.parse(state), stage: 1 }));
    for (const answer of ['stop', 'another <angle>']) {
      const [id = ''] = await ask(project, [{ ...what, about: 'market' }]);
      await rule(project, [{ id, answer }]);
    }
    await put(project, 'state.json', state);
    expect((await deliveryOf(project, at0)).look).toMatchObject({ answer: 'another <angle>' });
    await make(project);
    expect(await page(project)).toContain('The person answered: another &lt;angle&gt; (');
  });

  it('says what went on without the person, and which stages nobody signed', async () => {
    const project = await delivered();
    expect(await deliveryOf(project, at0)).not.toHaveProperty('without');
    const about = {
      text: 'How long is a <b>slot</b>?',
      options: ['An hour', 'A day'],
      recommended: 'An hour',
      why: 'No',
    };
    const add = async (name: string, line: object) =>
      put(project, name, `${await text(project, name)}${JSON.stringify(line)}\n`);
    const at = at0.at;
    const by = 'the app';
    await add('questions.jsonl', { id: 'q-9', at, stage: 1, question: about });
    await add('rulings.jsonl', { id: 'R-9', at, by, question: 'q-9', text: 'How long?', answer: 'An hour' });
    await add('person.jsonl', { at, by, act: 'look', place: { batch: 'base' }, print: 'a' });
    await add('person.jsonl', { at, by, act: 'accept', records: { [base]: 'a' } });
    await add('person.jsonl', { at, by, act: 'close', place: { stage: 2 }, gate: 'a' });
    const { without = [] } = await deliveryOf(project, at0);
    const kept = (name: string) => without.filter(({ what }) => what === name);
    expect(kept('answer')).toMatchObject([{ name: 'How long is a <b>slot</b>?', kept: 'An hour' }]);
    expect(kept('screens')).toMatchObject([{ name: 'base' }]);
    expect(kept('record')).toMatchObject([{ name: 'ADR 0001', kept: 'The slots & the days' }]);
    // Its own stage is signed with it.
    expect(kept('stage').map(({ stage }) => stage)).toEqual([2]);
    await make(project);
    const said = await page(project);
    expect(said).toContain('<h3>Decided without the person</h3>');
    expect(said).toContain('How long is a &lt;b&gt;slot&lt;/b&gt;?');
    expect(said).toContain('The stage is over, and nobody signed it');
    expect(said).toContain(
      'The screens of the batch 1 · The slots &amp; the days, that the agent looked at alone',
    );

    await add('rulings.jsonl', {
      id: 'R-10',
      at,
      by,
      question: 'q-9',
      text: 'How long?',
      answer: `sk-proj-${'aB3dE5fG7hJ9'.repeat(4)}`,
    });
    expect(secretIn(await deliveryOf(project, at0))).toEqual({
      part: 'open',
      about: 'How long is a <b>slot</b>?',
    });
  });

  it('says whether something looked for keys, and what was let go', async () => {
    const project = await madeAt();
    await make(project);
    expect(await page(project)).toContain('The gate of the secrets was active');
    const line = { at: at0.at, by: 'the person', act: 'waive', place: { batch: 'base' }, secret: true };
    const about = { file: 'src/base.js', print: 'a', reason: 'It is a sample' };
    await put(
      project,
      'person.jsonl',
      `${await text(project, 'person.jsonl')}${JSON.stringify({ ...line, ...about })}\n`,
    );
    await put(project, 'project.yaml', `${await text(project, 'project.yaml')}gates: none\n`);
    expect((await deliveryOf(project, at0)).waivers.at(-1)).toMatchObject({
      what: 'src/base.js',
      secret: true,
    });
    await make(project);
    const words = await page(project);
    expect(words).toContain('The gate of the secrets was not active');
    expect(words).toContain('It is a sample');
    expect(words).toContain('Something in it looks like a key, and is none');
  });

  it('lists what is let go now, each thing once, for the last reason that the person gave', async () => {
    const project = await delivered();
    const all = await text(project, 'person.jsonl');
    const before = all.split('\n').find((one) => one.includes('"act":"waive"')) ?? '';
    const again = JSON.stringify({ ...JSON.parse(before), reason: 'The last words' });
    await put(project, 'person.jsonl', `${all}${again}\n`);
    const reasons = async () => (await deliveryOf(project, at0)).waivers.map(({ reason }) => reason);
    expect(await reasons()).toEqual(['The last words']);
    // Proven since: it was let go one day, and is not any more.
    const gate = await text(project, 'batches/base/batch.yaml');
    expect(gate.match(/status: waived/g)).toHaveLength(1);
    await put(project, 'batches/base/batch.yaml', gate.replace('status: waived', 'status: ticked'));
    expect(await reasons()).toEqual([]);
  });

  it('speaks the language of the documents, and holds the brief once the person wants it', async () => {
    const project = await madeAt({ documentsLanguage: 'fr' });
    await make(project, { brief: true });
    const words = await page(project);
    expect(words).toContain('<html lang="fr">');
    expect(words).toContain('<h2>Ce qui reste ouvert</h2>');
    expect(words).toContain('La case license');
    expect(words).toContain('said in private');
  });

  it('is made again the same as long as nothing moved, and is old once something did', async () => {
    const project = await delivered();
    expect((await boxAt(project))?.status).toBe('empty');
    expect(await prove(project, place, 'made')).toMatchObject({ reason: 'no-delivery' });
    await make(project);
    expect(await boxAt(project)).toMatchObject({
      status: 'ticked',
      last: { commit: git(project, 'log', '-1', '--format=%H').trim() },
    });
    // What the engine writes of its own is not the product: the record stays the one of its commit.
    await sign(project, place, 'read');
    expect(await gateOf(project, place)).toMatchObject({ open: true, strays: [] });
    commit(project, 'chore: the record');
    expect(await boxAt(project)).toMatchObject({ status: 'ticked' });
    expect(await boxAt(project, 'read')).toMatchObject({ status: 'ticked' });
    await write(project, 'src/base.js', 'export const slot = 30;\n');
    expect(await boxAt(project)).toMatchObject({ status: 'empty', stale: true });
    expect(await prove(project, place, 'made')).toMatchObject({
      reason: 'not-committed',
      files: ['src/base.js'],
    });
    commit(project, 'fix: a slot is shorter');
    expect(await prove(project, place, 'made')).toMatchObject({ reason: 'delivery-old' });
    await make(project);
    expect(await boxAt(project)).toMatchObject({ status: 'ticked' });
    // They signed another one.
    expect(await boxAt(project, 'read')).toMatchObject({ status: 'empty', stale: true });
  });

  it.each<[string, string, (at: string) => Promise<void>]>([
    ['a word of its page', 'delivery-changed', (at) => writeFile(join(at, 'index.html'), 'All is well')],
    ['one of its images', 'delivery-changed', (at) => rm(join(at, 'images/visuals/home-page-2-light.png'))],
    ['its file to give', 'delivery-changed', (at) => writeFile(join(at, 'delivery-record.pdf'), '%PDF')],
    ['what says how it was made', 'no-delivery', (at) => writeFile(join(at, 'record.yaml'), 'at: 3\n')],
  ])('is not the one that was made once %s is changed', async (_, reason, change) => {
    const project = await delivered();
    await make(project);
    await change(join(project.root, folder));
    expect((await boxAt(project))?.status).toBe('empty');
    expect(await prove(project, place, 'made')).toMatchObject({ passed: false, reason });
  });

  it('is still the one that was made when git changes the ends of its lines', async () => {
    const project = await delivered();
    await make(project);
    for (const name of await readdir(join(project.root, folder))) {
      const at = join(project.root, folder, name);
      const text = /\.(html|yaml|json)$/.test(name) ? await readFile(at, 'utf8') : '';
      if (text) await writeFile(at, text.replaceAll('\n', '\r\n'));
    }
    git(project, 'config', 'core.autocrlf', 'true');
    expect((await prove(project, place, 'made')).reason).toBeUndefined();
  });

  it('holds the same when the documents are not in the repository', async () => {
    const [project, other] = await Promise.all([madeAt({}, 'local'), delivered()]);
    expect(git(project, 'ls-files')).not.toMatch(/^(docs|\.dummy-proof)\//m);
    await make(project);
    expect((await prove(project, place, 'made')).reason).toBeUndefined();
    // When it was done, and in which commit, is its own.
    const plain = async (one: Project) =>
      JSON.parse(
        JSON.stringify(await deliveryOf(one, { ...at0, brief: true }), (key, value) =>
          /^(at|commit)$|At$/.test(key) ? undefined : value,
        ),
      );
    expect(await plain(project)).toEqual(await plain(other));
    expect((await deliveryOf(project, at0)).commit?.subject).toBe('feat: the batch base');
  });

  it('is not made of what is in no commit, nor before its stage', async () => {
    const project = await delivered();
    await write(project, 'src/more.js', '//\n');
    await expect(make(project)).rejects.toMatchObject({
      code: 'not-committed',
      message: 'Not in any commit: src/more.js',
    });
    await rm(join(project.root, 'src/more.js'));
    await at(project, 4);
    await expect(make(project)).rejects.toMatchObject({ code: 'not-at-work' });
    await expect(readdir(join(project.root, folder))).rejects.toThrow();
  });

  it('is not whole when its file to give could not be made, and nothing of the last one stays', async () => {
    const project = await delivered();
    await make(project);
    await write(project, `${folder}/images/old.png`, 'old');
    print.mockRejectedValueOnce(new Error('No printer'));
    await expect(make(project)).rejects.toThrow('No printer');
    expect((await readdir(join(project.root, folder))).sort()).toEqual(['images', 'index.html']);
    expect((await readdir(join(project.root, folder, 'images'))).sort()).toEqual(['screens', 'visuals']);
    expect(await prove(project, place, 'made')).toMatchObject({ reason: 'no-delivery' });
  });

  it('is made without a repository, and is old once an image it shows is another one', async () => {
    const project = await delivered();
    await rm(join(project.root, '.git'), { recursive: true });
    await make(project);
    expect(await page(project)).toContain('This project has no repository.');
    expect(await prove(project, place, 'made')).toMatchObject({ passed: true });
    // Its page only names it.
    const [{ from = '' } = {}] = (await deliveryOf(project, at0)).visuals;
    await write(project, from, 'another image');
    expect(await prove(project, place, 'made')).toMatchObject({ reason: 'delivery-old' });
  });

  it('says nothing of its own boxes: to let one go does not make it old', async () => {
    const project = await delivered();
    await make(project);
    await waive(project, place, 'read', 'The client reads it with me');
    expect((await deliveryOf(project, at0)).waivers.map(({ what }) => what)).toEqual(['license']);
    expect(await prove(project, place, 'made')).toMatchObject({ passed: true });
  });

  it('holds nothing that it did not make: its folder is the one that leaves this computer', async () => {
    const project = await delivered();
    await make(project);
    await put(project, 'delivery/images/more.html', 'One more');
    expect((await prove(project, place, 'made')).reason).toBe('delivery-changed');
    await make(project);
    expect((await prove(project, place, 'made')).passed).toBe(true);
  });

  it('waits for the person, and sends nothing back to the agent', async () => {
    const project = await delivered();
    await noteTold(project, await untold(project));
    expect(await pendingOf(project)).toEqual([{ delivery: { place, box: 'made', isMade: false } }]);
    expect(await refusalToStop(project)).toBeUndefined();
    await make(project);
    expect(await pendingOf(project)).toEqual([{ delivery: { place, box: 'read', isMade: true } }]);
    expect(await refusalToStop(project)).toBeUndefined();
    // Old, it is to make again before they sign anything.
    await fillIdentity(project, { name: 'The clinic' });
    expect(await pendingOf(project)).toEqual([{ delivery: { place, box: 'made', isMade: false } }]);
    expect(await refusalToStop(project)).toBeUndefined();
  });
});

describe('a key in the delivery record', () => {
  const key = `sk-proj-${'aB3dE5fG7hJ9'.repeat(4)}`;
  const with_ = async (change: (delivery: Delivery) => Partial<Delivery>): Promise<Delivery> => {
    const found = await deliveryOf(await delivered(), { ...at0, brief: true });
    return { ...found, ...change(found) };
  };

  it('stops it before a file is written, and says where it is without showing it', async () => {
    const project = await delivered();
    await make(project);
    const before = await page(project);
    await write(project, 'docs/specs.md', `${specs}\nThe key is ${key}\n`);
    commit(project, 'docs: the key');
    expect(await make(project)).toEqual({ part: 'specs', about: 'docs/specs.md:13' });
    expect(await page(project)).toBe(before);
  });

  it.each<[string, (delivery: Delivery) => Partial<Delivery>, object]>([
    ['the brief', () => ({ history: `One\n${key}` }), { part: 'brief', about: 'docs/history.md:2' }],
    [
      'the title of a record',
      ({ records: [one] }) => ({ records: one ? [{ ...one, title: key }] : [] }),
      { part: 'decisions', about: 'ADR 0001' },
    ],
    [
      'the reason of a waiver',
      ({ waivers: [one] }) => ({ waivers: one ? [{ ...one, reason: `It is ${key}` }] : [] }),
      { part: 'open', about: 'license' },
    ],
    [
      'the name of a box that was let go',
      ({ waivers: [one] }) => ({ waivers: one ? [{ ...one, label: { en: key, fr: 'Un' } }] : [] }),
      { part: 'open', about: 'license' },
    ],
    [
      'the name of a box that was signed',
      ({ specs: its }) => ({ specs: { ...its, signed: [{ at: at0.at, label: { en: 'One', fr: key } }] } }),
      { part: 'specs', about: 'docs/specs.md' },
    ],
    [
      'the answer to the frank look',
      () => ({ look: { at: at0.at, answer: `Go on, with ${key}` } }),
      { part: 'specs', about: 'docs/market.md:1' },
    ],
    [
      'the name of a pack',
      () => ({ packs: [{ name: 'core', version: key }] }),
      { part: 'batches', about: 'core' },
    ],
    [
      'a correction',
      ({ batches: [one] }) => ({
        batches: one
          ? [{ ...one, findings: one.findings.map((found) => ({ ...found, corrected: key })) }]
          : [],
      }),
      { part: 'batches', about: 'base, 1' },
    ],
    [
      'the words of the commit',
      () => ({ commit: { id: '1234567890', at: at0.at, subject: key } }),
      { part: 'batches', about: '1234567' },
    ],
    [
      'a workaround',
      () => ({
        workarounds: [
          {
            id: 'W-1',
            what: 'One',
            files: [],
            why: key,
            remove: 'It',
            check: 'It',
            at: '2026-12-27',
            status: 'in-place',
          },
        ],
      }),
      { part: 'open', about: 'W-1' },
    ],
  ])('is seen in %s', async (_, change, where) => {
    expect(secretIn(await with_(change))).toEqual(where);
  });

  it('is nowhere in a record that is well', async () => {
    expect(secretIn(await with_(() => ({})))).toBeUndefined();
  });
});
