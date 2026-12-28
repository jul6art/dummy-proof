import { createHash } from 'node:crypto';
import { appendFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  type Expected,
  gateOf,
  identityOf,
  type Project,
  packsOf,
  pendingOf,
  prove,
  readPack,
  showcaseOf,
  toSign,
  useKeys,
  waitingIn,
} from '@dummy-proof/engine';
import {
  agree,
  fillIdentity,
  joinImages,
  proveAgain,
  removeJoined,
  signBox,
  siteOf,
  valueFrom,
} from '@dummy-proof/engine/person';
import { describe, expect, it } from 'vitest';
import { installation } from './helpers/keys.ts';
import { file, folder, start, text } from './helpers/project.ts';
import { agreeTo, git, repository, script } from './helpers/repository.ts';

const stage = { stage: 0 };
const core = fileURLToPath(new URL('../../pack-core', import.meta.url));
const sources = { core, packs: '' };
const signed = { type: 'signature', joined: true } as const;

/** A PNG of one point, whose colour makes another image of it. */
function image(mark = 0): Buffer {
  const head = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489', 'hex');
  return Buffer.concat([head, Buffer.from([mark]), Buffer.from('0000000049454e44ae426082', 'hex')]);
}

async function write(project: Project, path: string, content: string | Buffer): Promise<void> {
  await mkdir(dirname(join(project.root, path)), { recursive: true });
  await writeFile(join(project.root, path), content);
}

type As = Parameters<typeof joinImages>[3][number]['as'];
const joinImage = async (project: Project, place: typeof stage, box: string, image: Buffer, as?: As) =>
  (await joinImages(project, place, box, [{ image, ...(as ? { as } : {}) }]))[0] ?? '';

/** Everything that the engine keeps, in one text. */
async function kept(project: Project): Promise<string> {
  const names = await readdir(file(project, ''), { recursive: true, withFileTypes: true });
  const files = names.filter((one) => one.isFile()).map((one) => join(one.parentPath, one.name));
  return (await Promise.all(files.map((path) => readFile(path, 'latin1')))).join('\n');
}

const step = (is: 'files' | 'variables' | 'deployment' | 'site'): Expected => ({ type: 'step', is });

