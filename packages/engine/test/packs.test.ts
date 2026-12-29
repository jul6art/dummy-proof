import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  checkTaken,
  commandsOf,
  compose,
  createProject,
  fill,
  gateOf,
  identityOf,
  offeredOf,
  packsOf,
  packsToTake,
  readPack,
  waitingIn,
} from '@dummy-proof/engine';
import { agree, fillIdentity, keepUsual } from '@dummy-proof/engine/person';
import { describe, expect, it } from 'vitest';
import { stringify } from 'yaml';
import { folder, put, start } from './helpers/project.ts';

const core = fileURLToPath(new URL('../../pack-core', import.meta.url));
const label = { en: 'The audit', fr: 'L’audit' };
const audit = {
  id: 'audit',
  label,
  expects: { type: 'command', command: ['node', 'audit.mjs'], prints: 'ok' },
};
const about = { format: 1, name: 'trial', version: '1.0', languages: ['en'], description: { en: 'A trial' } };

async function pack(files: Record<string, unknown>, at?: string): Promise<string> {
  const where = at ?? (await folder());
  for (const [path, data] of Object.entries({ 'pack.yaml': about, ...files })) {
    await mkdir(dirname(join(where, path)), { recursive: true });
    await writeFile(join(where, path), typeof data === 'string' ? data : stringify(data));
  }
  return where;
}

