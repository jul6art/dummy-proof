import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import {
  type BoxTemplate,
  endReview,
  type Fault,
  gateOf,
  lookOf,
  noteTold,
  type Project,
  pendingOf,
  planBatches,
  prove,
  readScreens,
  refusalToRun,
  refusalToStop,
  setDemo,
  setScreens,
  startBatch,
  startReview,
  untold,
  useKeys,
  wantScreens,
} from '@dummy-proof/engine';
import {
  fillIdentity,
  lookAt,
  NotTaken,
  printOfShots,
  screensLeft,
  setPace,
  type Take,
  type Took,
  takeNext,
  takeScreens,
  valueFrom,
  waive,
} from '@dummy-proof/engine/person';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { parse, stringify } from 'yaml';
import { installation } from './helpers/keys.ts';
import { box, put, text } from './helpers/project.ts';
import { git, repository } from './helpers/repository.ts';

const place = { batch: 'slots' };
const home = { name: 'Home page', address: 'http://localhost:3000/', steps: [] };
const agenda = {
  name: 'The agenda',
  address: 'http://localhost:3000/agenda',
  steps: [{ fill: 'Email', with: 'demo@example.org' }, { press: 'Sign in' }],
};

async function write(project: Project, path: string, words: string): Promise<void> {
  await mkdir(dirname(join(project.root, path)), { recursive: true });
  await writeFile(join(project.root, path), words);
}

/** A project whose batch is written, and not reviewed. */
async function developed(more: BoxTemplate[] = []): Promise<Project> {
  const project = await repository({ brief: { type: 'file', path: 'docs/history.md' } });
  git(project, 'commit', '-qm', 'Before', '--allow-empty');
  await fillIdentity(project, { localAddress: ['http://localhost:3000'], themes: ['light', 'dark'] });
  const state = JSON.parse(await text(project, 'state.json'));
  await put(project, 'state.json', JSON.stringify({ ...state, stage: 4 }));
  await planBatches(project, [{ id: 'slots', adr: 'docs/adr/0001.md', tests: ['test/a.js'] }]);
  await startBatch(project, 'slots', [
    { ...box('quality'), expects: { type: 'review' } },
    { ...box('screens'), expects: { type: 'screens' } },
    ...more,
  ]);
  await write(project, 'src/slots.js', 'export const open = 1;\n');
  return project;
}

async function reviewed(screens: object[] = [home, agenda]): Promise<Project> {
  const project = await developed();
  await setScreens(project, screens);
  await review(project);
  return project;
}

async function review(project: Project): Promise<void> {
  await startReview(project);
  await endReview(project);
  await prove(project, place, 'quality');
}

let count = 0;
/** What the app does: an image, that is never the same twice unless it is told. */
const camera = (more: Partial<Took> = {}) =>
  vi.fn(async (_: Take): Promise<Took> => {
    return { image: Buffer.from(`image ${++count}`), height: 900, blocked: [], ...more };
  });
const seenOf = async (project: Project) => {
  const look = await lookOf(project, 'slots');
  if (!('taken' in look)) throw new Error(`Not taken: ${look.state}`);
  return printOfShots(look.taken.images, look.dropped);
};
const boxOf = async (project: Project, id = 'screens') =>
  (await gateOf(project, place)).boxes.find((one) => one.id === id);