describe('a step of the go-live', () => {
  it('is for the person to sign as long as the project has nothing of its own for it', async () => {
    const project = await repository({ one: step('site'), two: step('deployment') });
    expect((await gateOf(project, stage)).boxes.map(({ expects }) => expects)).toEqual([
      { type: 'signature' },
      { type: 'signature' },
    ]);
    expect(await prove(project, stage, 'one')).toMatchObject({ passed: false, reason: 'not-signed' });
    await signBox(project, stage, 'one', await toSign(project, stage, 'one'));
    // The person said that they sign it: they are not asked for a command again.
    await fillIdentity(project, { siteCheck: 'none' });
    const [one] = (await gateOf(project, stage)).boxes;
    expect(one).toMatchObject({ status: 'ticked', expects: { type: 'signature' } });
    expect((await identityOf(project)).values.siteCheck).toBe('none');
    // What the pack says of the box stays in the checklist, for the day when the project has something.
    expect(await text(project, 'stages/0.yaml')).toContain('is: site');
  });

  it('is the command of the project, once the person has agreed that it runs', async () => {
    const command = script("console.log('It answers')");
    const project = await repository({ one: step('site') });
    await signBox(project, stage, 'one', await toSign(project, stage, 'one'));
    await fillIdentity(project, { siteCheck: command });
    // Their signature was for want of a command.
    expect((await gateOf(project, stage)).boxes[0]).toMatchObject({
      status: 'empty',
      expects: { type: 'command', command },
    });
    expect(await prove(project, stage, 'one')).toMatchObject({
      passed: false,
      reason: 'not-agreed',
      command,
    });
    expect(await pendingOf(project)).toMatchObject([{ agreement: { box: 'one', command } }]);
    const agreed = await agreeTo(project, command);
    expect(await prove(agreed, stage, 'one')).toMatchObject({ passed: true, command, exitCode: 0 });
  });

  it('is the files that the project is deployed with, read by the person as they are', async () => {
    const project = await repository({ one: step('files') });
    await fillIdentity(project, { deploymentFiles: ['deploy/'] });
    expect(await prove(project, stage, 'one')).toMatchObject({ reason: 'no-file', files: ['deploy/'] });
    await write(project, 'deploy/site.conf', 'listen 443;\n');
    await signBox(project, stage, 'one', await toSign(project, stage, 'one'));
    expect((await gateOf(project, stage)).open).toBe(true);
    await write(project, 'deploy/site.conf', 'listen 80;\n');
    expect((await gateOf(project, stage)).boxes[0]).toMatchObject({ status: 'empty', stale: true });
  });

  it('deploys when the person agrees, each time, and once', async () => {
    const project = await repository({ one: step('deployment') });
    // Out of the project, like a server.
    const there = join(dirname(project.agreements ?? file(project, '')), `${Date.now()}.log`);
    const command = script(
      "fs.appendFileSync(process.argv[1], 'deployed\\n'); process.exit(fs.existsSync('broken') ? 1 : 0)",
      there,
    );
    await fillIdentity(project, { deployCommand: command });
    // What they agreed to have run for the proofs does not have it start.
    const known = await agreeTo(project, command);
    const times = async () => (await readFile(there, 'utf8').catch(() => '')).split('\n').length - 1;
    const waits = () => waitingIn(known, sources);
    const proven = () => prove(known, stage, 'one');
    const accept = async () => agree(known, sources, (await waits())?.print ?? '');
    // Nobody asked for it yet.
    expect(await waits()).toBeUndefined();
    expect(await pendingOf(known)).toEqual([]);

    expect(await proven()).toMatchObject({ passed: false, reason: 'not-agreed', command });
    expect(await pendingOf(known)).toEqual([{ agreement: { place: stage, box: 'one', command } }]);
    expect(await waits()).toMatchObject({ commands: [], launch: { box: 'one', command } });
    const asked = (await waits())?.print ?? '';
    expect(await accept()).toBe(true);
    expect(await waits()).toBeUndefined();
    const first = await proven();
    expect(first.passed).toBe(true);
    expect(await proven()).toEqual(first);
    expect(await times()).toBe(1);

    // The code is another one: what is online is not it.
    await write(project, 'broken', '');
    expect((await gateOf(known, stage)).boxes[0]).toMatchObject({ status: 'empty', stale: true });
    expect((await proven()).reason).toBe('not-agreed');
    // What they said yes to was the time before.
    expect(await agree(known, sources, asked)).toBe(false);
    expect(await accept()).toBe(true);
    expect((await proven()).reason).toBe('exit-code');
    expect((await proven()).reason).toBe('not-agreed');
    expect(await times()).toBe(2);
  });

  it('is not deployed once more by the app, that runs the other proofs by itself', async () => {
    const ours = installation();
    useKeys(ours);
    try {
      const at = (name: string) => join(tmpdir(), `${name}-${Date.now()}.log`);
      const [there, checked] = [at('online'), at('check')];
      const counted = (path: string) =>
        script("fs.appendFileSync(process.argv[1], 'x'); console.log('ok')", path);
      const [launch, check] = [counted(there), counted(checked)];
      const project = await repository({
        one: { type: 'command', command: check, prints: 'ok' },
        two: step('deployment'),
      });
      await fillIdentity(project, { deployCommand: launch });
      const known = await agreeTo(project, launch, check);
      // The server of the agent has not the key that signs.
      useKeys({ key: ours.key });
      expect(await prove(known, stage, 'one')).toMatchObject({ passed: true });
      expect((await prove(known, stage, 'two')).reason).toBe('not-agreed');
      const { print = '' } = (await waitingIn(known, sources)) ?? {};
      expect(await agree(known, sources, print)).toBe(false);
      useKeys(ours);
      expect(await agree(known, sources, print)).toBe(true);
      useKeys({ key: ours.key });
      expect(await prove(known, stage, 'two')).toMatchObject({ passed: true });
      useKeys(ours);
      expect((await gateOf(known, stage)).open).toBe(true);
      expect(await proveAgain(known, stage)).toEqual([]);
      expect((await gateOf(known, stage)).open).toBe(true);
      expect(await readFile(checked, 'utf8')).toBe('xx');
      expect(await readFile(there, 'utf8')).toBe('x');
    } finally {
      useKeys(undefined);
    }
  });

  it('deploys after what comes before it in the gate', async () => {
    const project = await repository({ first: { type: 'signature' }, one: step('deployment') });
    await fillIdentity(project, { deployCommand: script('') });
    await expect(prove(project, stage, 'one')).rejects.toMatchObject({
      code: 'too-soon',
      message: expect.stringContaining('first'),
    });
    await signBox(project, stage, 'first', await toSign(project, stage, 'first'));
    expect((await prove(project, stage, 'one')).reason).toBe('not-agreed');
  });

  it('is asked as a command, that the person reads, or as none', () => {
    expect(valueFrom('deployCommand', 'npm run deploy')).toEqual(['npm', 'run', 'deploy']);
    expect(valueFrom('deployCommand', 'none')).toBe('none');
    expect(valueFrom('deploymentFiles', 'deploy/, compose.prod.yaml')).toEqual([
      'deploy/',
      'compose.prod.yaml',
    ]);
    expect(valueFrom('testCommand', 'none')).toEqual(['none']);
    for (const path of ['.git/hooks', '../server', 'docs/'])
      expect(() => valueFrom('deploymentFiles', path), path).toThrow();
  });
});