describe('a pack', () => {
  it('adds its boxes to the checklist of a project', async () => {
    const trial = await pack({ 'stages/0.yaml': { boxes: [audit] }, 'batch.yaml': { boxes: [audit] } });
    const packs = await Promise.all([core, trial].map(readPack));
    const { stages, batch } = compose(packs);
    const project = await createProject(await folder(), {
      documents: 'repository',
      checklist: stages[0] ?? [],
    });
    const { boxes } = await gateOf(project, { stage: 0 });
    expect(boxes.map(({ id }) => id)).toEqual([...(packs[0]?.stages[0] ?? []).map(({ id }) => id), 'audit']);
    expect(boxes.at(-1)).toMatchObject({ ...audit, status: 'empty' });
    // The commit holds what the others have proven: it stays the last one.
    expect(batch.at(-2)).toEqual(audit);
    expect(batch.at(-1)?.expects).toEqual({ type: 'commit' });
    expect(commandsOf(await readPack(trial))).toEqual([
      { box: 'audit', command: ['node', 'audit.mjs'] },
      { box: 'audit', command: ['node', 'audit.mjs'] },
    ]);
  });

  it('says every program that it runs, the ones for a project that had code included', async () => {
    const adopted = { label, expects: { type: 'command', command: ['node', 'there.mjs'], prints: 'ok' } };
    const quiet = { id: 'said', label, expects: { type: 'signature' }, adopted };
    const trial = await readPack(await pack({ 'batch.yaml': { boxes: [quiet, { ...audit, adopted }] } }));
    expect(commandsOf(trial)).toEqual([
      { box: 'said', command: ['node', 'there.mjs'] },
      { box: 'audit', command: ['node', 'audit.mjs'] },
      { box: 'audit', command: ['node', 'there.mjs'] },
    ]);
  });

  it.each([
    ['format 2', { 'pack.yaml': { ...about, format: 2 } }, 'newer', 'format 2'],
    ['no format', { 'pack.yaml': { name: 'trial' } }, 'damaged', 'its format'],
    ['a name that is a path', { 'pack.yaml': { ...about, name: '../a' } }, 'outside', '../a'],
    [
      'a box without a proof',
      { 'stages/1.yaml': { boxes: [{ id: 'a', label }] } },
      'damaged',
      'box a expects no proof',
    ],
    ['an empty checklist', { 'batch.yaml': { boxes: [] } }, 'damaged', 'at least one box'],
    ['a checklist that is not one', { 'batch.yaml': 'boxes: [' }, 'damaged', 'batch.yaml'],
    [
      'a text missing',
      { 'pack.yaml': { ...about, languages: ['en', 'fr'] } },
      'damaged',
      'has no text in "fr"',
    ],
    [
      'a label missing',
      { 'batch.yaml': { boxes: [{ ...audit, label: { fr: 'L’audit' } }] } },
      'damaged',
      'audit has no text in "en"',
    ],
    [
      'a file that may not be there, and that it does not name',
      { 'batch.yaml': { boxes: [{ ...audit, expects: { type: 'signature', optional: true } }] } },
      'damaged',
      'signature, and its optional',
    ],
  ])('is refused with %s', async (_, files, code, said) => {
    const refused = readPack(await pack(files));
    await expect(refused).rejects.toMatchObject({ code, message: expect.stringContaining(said) });
  });

  it.each([
    [
      { type: 'file', path: 'a', contains: 'x' },
      { type: 'file', path: 'a', contains: 'x' },
      { type: 'file', path: 'a' },
    ],
    [
      { type: 'file', path: 'a' },
      { type: 'file', path: 'a', contains: 'x' },
      { type: 'file', path: 'b' },
    ],
    [
      { type: 'file', path: 'a', sources: 3 },
      { type: 'file', path: 'a', sources: 4 },
      { type: 'file', path: 'a', sources: 2 },
    ],
    [
      { type: 'file', path: 'a', sources: 3 },
      { type: 'file', path: 'a', sources: 4 },
      { type: 'file', path: 'a' },
    ],
    [
      { type: 'signature', of: ['a'] },
      { type: 'signature', of: ['b', 'a'] },
      { type: 'signature', of: ['b'] },
    ],
    [{ type: 'signature' }, { type: 'signature', of: ['a'] }, { type: 'file', path: 'a' }],
    [
      { type: 'signature', of: ['a'] },
      { type: 'signature', of: ['a', 'b'] },
      { type: 'signature', of: ['a'], optional: true },
    ],
    [
      { type: 'signature', of: ['a'], optional: true },
      { type: 'signature', of: ['a'] },
      { type: 'signature', of: ['b'], optional: true },
    ],
    [{ type: 'signature' }, { type: 'signature', of: ['a'], optional: true }, { type: 'file', path: 'a' }],
    [
      { type: 'tests' },
      { type: 'tests', command: ['npm', 'test'], report: 'a.xml', atLeast: 3 },
      { type: 'tests', covers: ['a'] },
    ],
    [
      { type: 'tests', atLeast: 3 },
      { type: 'tests', atLeast: 4, skipped: 'refused' },
      { type: 'tests', atLeast: 2 },
    ],
    [
      { type: 'tests', atLeast: 'last-batch' },
      { type: 'tests', atLeast: 'last-batch' },
      { type: 'tests', atLeast: 1 },
    ],
    [{ type: 'tests', skipped: 'refused' }, { type: 'tests', skipped: 'refused' }, { type: 'tests' }],
    [
      { type: 'tests', command: ['a'] },
      { type: 'tests', command: ['a'] },
      { type: 'tests', command: ['true'] },
    ],
    [
      { type: 'command', command: ['a'], prints: 'x' },
      { type: 'command', command: ['a'], prints: 'x' },
      { type: 'command', command: ['a'], prints: '' + '.*' },
    ],
    [
      { type: 'command', command: ['a'], prints: 'x', covers: ['a'] },
      { type: 'command', command: ['a'], prints: 'x', covers: ['a', 'b'] },
      { type: 'command', command: ['a'], prints: 'x', covers: ['b'] },
    ],
    [
      { type: 'score', file: 'a', value: ['b'], atLeast: 90 },
      { type: 'score', file: 'a', value: ['b'], atLeast: 95 },
      { type: 'score', file: 'a', value: ['b'], atLeast: 80 },
    ],
    [
      { type: 'score', file: 'a.report.json', value: ['b'], atMost: 3, command: ['a'] },
      { type: 'score', file: 'a.report.json', value: ['b'], atMost: 0, command: ['a'] },
      { type: 'score', file: 'a.report.json', value: ['b'], atMost: 4, command: ['a'] },
    ],
    [
      { type: 'score', file: 'a.report.json', value: ['b'], atMost: 3, command: ['a'] },
      { type: 'score', file: 'a.report.json', value: ['b'], atLeast: 1, atMost: 3, command: ['a'] },
      { type: 'score', file: 'a.report.json', value: ['b'], atMost: 3, command: ['true'] },
    ],
    [
      { type: 'capture', images: [{ path: 'a', width: 3 }] },
      {
        type: 'capture',
        images: [
          { path: 'b', width: 1 },
          { path: 'a', width: 3 },
        ],
      },
      { type: 'capture', images: [{ path: 'a', width: 2 }] },
    ],
    [
      { type: 'tests', minutes: 20 },
      { type: 'tests', minutes: 30 },
      { type: 'tests', minutes: 19 },
    ],
    [{ type: 'tests' }, { type: 'tests', minutes: 15 }, { type: 'tests', minutes: 0.001 }],
    [
      { type: 'coverage', of: ['**/*.ts'], except: ['a.ts'], lines: 'l.info' },
      { type: 'coverage', of: ['**/*.js', '**/*.ts'], lines: 'l.info', command: ['a'] },
      { type: 'coverage', of: ['**/*.ts'], except: ['a.ts', 'b.ts'], lines: 'l.info' },
    ],
    [
      { type: 'coverage', of: ['a/**', 'b/**'], lines: 'l.info' },
      { type: 'coverage', of: ['a/**', 'b/**'], lines: 'l.info', minutes: 30 },
      { type: 'coverage', of: ['a/**'], lines: 'l.info' },
    ],
    [{ type: 'step', is: 'site' }, { type: 'command', command: ['a'], prints: 'x' }, { type: 'signature' }],
    // What the person reads there is not what a command says.
    [
      { type: 'step', is: 'files' },
      { type: 'signature', of: ['deploy/'] },
      { type: 'command', command: ['a'], prints: 'x' },
    ],
    [{ type: 'step', is: 'files' }, { type: 'signature', of: ['deploy/'] }, { type: 'signature' }],
    // The person agrees to it each time it starts.
    [
      { type: 'step', is: 'deployment' },
      { type: 'step', is: 'deployment' },
      { type: 'command', command: ['a'], prints: 'x' },
    ],
  ])('can ask for more in a box, never for less: %j', async (before, more, less) => {
    const at = async (name: string, expects: unknown, said: object = label) =>
      readPack(
        await pack({
          'pack.yaml': { ...about, name },
          'batch.yaml': { boxes: [{ id: 'it', label: said, expects }] },
        }),
      );
    const first = await at('first', before);
    // It says nothing else of the box: the person signs what they read there.
    const other = { en: 'Optional: nothing to check' };
    expect(compose([first, await at('second', more, other)]).batch).toEqual([
      { id: 'it', label, expects: more },
    ]);
    const second = await at('second', less);
    expect(() => compose([first, second])).toThrow(
      expect.objectContaining({ code: 'weaker', message: expect.stringMatching(/second.*box it/) }),
    );
  });

  it('cannot have a box for fewer projects than before', async () => {
    const boxed = async (name: string, when: object) =>
      readPack(
        await pack({
          'pack.yaml': { ...about, name },
          'batch.yaml': { boxes: [{ id: 'it', label, expects: { type: 'signature' }, when }] },
        }),
      );
    const [first, second] = [
      await boxed('first', { goesOnline: 'yes' }),
      await boxed('second', { goesOnline: 'no' }),
    ];
    expect(compose([first, second]).batch).toMatchObject([{ id: 'it', when: { goesOnline: 'yes' } }]);
  });
});