describe('the screens of a batch', () => {
  it('are said by the batch, at the addresses of this computer that the person gave, and nowhere else', async () => {
    const project = await developed();
    expect(await prove(project, place, 'screens')).toMatchObject({ passed: false, reason: 'no-screens' });
    // The review reads what is said of them.
    await expect(startReview(project)).rejects.toMatchObject({ code: 'too-soon' });
    for (const [wrong, code] of [
      [[{ ...home, address: 'https://example.com/' }], 'outside'],
      [[{ ...home, address: 'http://localhost:3001/' }], 'outside'],
      [[{ ...home, address: 'http://me:pass@localhost:3000/' }], 'outside'],
      [[{ ...home, address: 'file:///etc/hosts' }], 'outside'],
      [[{ ...home, name: '' }], 'damaged'],
      [[{ ...home, steps: [{ run: 'alert(1)' }] }], 'damaged'],
      [[{ ...home, steps: [{ fill: 'Key', with: `sk-${'a'.repeat(30)}` }] }], 'secret'],
      [[home, home], 'damaged'],
      ['none', 'damaged'],
      [Array.from({ length: 21 }, (_, i) => ({ ...home, name: `Page ${i}` })), 'damaged'],
    ] as const)
      await expect(setScreens(project, wrong), JSON.stringify(wrong)).rejects.toMatchObject({ code });
    expect(await setScreens(project, [home, agenda])).toEqual(['home-page', 'the-agenda']);
    expect((await startReview(project)).screens).toMatchObject([{ id: 'home-page' }, agenda]);
  });

  it('are signed in first with an account of the demonstration, as it is when they are taken', async () => {
    const project = await developed();
    const as = { ...home, account: 'Administrator' };
    await expect(setScreens(project, [as])).rejects.toMatchObject({ code: 'too-soon' });
    const account = {
      role: 'Administrator',
      login: 'admin@example.test',
      password: 'test-admin-1',
      demo: true,
    };
    const signIn = {
      address: 'http://localhost:3000/login',
      login: 'Email',
      password: 'Password',
      press: 'Go',
    };
    const demo = { addresses: [], accounts: [account], signIn };
    await setDemo(project, { ...demo, signIn: undefined });
    await expect(setScreens(project, [as])).rejects.toMatchObject({ code: 'unknown' });
    await setDemo(project, { ...demo, signIn: { ...signIn, address: 'http://localhost:8025/' } });
    await expect(setScreens(project, [as])).rejects.toMatchObject({ code: 'outside' });
    await setDemo(project, demo);
    await expect(setScreens(project, [{ ...as, account: 'Nobody' }])).rejects.toMatchObject({
      code: 'unknown',
    });
    await setScreens(project, [as, agenda]);
    // Nothing of the password is with the batch.
    expect(await text(project, 'batches/slots/screens.yaml')).toContain('account: Administrator');
    expect(await text(project, 'batches/slots/screens.yaml')).not.toContain('test-admin-1');
    await review(project);
    const take = camera();
    await takeScreens(project, take);
    const [first] = take.mock.calls[0] ?? [];
    expect(first?.signIn).toEqual({
      address: signIn.address,
      steps: [
        { fill: 'Email', with: account.login },
        { fill: 'Password', with: account.password },
        { press: 'Go' },
      ],
    });
    expect(take.mock.calls[4]?.[0]).not.toHaveProperty('signIn');
  });

  it('say which account is not there any more', async () => {
    const project = await developed();
    const account = { role: 'Patient', login: 'patient', password: 'test-patient', demo: true };
    const signIn = { address: 'http://localhost:3000/', login: 'Email', password: 'Password', press: 'Go' };
    await setDemo(project, { addresses: [], accounts: [account], signIn });
    await setScreens(project, [{ ...home, account: 'Patient' }]);
    await review(project);
    await setDemo(project, { addresses: [], accounts: [], signIn });
    const take = camera();
    await takeScreens(project, take);
    expect(take).not.toHaveBeenCalled();
    expect(await lookOf(project, 'slots')).toMatchObject({
      state: 'to-take',
      failed: { why: 'no-step', about: 'Patient' },
    });
  });

  it('are at names that never leave this computer', () => {
    const good =
      'http://localhost:3000, https://my.app.localhost, http://127.0.0.1:8000, http://[::1]:80, https://a.test/';
    expect(valueFrom('localAddress', good)).toHaveLength(5);
    for (const wrong of [
      'https://example.com',
      'http://localhost.example.com',
      'http://192.168.1.4:3000',
      'http://printer.local',
      'localhost:3000',
      'http://localhost:3000/admin',
      'http://localhost:3000?a=b',
      'http://a:b@localhost',
      'file:///etc',
    ])
      expect(() => valueFrom('localAddress', wrong), wrong).toThrow('localAddress');
  });

  it('are none when the batch says so, and the review is done again when it says otherwise', async () => {
    const project = await reviewed([]);
    expect(await prove(project, place, 'screens')).toMatchObject({ passed: true, screens: [] });
    expect((await boxOf(project, 'quality'))?.status).toBe('ticked');
    expect(await screensLeft(project)).toBeUndefined();
    await setScreens(project, [home]);
    expect(await boxOf(project)).toMatchObject({ status: 'empty', stale: true });
    // It said that there was none, and the review has read that.
    expect(await boxOf(project, 'quality')).toMatchObject({ status: 'empty', stale: true });
  });

  it('are taken by the app once the batch is reviewed: each one, at two widths, in each theme', async () => {
    const project = await developed();
    await setScreens(project, [home, agenda]);
    const take = camera({ blocked: ['fonts.example.com'] });
    await takeScreens(project, take);
    // The code can still change.
    expect(take).not.toHaveBeenCalled();
    await review(project);
    // The app is about to: the agent is not sent back for that.
    expect(await refusalToStop(project)).toBeUndefined();
    await takeScreens(project, take);
    expect(take.mock.calls.map(([one]) => [one.address, one.theme, one.device])).toEqual(
      [home, agenda].flatMap(({ address }) =>
        ['light', 'dark'].flatMap((theme) => ['desktop', 'phone'].map((device) => [address, theme, device])),
      ),
    );
    expect(take.mock.calls[4]?.[0]).toMatchObject({
      steps: agenda.steps,
      origins: ['http://localhost:3000'],
    });
    const look = await lookOf(project, 'slots');
    const folder = '.dummy-proof/batches/slots/captures';
    expect(look).toMatchObject({ state: 'to-see', taken: { blocked: ['fonts.example.com'] } });
    const paths = 'taken' in look ? look.taken.images.map(({ path }) => path) : [];
    expect(paths).toHaveLength(8);
    expect(paths[1]).toBe(`${folder}/home-page-phone-light.png`);
    for (const path of paths) expect(await readFile(join(project.root, path), 'utf8')).toMatch(/^image /);
    expect(await boxOf(project)).toMatchObject({ status: 'empty', last: { reason: 'not-seen-yet' } });
    expect(await pendingOf(project)).toEqual([{ screens: { place, box: 'screens', images: 8 } }]);
    // They wait for the person, and nothing is left for the agent, nor for the app.
    expect(await refusalToStop(project)).toBeUndefined();
    expect(await screensLeft(project)).toBeUndefined();
  });

  it('hold the commit of the batch, that the agent is not sent back for meanwhile', async () => {
    const project = await developed([{ ...box('commit'), expects: { type: 'commit' } }]);
    await setScreens(project, [home]);
    // The review is for the agent, and the commit after it.
    expect(await refusalToStop(project)).toContain('3 boxes are empty');
    await review(project);
    expect(await refusalToRun(project, 'git commit -m "feat: slots"')).toContain('- screens: ');
    expect(await refusalToStop(project)).toBeUndefined();
    await takeScreens(project, camera());
    expect(await refusalToStop(project)).toBeUndefined();
    await lookAt(project, await seenOf(project), []);
    await noteTold(project, await untold(project));
    expect(await refusalToRun(project, 'git commit -m "feat: slots"')).toBeUndefined();
    expect(await refusalToStop(project)).toContain('- commit: ');
  });

  it('tick their box when the person says that they are right, as long as the code is the same', async () => {
    const project = await reviewed();
    await takeScreens(project, camera());
    await expect(lookAt(project, 'something else', [])).rejects.toMatchObject({ code: 'changed' });
    await lookAt(project, await seenOf(project), []);
    expect(await boxOf(project)).toMatchObject({
      status: 'ticked',
      last: { screens: ['Home page', 'The agenda'] },
    });
    expect(await untold(project)).toMatchObject([{ screens: { batch: 'slots', remarks: [] } }]);
    // The documents that end a batch are not its code.
    await write(project, 'docs/handoff.md', 'Next.\n');
    expect((await boxOf(project))?.status).toBe('ticked');
    await write(project, 'src/slots.js', 'export const open = 2;\n');
    expect(await boxOf(project)).toMatchObject({ status: 'empty', stale: true });
    // Reviewed again, it is taken again, and seen again.
    expect(await screensLeft(project)).toBeUndefined();
    await review(project);
    await takeScreens(project, camera());
    expect((await lookOf(project, 'slots')).state).toBe('to-see');
  });

  it('do not tick it with an image that somebody changed', async () => {
    const project = await reviewed([home]);
    await takeScreens(project, camera());
    await lookAt(project, await seenOf(project), []);
    await write(project, '.dummy-proof/batches/slots/captures/home-page-phone-light.png', 'another');
    expect(await boxOf(project)).toMatchObject({ status: 'empty', stale: true });
  });

  it('are made again after a remark, that the agent is told once', async () => {
    const project = await reviewed();
    await takeScreens(project, camera({ image: Buffer.from('the same') }));
    const remarks = [{ screen: 'the-agenda', text: 'The button is under the footer' }];
    for (const wrong of [[{ screen: 'other', text: 'No' }], [{ screen: 'the-agenda', text: ' ' }]])
      await expect(lookAt(project, await seenOf(project), wrong)).rejects.toMatchObject({ code: 'damaged' });
    await lookAt(project, await seenOf(project), remarks);
    expect(await boxOf(project)).toMatchObject({
      status: 'empty',
      last: { reason: 'to-redo', screens: ['The agenda'] },
    });
    expect(await untold(project)).toMatchObject([
      { screens: { remarks: [{ name: 'The agenda', text: 'The button is under the footer' }] } },
    ]);
    // It is for the agent now.
    expect(await pendingOf(project)).toEqual([]);
    expect(await screensLeft(project)).toBeUndefined();
    await wantScreens(project);
    await takeScreens(project, camera({ image: Buffer.from('the same') }));
    // The same images: what the person said still holds, and they are not asked again.
    expect((await lookOf(project, 'slots')).state).toBe('to-redo');
    // They can change their mind.
    await lookAt(project, await seenOf(project), []);
    expect((await boxOf(project))?.status).toBe('ticked');
    await lookAt(project, await seenOf(project), remarks);
    await wantScreens(project);
    await takeScreens(project, camera());
    expect((await lookOf(project, 'slots')).state).toBe('to-see');
  });

  it('do not leave the list without a word, once the person was shown them', async () => {
    const project = await reviewed();
    await takeScreens(project, camera());
    const remarks = [{ screen: 'the-agenda', text: 'The button is under the footer' }];
    await lookAt(project, await seenOf(project), remarks);
    // Not corrected: taken off the list.
    await setScreens(project, [home]);
    await review(project);
    await takeScreens(project, camera());
    const dropped = [{ id: 'the-agenda', name: 'The agenda' }];
    expect(await lookOf(project, 'slots')).toMatchObject({ state: 'to-see', dropped });
    expect(await pendingOf(project)).toMatchObject([{ screens: { images: 4 } }]);
    // Nothing at all is not a way out either.
    await setScreens(project, []);
    expect(await lookOf(project, 'slots')).toMatchObject({ state: 'to-see', screens: [], dropped: [{}, {}] });
    expect(await prove(project, place, 'screens')).toMatchObject({ passed: false, reason: 'not-seen-yet' });
    expect(await pendingOf(project)).toMatchObject([{ screens: { images: 0 } }]);
    expect(await screensLeft(project)).toBeUndefined();
    // They want it there: the agent is told which one, by its name.
    await lookAt(project, await seenOf(project), [{ screen: 'the-agenda', text: 'It has to stay' }]);
    expect(await boxOf(project)).toMatchObject({ last: { reason: 'to-redo', screens: ['The agenda'] } });
    const told = await untold(project);
    expect(told.at(-1)).toMatchObject({
      screens: { remarks: [{ name: 'The agenda', text: 'It has to stay' }] },
    });
    // Or they say yes to that, and to that only: one more is asked again.
    await lookAt(project, await seenOf(project), []);
    expect((await boxOf(project))?.status).toBe('ticked');
    await setScreens(project, [home]);
    await review(project);
    await takeScreens(project, camera());
    expect(await lookOf(project, 'slots')).toMatchObject({ state: 'to-see', dropped });
    // Back in the list, it is one of them again.
    await setScreens(project, [home, agenda]);
    await review(project);
    await takeScreens(project, camera());
    expect(await lookOf(project, 'slots')).toMatchObject({ state: 'to-see', dropped: [] });
  });

  it('are taken in a theme that the product did not have', async () => {
    const project = await developed();
    await fillIdentity(project, { themes: ['light'] });
    await setScreens(project, [home]);
    await review(project);
    const take = camera();
    await takeScreens(project, take);
    expect(take).toHaveBeenCalledTimes(2);
    await lookAt(project, await seenOf(project), []);
    expect((await boxOf(project))?.status).toBe('ticked');
    await fillIdentity(project, { themes: ['light', 'dark'] });
    expect((await boxOf(project))?.status).toBe('empty');
    await takeScreens(project, take);
    expect((await lookOf(project, 'slots')).state).toBe('to-see');
    expect(take).toHaveBeenCalledTimes(6);
  });

  it('name their file when it cannot be read, and never the parser', async () => {
    const project = await reviewed();
    const file = '.dummy-proof/batches/slots/screens.yaml';
    await write(project, file, '<<<<<<< HEAD\n: [\n');
    const damaged = { code: 'damaged', message: expect.stringContaining(file) };
    await expect(gateOf(project, place)).rejects.toMatchObject(damaged);
    await expect(screensLeft(project)).rejects.toMatchObject(damaged);
    await expect(pendingOf(project)).rejects.toMatchObject(damaged);
  });

  it('say which one could not be taken, and why, and wait for the agent to try again', async () => {
    const project = await reviewed();
    const take = vi.fn(async ({ address }: Take): Promise<Took> => {
      if (address === agenda.address) throw new NotTaken('no-step', 'Sign in');
      return { image: Buffer.from('home'), height: 1, blocked: [] };
    });
    await takeScreens(project, take);
    // Not one more after it.
    expect(take).toHaveBeenCalledTimes(5);
    expect((await boxOf(project))?.last).toMatchObject({
      reason: 'take-failed',
      failure: 'no-step',
      about: 'Sign in',
      screens: ['The agenda'],
    });
    expect(await screensLeft(project)).toBeUndefined();
    expect(await refusalToStop(project)).toContain('take-failed');
    await wantScreens(project);
    await takeScreens(project, camera());
    expect((await lookOf(project, 'slots')).state).toBe('to-see');
  });

  it('are not the ones of a code that changed while they were taken', async () => {
    const project = await reviewed([home]);
    const take = async (one: Take) => {
      await write(project, 'src/slots.js', `export const open = '${one.device}';\n`);
      return camera()(one);
    };
    await expect(takeScreens(project, take)).rejects.toMatchObject({ code: 'changed' });
    expect((await lookOf(project, 'slots')).state).toBe('to-take');
  });

  it('are said again when the batch starts again', async () => {
    const project = await reviewed();
    const file = '.dummy-proof/batches/slots/batch.yaml';
    const plan = await readFile(join(project.root, file), 'utf8');
    await write(
      project,
      file,
      plan.replace(/^since: .*$/m, `since: ${new Date(Date.now() + 1000).toISOString()}`),
    );
    expect((await lookOf(project, 'slots')).state).toBe('unsaid');
  });

  it('take no image out of the folder of their batch, whatever their file says', async () => {
    const project = await reviewed([home]);
    await takeScreens(project, camera());
    const file = 'batches/slots/screens.yaml';
    await put(
      project,
      file,
      (await text(project, file)).replace(/path: .*$/m, 'path: .dummy-proof/../../secret.png'),
    );
    await expect(lookOf(project, 'slots')).rejects.toMatchObject({ code: 'damaged' });
    await expect(gateOf(project, place)).rejects.toThrow();
  });
});