describe('the environment variables', () => {
  const secret = 'v4lue-that-stays-out';
  const saying = (printed: string, code = 0) =>
    script(`console.log(${JSON.stringify(printed)}); process.exitCode = ${code}`);
  const read = async (command: string[]) => {
    const project = await repository({ one: step('variables') });
    await fillIdentity(project, { variablesCheck: command });
    const agreed = await agreeTo(project, command);
    return { project: agreed, proof: await prove(agreed, stage, 'one') };
  };

  it('are proven by a count, and nothing of what the program prints is kept', async () => {
    // It says them all, the way a careless one would.
    const command = script(
      "for (const one of ['A', 'B', 'C']) console.log(one + '=' + ['v4lue', 'that', 'stays', 'out'].join('-')); console.log('3/3')",
    );
    const { project, proof } = await read(command);
    expect(proof).toMatchObject({ passed: true, filled: { done: 3, of: 3 }, exitCode: 0 });
    expect(proof).not.toHaveProperty('output');
    expect((await gateOf(project, stage)).open).toBe(true);
    expect(await kept(project)).not.toContain(secret);
    const print = createHash('sha256');
    for (const one of ['A', 'B', 'C']) print.update(`${one}=${secret}\n`);
    expect(await kept(project)).not.toContain(print.update('3/3\n').digest('hex'));
  });

  it.each<[string, string[], object]>([
    ['some are missing', saying('11/12'), { reason: 'not-filled', filled: { done: 11, of: 12 } }],
    ['some are missing, and it says no', saying('2 / 3', 1), { reason: 'not-filled' }],
    ['all are there, and it says no', saying('3/3', 1), { reason: 'exit-code' }],
    ['it says nothing', saying('All is well'), { reason: 'no-count' }],
    ['it counts none', saying('0/0'), { reason: 'no-count' }],
    ['it has more than all of them', saying('4/3'), { reason: 'no-count' }],
    ['it says a date', saying('On 12/12 at noon'), { reason: 'no-count' }],
    ['it says one more, later', saying('1/3\n3/3'), { passed: true, filled: { done: 3, of: 3 } }],
  ])('%s', async (_, command, proof) => {
    expect((await read(command)).proof).toMatchObject(proof);
  });
});