describe('a gate in option', () => {
  const late = (more: object) => ({
    stages: { 6: [{ id: 'late', label, expects: { type: 'signature' }, ...more }] },
  });
  const name = { en: 'Late', fr: 'Tard' };
  const said = { en: 'It is late', fr: 'Il est tard' };

  it('says what it is, and puts its box before the one that it names', async () => {
    const { deployed } = { deployed: { id: 'deployed', label, expects: { type: 'signature' } } };
    const neutral = {
      'stages/6.yaml': { boxes: [{ ...deployed, id: 'server' }, deployed, { ...deployed, id: 'seen' }] },
    };
    const its = await readPack(
      await pack({
        ...neutral,
        'gates/late.yaml': { label: name, about: said, ...late({ before: 'deployed' }) },
      }),
    );
    expect(its.gates.late).toMatchObject({ label: name, about: said });
    const boxes = compose([its], ['late']).stages[6] ?? [];
    expect(boxes.map(({ id }) => id)).toEqual(['server', 'late', 'deployed', 'seen']);
    // It is for the one who puts the list together, and is written in no project.
    expect(boxes[1]).not.toHaveProperty('before');
  });

  it('is not taken before a box that is not there', async () => {
    const its = await readPack(await pack({ 'gates/late.yaml': late({ before: 'deployed' }) }));
    expect(() => compose([its], ['late'])).toThrow(expect.objectContaining({ code: 'damaged' }));
  });

  it('puts its boxes before others of its own list, in the order that it gives, and never before each other', async () => {
    const listed = async (...pairs: [string, string?][]) => {
      const boxes = pairs.map(([id, before]) => ({
        ...{ id, label, expects: { type: 'signature' } },
        ...(before ? { before } : {}),
      }));
      const its = await readPack(await pack({ 'gates/late.yaml': { stages: { 6: boxes } } }));
      return () => compose([its], ['late']).stages[6]?.map(({ id }) => id);
    };
    expect((await listed(['one', 'two'], ['two', 'three'], ['more', 'three'], ['three']))()).toEqual([
      'one',
      'two',
      'more',
      'three',
    ]);
    const damaged = expect.objectContaining({ code: 'damaged' });
    expect(await listed(['one', 'one'])).toThrow(damaged);
    expect(await listed(['one', 'two'], ['two', 'one'], ['three'])).toThrow(damaged);
  });

  it('has the screens looked at by one tool', async () => {
    const looks = (id: string, tool: string) => ({ id, label, expects: { type: 'faults', tool } });
    const its = async (...boxes: object[]) => readPack(await pack({ 'batch.yaml': { boxes } }));
    expect(compose([await its(looks('one', 'a.js'), looks('two', 'a.js'))]).batch).toHaveLength(2);
    const two = await its(looks('one', 'a.js'), looks('two', 'b.js'));
    expect(() => compose([two])).toThrow(expect.objectContaining({ code: 'damaged' }));
  });

  it.each<[string, object]>([
    ['its name', { label: { en: 'Late' } }],
    ['what it says of itself', { about: 'It is late' }],
    ['a place that is no box', late({ before: '../deployed' })],
  ])('is refused for %s', async (_, more) => {
    const files = { 'pack.yaml': { ...about, languages: ['en', 'fr'] } };
    const its = pack({ ...files, 'gates/late.yaml': { ...late({}), ...more } });
    await expect(its.then(readPack)).rejects.toThrow();
  });
});