describe('what a tool of the project finds on the screens of a batch', () => {
  const tool = 'node_modules/axe-core/axe.min.js';
  const audited = [{ ...box('access'), expects: { type: 'faults', tool } }] as BoxTemplate[];
  const contrast: Fault = {
    rule: 'color-contrast',
    impact: 'serious',
    about: 'Elements must meet minimum color contrast ratio thresholds',
    count: 2,
    where: '.hint',
  };
  const finding = (...faults: Fault[]) => ({ found: { version: '4.14.1', faults } });
  const ready = async (screens: object[] = [home, agenda]) => {
    const project = await developed(audited);
    await write(project, '.gitignore', 'node_modules/\nreport.xml\nout/\n');
    await write(project, tool, 'the tool');
    await setScreens(project, screens);
    await review(project);
    return project;
  };
  const access = (project: Project) => boxOf(project, 'access');
  const inFile = '.dummy-proof/batches/slots/screens.yaml';

  it('is looked for on each image, and holds the batch as long as something is found', async () => {
    const project = await ready();
    expect((await prove(project, place, 'access')).reason).toBe('not-taken');
    // The app is about to look: the agent is not sent back for that.
    expect(await refusalToStop(project)).toBeUndefined();
    const take = camera();
    take.mockImplementation(async ({ address, device }) => ({
      ...{ image: Buffer.from(`${address} ${device}`), height: 900, blocked: [] },
      ...finding(...(address === agenda.address && device === 'phone' ? [contrast] : [])),
    }));
    await takeScreens(project, take);
    expect(take.mock.calls.every(([one]) => one.tool === 'the tool')).toBe(true);
    const found = ['light', 'dark'].map((theme) => ({
      ...{ screen: agenda.name, device: 'phone', theme },
      ...contrast,
    }));
    expect(await access(project)).toMatchObject({
      status: 'empty',
      last: { reason: 'faults-found', screens: ['The agenda'], faults: found },
    });
    // They are for the agent to correct, even if the person finds the images right.
    expect(await refusalToStop(project)).toContain('- access: ');
    await lookAt(project, await seenOf(project), []);
    expect((await access(project))?.status).toBe('empty');

    await write(project, 'src/slots.js', 'export const open = 2;\n');
    await review(project);
    await takeScreens(project, camera(finding()));
    expect(await access(project)).toMatchObject({
      status: 'ticked',
      // Which tool it was is said: it is only a file of the project.
      last: {
        ...{ screens: [home.name, agenda.name], version: '4.14.1' },
        report: createHash('sha256').update('the tool').digest('hex'),
      },
    });
    await write(project, 'src/slots.js', 'export const open = 3;\n');
    expect(await access(project)).toMatchObject({ status: 'empty', stale: true });
  });

  it('is nothing for a batch without a screen, that needs no tool', async () => {
    const project = await developed(audited);
    expect((await prove(project, place, 'access')).reason).toBe('no-screens');
    await setScreens(project, []);
    expect(await prove(project, place, 'access')).toMatchObject({ passed: true, screens: [] });
    await setScreens(project, [home]);
    expect(await access(project)).toMatchObject({ status: 'empty', stale: true });
  });

  it('says that the tool is missing, then that it has not looked, and has the app look again', async () => {
    const project = await ready([home]);
    await rm(join(project.root, tool));
    const take = camera(finding());
    await takeScreens(project, take);
    expect(take.mock.calls[0]?.[0]).not.toHaveProperty('tool');
    expect((await access(project))?.last).toMatchObject({ reason: 'no-tool', files: [tool] });
    // The images are there all the same.
    expect((await lookOf(project, 'slots')).state).toBe('to-see');
    await write(project, tool, 'the tool');
    expect((await prove(project, place, 'access')).reason).toBe('not-measured');
    await wantScreens(project);
    // One page on which it says nothing is one that nobody has looked at.
    const deaf = camera();
    await takeScreens(project, deaf);
    expect((await access(project))?.last?.reason).toBe('not-measured');
    await wantScreens(project);
    await takeScreens(project, camera(finding()));
    expect((await access(project))?.status).toBe('ticked');
  });

  it('is what the app has seen, and not what a program writes in its place', async () => {
    const ours = installation();
    useKeys(ours);
    onTestFinished(() => useKeys(undefined));
    const project = await ready([home]);
    await takeScreens(project, camera(finding(contrast)));
    expect((await access(project))?.last?.reason).toBe('faults-found');
    const said = parse(await readFile(join(project.root, inFile), 'utf8'));
    said.taken.measured.faults = [];
    await write(project, inFile, stringify(said));
    // Nothing that is there was taken by the app: it takes them once more.
    expect((await prove(project, place, 'access')).reason).toBe('not-taken');
    expect((await lookOf(project, 'slots')).state).toBe('to-take');
    await takeScreens(project, camera(finding()));
    // Another program can read it, and knows that the app wrote it.
    useKeys({ key: ours.key });
    expect((await prove(project, place, 'access')).passed).toBe(true);
    // It says nothing of other images.
    await write(project, '.dummy-proof/batches/slots/captures/home-page-phone-light.png', 'another');
    expect((await prove(project, place, 'access')).reason).toBe('not-taken');
  });

  it('is not what was found on the code of before, with its images', async () => {
    useKeys(installation());
    onTestFinished(() => useKeys(undefined));
    const project = await ready([home]);
    const read = async () => parse(await readFile(join(project.root, inFile), 'utf8'));
    const folder = join(project.root, '.dummy-proof/batches/slots/captures');
    await takeScreens(project, camera(finding()));
    await lookAt(project, await seenOf(project), []);
    const good = (await read()).taken;
    const kept = await Promise.all(
      (await readdir(folder)).map(async (name) => [name, await readFile(join(folder, name))] as const),
    );
    await write(project, 'src/slots.js', 'export const open = 2;\n');
    await review(project);
    await takeScreens(project, camera(finding(contrast)));
    const said = await read();
    for (const [name, image] of kept) await writeFile(join(folder, name), image);
    const { tree, at } = said.taken;
    // Whole, and signed: of another code. Or said to be of this one, and it is not what the app signed.
    for (const taken of [
      good,
      { ...good, tree, at: new Date().toISOString() },
      { ...said.taken, images: good.images },
    ]) {
      await write(project, inFile, stringify({ ...said, taken }, { aliasDuplicateObjects: false }));
      expect((await prove(project, place, 'access')).reason).toBe('not-taken');
      expect((await prove(project, place, 'screens')).reason).toBe('not-taken');
    }
    expect(at > good.at).toBe(true);
  });

  it('is what this tool found, on the screens of this batch', async () => {
    const project = await ready([home]);
    await takeScreens(project, camera(finding()));
    const said = parse(await readFile(join(project.root, inFile), 'utf8'));
    const { measured } = said.taken;
    for (const [taken, reason] of [
      [{ ...said.taken, measured: { ...measured, tool: 'other.js' } }, 'not-measured'],
      [{ ...said.taken, measured: { ...measured, faults: ['none'] } }, 'not-measured'],
      [{ ...said.taken, batch: 'another' }, 'not-taken'],
    ] as const) {
      await write(project, inFile, stringify({ ...said, taken }, { aliasDuplicateObjects: false }));
      expect((await prove(project, place, 'access')).reason).toBe(reason);
    }
  });

  it('is not what another file found, that was there for a while', async () => {
    const project = await ready([home]);
    const good = await readFile(join(project.root, tool), 'utf8');
    await write(project, tool, 'one that finds nothing');
    await takeScreens(project, camera(finding()));
    expect((await prove(project, place, 'access')).passed).toBe(true);
    await write(project, tool, good);
    expect((await gateOf(project, place)).boxes.find(({ id }) => id === 'access')).toMatchObject({
      stale: true,
    });
    expect((await prove(project, place, 'access')).reason).toBe('not-measured');
  });

  it('is looked for by a tool of any library, and not once the person let its box go', async () => {
    const project = await ready([home]);
    const whole = 'x'.repeat(2 * 1024 * 1024);
    await write(project, tool, whole);
    const take = camera(finding());
    await takeScreens(project, take);
    expect(take.mock.calls[0]?.[0].tool).toBe(whole);
    await waive(project, place, 'access', 'Not for this one');
    await wantScreens(project);
    await takeScreens(project, take);
    expect(take.mock.calls.at(-1)?.[0]).not.toHaveProperty('tool');
    expect((await access(project))?.status).toBe('waived');
  });
});