describe('an image that the person joins', () => {
  it('is what they sign, and the box waits for one', async () => {
    const project = await repository({ one: signed });
    expect(await pendingOf(project)).toMatchObject([{ signature: { box: 'one' } }]);
    await expect(signBox(project, stage, 'one', await toSign(project, stage, 'one'))).rejects.toMatchObject({
      code: 'too-soon',
    });
    const path = await joinImage(project, stage, 'one', image());
    expect(path).toMatch(/^\.dummy-proof\/joined\/stages\/0\/one\/[0-9a-f]{16}\.png$/);
    // The same one twice is one.
    expect(await joinImage(project, stage, 'one', image())).toBe(path);
    expect((await signBox(project, stage, 'one', await toSign(project, stage, 'one'))).passed).toBe(true);
    expect((await gateOf(project, stage)).open).toBe(true);
    // One more: they have not signed with it.
    const other = await joinImage(project, stage, 'one', image(1));
    expect((await gateOf(project, stage)).open).toBe(false);
    await removeJoined(project, stage, 'one', other);
    expect((await gateOf(project, stage)).open).toBe(true);
  });

  it('is an image, for a box that waits for one, and nothing else goes with it', async () => {
    const project = await repository({ one: signed, two: { type: 'signature' } });
    await expect(joinImage(project, stage, 'one', Buffer.from('<svg/>'))).rejects.toMatchObject({
      code: 'damaged',
    });
    await expect(joinImage(project, stage, 'two', image())).rejects.toMatchObject({ code: 'unproven' });
    for (const path of ['ready.md', '.dummy-proof/joined/stages/0/one/../../../../../ready.md'])
      await expect(removeJoined(project, stage, 'one', path)).rejects.toMatchObject({ code: 'unknown' });
    for (let i = 0; i < 10; i++) await joinImage(project, stage, 'one', image(i));
    await expect(joinImage(project, stage, 'one', image(10))).rejects.toMatchObject({ code: 'damaged' });
  });
});

describe('the site of the project', () => {
  it.each<[string, string | undefined]>([
    ['clinic.example', 'https://clinic.example/'],
    ['http://intranet:8080/clinic', 'http://intranet:8080/clinic'],
    ['HTTPS://Clinic.example', 'https://clinic.example/'],
    ['https://me:secret@clinic.example', undefined],
    ['javascript:alert(1)', undefined],
    ['clinic.example and others', undefined],
    // What answers on this machine is not online.
    ['http://localhost:8080', undefined],
    ['http://127.1:8080', undefined],
    ['http://0', undefined],
    ['http://[::1]:8080', undefined],
    ['http://[::ffff:127.0.0.1]', undefined],
    ['clinic.localhost.', undefined],
    ['http://10.0.0.4/clinic', 'http://10.0.0.4/clinic'],
  ])('is read in the sheet: %s', async (domain, address) => {
    const project = await repository({ one: signed });
    expect(await siteOf(project)).toBeUndefined();
    await fillIdentity(project, { domain });
    expect(await siteOf(project)).toBe(address);
  });

  it('has one image for each width and theme, that takes the place of the one before', async () => {
    const project = await repository({ one: signed });
    const phone = { device: 'phone' } as const;
    const path = await joinImage(project, stage, 'one', image(), phone);
    expect(path).toBe('.dummy-proof/joined/stages/0/one/site-phone.png');
    expect((await signBox(project, stage, 'one', await toSign(project, stage, 'one'))).passed).toBe(true);
    expect(await joinImage(project, stage, 'one', image(1), phone)).toBe(path);
    // They signed the other one.
    expect((await gateOf(project, stage)).open).toBe(false);
    for (let i = 0; i < 9; i++) await joinImage(project, stage, 'one', image(i));
    expect(await joinImage(project, stage, 'one', image(2), phone)).toBe(path);
    const more = joinImage(project, stage, 'one', image(3), { ...phone, theme: 'dark' });
    await expect(more).rejects.toMatchObject({ code: 'damaged' });
  });

  it('is joined whole, or not at all', async () => {
    const project = await repository({ one: signed });
    const at = join(project.root, '.dummy-proof/joined/stages/0/one');
    const all = (last: Buffer) =>
      joinImages(project, stage, 'one', [
        { image: image(), as: { device: 'desktop' } },
        { image: last, as: { device: 'phone' } },
      ]);
    // One that is too heavy, one that is none, and one too many.
    const heavy = Buffer.concat([image(), Buffer.alloc(20 * 1024 * 1024)]);
    for (const last of [heavy, Buffer.from('<svg/>')])
      await expect(all(last)).rejects.toMatchObject({ code: 'damaged' });
    await expect(readdir(at)).rejects.toThrow();
    for (let i = 0; i < 9; i++) await joinImage(project, stage, 'one', image(i));
    await expect(all(image(1))).rejects.toMatchObject({ code: 'damaged' });
    expect(await readdir(at)).toHaveLength(9);
    expect((await readdir(at)).some((name) => name.startsWith('site-'))).toBe(false);
  });
});