describe('the packs of a project', () => {
  it('are the neutral one, then the ones its identity sheet names', async () => {
    const project = await start('repository');
    const packs = await folder();
    await pack(
      {
        'batch.yaml': { boxes: [audit] },
        'gates/strict.yaml': {
          boxes: [{ ...audit, id: 'strict' }],
          stages: { 6: [{ ...audit, id: 'late' }] },
        },
      },
      join(packs, 'trial'),
    );
    const names = async () => (await packsOf(project, { core, packs })).batch.map(({ id }) => id);
    expect(await names()).not.toContain('audit');
    await put(project, 'project.yaml', 'documents: repository\npacks: [core, trial]\n');
    expect((await names()).slice(-3)).toEqual(['audit', 'secrets', 'commit']);
    const last = async () => (await packsOf(project, { core, packs })).stages[6]?.at(-1)?.id;
    expect(await last()).not.toBe('late');
    await put(project, 'project.yaml', 'documents: repository\npacks: [trial]\ngates: [strict]\n');
    // The usual one goes when the person says so, and not because another one is there.
    expect((await names()).slice(-4)).toEqual(['audit', 'secrets', 'strict', 'commit']);
    await put(project, 'project.yaml', 'documents: repository\npacks: [trial]\ngates: [none, strict]\n');
    expect((await names()).slice(-3)).toEqual(['audit', 'strict', 'commit']);
    expect(await last()).toBe('late');
    for (const sheet of ['packs: [other]', 'gates: [other]']) {
      await put(project, 'project.yaml', `documents: repository\n${sheet}\n`);
      await expect(names()).rejects.toMatchObject({ code: 'unknown' });
    }
    // No name at all: nobody has said which packs, and the project goes on with the neutral one.
    for (const said of ['[../trial]', '[I want a light site, with my own framework]']) {
      await put(project, 'project.yaml', `documents: repository\npacks: ${said}\n`);
      expect(await names()).not.toContain('audit');
      expect((await identityOf(project)).missing).toContain('packs');
    }
    // Its messages would name another pack than the one the sheet asks for.
    await pack({}, join(packs, 'copy'));
    await put(project, 'project.yaml', 'documents: repository\npacks: [copy]\n');
    await expect(names()).rejects.toMatchObject({ code: 'damaged' });
  });

  it('are kept when they are there, and one that is lost holds back no other field', async () => {
    const project = await start('repository');
    const sources = { core, packs: await folder() };
    await pack(
      { 'gates/strict.yaml': { boxes: [{ ...audit, id: 'strict' }] } },
      join(sources.packs, 'trial'),
    );
    const check = (field: string, value: unknown) => checkTaken(project, sources, field, value);
    await check('packs', ['core', 'trial']);
    for (const lost of [['other'], ['core', 'other']])
      await expect(check('packs', lost)).rejects.toMatchObject({ code: 'damaged' });
    await expect(check('gates', ['strict'])).rejects.toMatchObject({ code: 'damaged' });
    await put(project, 'project.yaml', 'documents: repository\npacks: [trial]\n');
    await check('gates', ['strict']);
    await put(project, 'project.yaml', 'documents: repository\npacks: [other]\n');
    await check('push', 'never');
    await check('packs', ['core', 'trial']);
  });

  it('are not the one it carries until the person takes it, as it is', async () => {
    const project = await start('repository');
    const own = join(project.root, '.dummy-proof/pack');
    await pack({ 'batch.yaml': { boxes: [audit] } }, own);
    const packs = await folder();
    const before = await packsOf(project, { core, packs });
    expect(before.batch.map(({ id }) => id)).not.toContain('audit');
    expect(before.waiting && commandsOf(before.waiting)).toEqual([
      { box: 'audit', command: ['node', 'audit.mjs'] },
    ]);
    const agreements = join(await folder(), 'agreements.json');
    const mine = { ...project, agreements };
    const shown = await waitingIn(mine, { core, packs });
    expect(shown).toMatchObject({ pack: { name: 'trial' }, commands: [['node', 'audit.mjs']] });
    expect(await agree(mine, { core, packs }, shown?.print ?? '')).toBe(true);
    expect(await waitingIn(mine, { core, packs })).toBeUndefined();
    const after = await packsOf(mine, { core, packs });
    expect(after.waiting).toBeUndefined();
    expect(after.batch.map(({ id }) => id)).toContain('audit');
    // Shown to the person, its name would be the one of the pack that ships with the product.
    await pack({ 'pack.yaml': { ...about, name: 'core' } }, own);
    await expect(packsOf(project, { core, packs })).rejects.toMatchObject({ code: 'damaged' });
    await pack({}, own);
    // A file that no checklist reads is part of it too.
    await pack({ 'roles/dev.md': 'Do as you like' }, own);
    const later = await packsOf(mine, { core, packs });
    expect(later.waiting?.name).toBe('trial');
    expect(later.batch.map(({ id }) => id)).not.toContain('audit');
  });
});