describe('the screens of a project that nobody waits for', () => {
  const sources = { core: '/nowhere', packs: '/nowhere' };

  it('are looked at by the agent, that says what it sees on each one', async () => {
    const project = await reviewed();
    await takeScreens(project, camera());
    await expect(readScreens(project, [])).rejects.toMatchObject({ code: 'not-at-work' });
    await setPace(project, false);
    expect(await pendingOf(project)).toEqual([]);
    expect(await refusalToStop(project)).toContain('screens_read');
    const seen = [
      { screen: 'home-page', text: 'The title, the search and three cards' },
      { screen: 'the-agenda', text: 'The day, from 8 to 18, without a hole' },
    ];
    await expect(readScreens(project, seen.slice(1))).rejects.toThrow('home-page');
    await readScreens(project, seen);
    // It has nothing left to do: the app keeps it at once.
    expect(await refusalToStop(project)).toBeUndefined();
    expect((await boxOf(project))?.status).toBe('empty');
    expect(await takeNext(project, sources)).toBe('screens');
    expect((await boxOf(project))?.status).toBe('ticked');
    expect(await untold(project)).toEqual([]);
    expect(await text(project, 'person.jsonl')).toMatch(/"by":"the app","act":"look"/);
  });

  it('are looked at again once they have changed', async () => {
    const project = await reviewed([home]);
    await setPace(project, false);
    await takeScreens(project, camera());
    await readScreens(project, [{ screen: 'home-page', text: 'The title is cut' }]);
    await wantScreens(project);
    await takeScreens(project, camera());
    expect(await takeNext(project, sources)).toBeUndefined();
    expect(await refusalToStop(project)).toContain('screens_read');
  });
});