describe('the version', () => {
  const commit = (project: Project) => {
    git(project, 'add', '-A');
    git(project, '-c', 'user.name=T', '-c', 'user.email=t@example.com', 'commit', '-qm', 'All of it');
  };

  it('is a tag on the last commit, with all of the project in it', async () => {
    const project = await repository({ one: { type: 'version' } });
    const reason = async () => (await prove(project, stage, 'one')).reason;
    commit(project);
    expect(await reason()).toBe('no-version');
    git(project, 'tag', 'first');
    expect(await reason()).toBe('no-version');
    git(project, 'tag', 'v1.2.0');
    expect(await prove(project, stage, 'one')).toMatchObject({ passed: true, version: '1.2.0' });
    await write(project, 'code/more.ts', 'export {};\n');
    expect((await gateOf(project, stage)).open).toBe(false);
    expect(await prove(project, stage, 'one')).toMatchObject({
      reason: 'not-committed',
      files: ['code/more.ts'],
    });
    commit(project);
    // The tag stayed on the commit before.
    expect(await reason()).toBe('no-version');
  });

  it('is the one that a document says, and the box is empty again when the tag changes', async () => {
    const project = await repository({ one: { type: 'file', path: 'README.md', version: 'tagged' } });
    await write(project, 'README.md', '![version](https://img.example/badge/version-1.2.0-blue)\n');
    commit(project);
    expect((await prove(project, stage, 'one')).reason).toBe('no-version');
    git(project, 'tag', 'v1.2.0');
    expect(await prove(project, stage, 'one')).toMatchObject({ passed: true, version: '1.2.0' });
    expect((await gateOf(project, stage)).open).toBe(true);
    git(project, 'tag', '-d', 'v1.2.0');
    expect((await gateOf(project, stage)).boxes[0]).toMatchObject({ status: 'empty', stale: true });
    git(project, 'tag', 'v1.3.0');
    expect(await prove(project, stage, 'one')).toMatchObject({ reason: 'other-version', version: '1.3.0' });
  });

  it.each([
    ['1.2.0', 'Version 1.2.0', true],
    ['1.2.0', '## [1.2.0] - 2027-01-01', true],
    ['1.2.0', 'It is 1.2.0.', true],
    ['1.2.0', 'version-11.2.0-blue', false],
    ['1.2.0', 'Version 1.2.01', false],
    ['1.2.0', 'Version 1.2.0.4', false],
    ['1.2.0', 'Version 1.2.0-beta.1', false],
    ['1.2.0-beta.1', 'badge/version-1.2.0--beta.1-blue', true],
    ['1.2', 'Version 1.2.4', false],
  ])('%s in "%s": %s', async (version, words, isThere) => {
    const project = await repository({ one: { type: 'file', path: 'README.md', version: 'tagged' } });
    await write(project, 'README.md', `${words}\n`);
    commit(project);
    git(project, 'tag', `v${version}`);
    expect((await prove(project, stage, 'one')).passed).toBe(isThere);
  });
});