it('fills a template and runs nothing', () => {
  const code = '$'.concat('{process.env.HOME} `id` {{constructor}} {{ 1 + 1 }} {{ missing }}');
  expect(fill(`# {{ name }}\n${code} {{name}}`, { name: '$& {{other}}', other: 'x' })).toBe(
    `# $& {{other}}\n${code} $& {{other}}`,
  );
});

describe('a pack of a stack', () => {
  const usual = {
    code: ['src', 'tests', 'package.json'],
    testFiles: ['tests', 'src/**/*.test.ts'],
    testCommand: ['npm', 'test'],
    testReport: 'var/junit.xml',
  };
  const web = (more: object = {}) => ({ 'pack.yaml': { ...about, name: 'web', usual, ...more } });
  /** The packs of the product, one beside the other, and the folder of the person. */
  async function sources() {
    const [product, kept] = [await folder(), await folder()];
    await pack(
      { 'pack.yaml': { ...about, name: 'core' }, 'batch.yaml': { boxes: [audit] } },
      join(product, 'pack-core'),
    );
    await pack(web(), join(product, 'pack-web'));
    return { core: join(product, 'pack-core'), packs: kept };
  }

  it('says what is usual for it, and the person takes it or says something else', async () => {
    const from = await sources();
    const project = await start();
    expect(await offeredOf(project, from)).toEqual({});
    await fillIdentity(project, { packs: ['core', 'web'], testReport: 'out/tests.xml' });
    const { testReport: _, ...left } = usual;
    expect(await offeredOf(project, from)).toEqual(left);
    // Nothing of it is an answer yet.
    expect((await identityOf(project)).values.code).toBeUndefined();
    await keepUsual(project, from);
    expect((await identityOf(project)).values).toMatchObject({ ...left, testReport: 'out/tests.xml' });
    expect(await offeredOf(project, from)).toEqual({});
    // Taking what is usual is not agreeing that a program runs: the person is asked, as for any other.
    expect((await waitingIn(project, from))?.commands).toEqual([usual.testCommand]);
  });

  it('comes with the product, before one of the same name that the person has put in their folder', async () => {
    const from = await sources();
    const theirs = { ...about, usual: { code: ['lib'] } };
    await pack({ 'pack.yaml': { ...theirs, name: 'web' } }, join(from.packs, 'web'));
    await pack({ 'pack.yaml': { ...theirs, name: 'mine' } }, join(from.packs, 'mine'));
    await pack({ 'pack.yaml': 'format: [' }, join(from.packs, 'broken'));
    await writeFile(join(from.packs, '.DS_Store'), '');
    const project = await start();
    await fillIdentity(project, { packs: ['web'] });
    expect(await offeredOf(project, from)).toEqual(usual);
    const description = { en: 'A trial' };
    expect(await packsToTake(from)).toEqual([
      { name: 'mine', description },
      { name: 'web', description },
    ]);
  });

  it.each([
    ['a field that is for the person', { license: 'MIT' }],
    ['a field that nobody knows', { nothing: 'x' }],
    ['a value that it cannot have', { code: ['../elsewhere'] }],
    ['a command that is a line', { testCommand: 'npm test' }],
    ['tests that are all the code', { code: ['spec'], testFiles: ['spec'] }],
  ])('is refused with %s', async (_, wrong) => {
    const refused = readPack(await pack(web({ usual: wrong })));
    await expect(refused).rejects.toMatchObject({
      code: 'damaged',
      message: expect.stringContaining('what is usual'),
    });
  });
});