describe('the images of the card', () => {
  const card: Expected = { type: 'file', path: 'docs/showcase.md', images: 'seen' };
  const captures = '.dummy-proof/batches/base/captures';
  /** What the person said of the images of a batch. */
  const saw = (project: Project, images: Record<string, Buffer>, remarks: object = {}) =>
    appendFile(
      file(project, 'person.jsonl'),
      `${JSON.stringify({
        at: new Date().toISOString(),
        by: 'the person',
        act: 'look',
        place: { batch: 'base' },
        images: Object.fromEntries(
          Object.entries(images).map(([path, one]) => [path, createHash('sha256').update(one).digest('hex')]),
        ),
        remarks,
      })}\n`,
    );
  const reason = async (project: Project) => (await prove(project, stage, 'one')).reason;

  it('are the ones that the person saw, as they saw them', async () => {
    const project = await repository({ one: card });
    await write(project, `${captures}/day.png`, image());
    await saw(project, { [`${captures}/day.png`]: image() });
    await write(project, 'docs/showcase.md', '# Clinic\n');
    expect(await reason(project)).toBe('no-image');
    await write(project, 'docs/showcase.md', `# Clinic\n\n![The day](../${captures}/day.png "The day")\n`);
    expect((await prove(project, stage, 'one')).passed).toBe(true);
    expect((await gateOf(project, stage)).open).toBe(true);
    // Taken again, nobody has seen it.
    await write(project, `${captures}/day.png`, image(1));
    expect((await gateOf(project, stage)).open).toBe(false);
    expect(await prove(project, stage, 'one')).toMatchObject({
      reason: 'not-seen-image',
      files: [`${captures}/day.png`],
    });
    // A copy of one they saw is that one, wherever it is.
    await write(project, 'docs/a day.png', image());
    await write(project, 'docs/showcase.md', '<img alt="The day" src="a%20day.png">\n');
    expect((await prove(project, stage, 'one')).passed).toBe(true);
  });

  it('are not the ones they found wrong, nor what is out of the project', async () => {
    const project = await repository({ one: card });
    await write(project, `${captures}/day.png`, image());
    await saw(project, { [`${captures}/day.png`]: image() }, { day: 'The hours are cut' });
    await saw(project, { other: image(3) });
    await write(project, 'docs/showcase.md', `![](../${captures}/day.png)\n`);
    expect(await reason(project)).toBe('not-seen-image');
    for (const link of ['../../day.png', '/etc/hosts', 'none.png', '../ready.md']) {
      await write(project, 'docs/showcase.md', `![](${link})\n`);
      expect(await reason(project), link).toBe('no-image');
    }
  });

  it('are written in one way, and what could show another one is refused', async () => {
    const project = await repository({ one: card });
    const seen = `../${captures}/day.png`;
    await write(project, `${captures}/day.png`, image());
    await write(project, `${captures}/other.png`, image(1));
    await saw(project, { [`${captures}/day.png`]: image() });
    const other = `../${captures}/other.png`;
    for (const more of [
      `![The other][shot]\n\n[shot]: ${other}`,
      `![shot]\n\n[shot]: ${other}`,
      `<img src=${other}>`,
      `<img src="${seen}" srcset="${other} 2x">`,
      `<img alt=" src='${seen}'" src=${other}>`,
      `<picture><source srcset="${other}"><img src="${seen}"></picture>`,
      `<IMAGE href="${other}">`,
      `<div class="day" style="background: url(${other})"></div>`,
    ]) {
      await write(project, 'docs/showcase.md', `![The day](${seen})\n\n${more}\n`);
      expect(await reason(project), more).toBe('unread-image');
    }
    // Nested, it is one more all the same.
    for (const more of [`![The [other] one](${other})`, `[![The other](${other})](https://example.com)`]) {
      await write(project, 'docs/showcase.md', `![The day](${seen})\n\n${more}\n`);
      expect(await prove(project, stage, 'one'), more).toMatchObject({
        reason: 'not-seen-image',
        files: [`${captures}/other.png`],
      });
    }
    await write(project, 'docs/showcase.md', `![](${seen}) ![](data:image/png;base64,iVBORw0KGgo=)\n`);
    expect(await reason(project)).toBe('no-image');
    await write(project, 'docs/showcase.md', `![The [first] day](${seen})\n\nIn style = good.\n`);
    expect((await prove(project, stage, 'one')).passed).toBe(true);
  });

  it('are shown with the card, with what it says of the project', async () => {
    const project = await repository({ one: card });
    expect(await showcaseOf(project)).toBeUndefined();
    await write(project, `${captures}/day.png`, image());
    const text = `# Clinic **bookings**

<!-- One sentence. -->

Patients book \`online\`; the clinic sees its day.

## What it does

- Book a slot
- See the day

![](../${captures}/day.png) ![](../${captures}/day.png) ![](none.png) ![](../../out.png)
![build](https://img.example/badge/build-green) ![](//img.example/other.png)
`;
    await write(project, 'docs/showcase.md', text);
    const said = {
      title: 'Clinic bookings',
      lead: 'Patients book online; the clinic sees its day.',
      features: 2,
      images: [{ path: `${captures}/day.png`, print: expect.stringMatching(/^\w{64}$/) }],
      elsewhere: ['https://img.example/badge/build-green', '//img.example/other.png'],
    };
    expect(await showcaseOf(project)).toEqual(said);
    git(project, 'add', '-A');
    git(project, '-c', 'user.name=T', '-c', 'user.email=t@example.com', 'commit', '-qm', 'All of it');
    git(project, 'tag', 'v1.0.0');
    expect(await showcaseOf(project)).toEqual({ ...said, version: '1.0.0' });
    await write(project, 'docs/showcase.md', 'Nothing of the form\n');
    expect(await showcaseOf(project)).toMatchObject({ title: '', lead: 'Nothing of the form', features: 0 });
  });

  it('are none in a product that has no screen', async () => {
    const project = await repository({ one: card });
    await write(project, 'docs/showcase.md', '![build](https://img.example/badge/build-green)\n');
    expect((await prove(project, stage, 'one')).passed).toBe(true);
  });
});

describe('the last two stages of the neutral pack', () => {
  it('are one box to sign for a project that does not go online', async () => {
    const project = await start();
    const ids = async () => (await packsOf(project, sources)).stages[6]?.map(({ id }) => id);
    const online = [
      'workarounds-looked-up',
      'workarounds',
      'server',
      'variables',
      'deployment',
      'domain',
      'after-deployment',
    ];
    // Said by nobody, it does.
    expect(await ids()).toEqual(online);
    await fillIdentity(project, { goesOnline: 'no' });
    expect(await ids()).toEqual(['nothing-online']);
    await fillIdentity(project, { goesOnline: 'yes' });
    expect(await ids()).toEqual(online);
  });

  it('have what the project runs shown to the person before it runs for the first time', async () => {
    const project = await repository({ one: step('site') });
    const command = script("console.log('It answers')");
    await fillIdentity(project, { siteCheck: command });
    const waiting = await waitingIn(project, sources);
    expect(waiting?.commands).toEqual([command]);
    const own = { ...project, agreements: join(await folder(), 'agreements.json') };
    expect((await prove(own, stage, 'one')).reason).toBe('not-agreed');
    expect(await agree(own, sources, waiting?.print ?? '')).toBe(true);
    expect((await prove(own, stage, 'one')).passed).toBe(true);
  });

  it('refuse a box for a project that cannot be', async () => {
    const pack = dirname(file(await start(), ''));
    const about = 'format: 1\nname: trial\nversion: "1.0"\nlanguages: [en]\ndescription: { en: A trial }\n';
    await writeFile(join(pack, 'pack.yaml'), about);
    await mkdir(join(pack, 'stages'));
    for (const when of [
      '{ goesOnline: maybe }',
      '{ goesOnline: ["yes", maybe] }',
      '{ goesOnline: [] }',
      '{ weather: fine }',
      '{}',
      'yes',
    ]) {
      const one = `boxes:\n  - { id: a, label: { en: A }, expects: { type: signature }, when: ${when} }\n`;
      await writeFile(join(pack, 'stages/6.yaml'), one);
      await expect(readPack(pack), when).rejects.toMatchObject({ code: 'damaged' });
    }
  });
});
