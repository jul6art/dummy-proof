// The go-live is for who wants it: the person passes it, as late as in the middle of it.
import { fileURLToPath } from 'node:url';
import {
  advance,
  ask,
  gateOf,
  identityOf,
  isFree,
  isToAskOnline,
  type Project,
  pendingOf,
  prove,
  type Question,
  readPack,
  readState,
  useKeys,
} from '@dummy-proof/engine';
import {
  fillIdentity,
  isLeftToThem,
  rule,
  settleOnline,
  sign,
  signBox,
  skipOnline,
  startPace,
  takeNext,
} from '@dummy-proof/engine/person';
import { expect, it, onTestFinished } from 'vitest';
import { installation } from './helpers/keys.ts';
import { box, start } from './helpers/project.ts';

const sources = { core: fileURLToPath(new URL('../../pack-core', import.meta.url)), packs: '/nowhere' };
const { stages } = await readPack(sources.core);
const goLive = { stage: 6 };

/** A project whose stage at work is this one, opened by the app. Its own boxes are the ones of the pack that comes with it. */
async function at(stage: number): Promise<Project> {
  useKeys(installation());
  onTestFinished(() => useKeys(undefined));
  const project = await start('repository', [box('one')]);
  for (let now = 0; now < stage; now++) await on(project);
  return project;
}
async function on(project: Project): Promise<void> {
  const { stage } = await readState(project);
  await prove(project, { stage }, 'one');
  await sign(project, (await gateOf(project, { stage })).print);
  const its = (stages[stage + 1] ?? []).filter(({ when }) => when?.goesOnline !== 'no');
  await advance(project, stage + 1 === goLive.stage ? its : [box('one')]);
}
const idsOf = async (project: Project) => (await gateOf(project, goLive)).boxes.map(({ id }) => id);
const online: Question = {
  text: 'Do we put it online together now?',
  options: ['yes', 'no'],
  recommended: 'yes',
  why: 'It is a site',
  field: 'goesOnline',
};

it('is passed by the person in the middle of it, and the sheet says so', async () => {
  const project = await at(6);
  await prove(project, goLive, 'workarounds-looked-up');
  expect((await gateOf(project, goLive)).missing).toContain('server');
  await skipOnline(project, sources);
  const gate = await gateOf(project, goLive);
  expect(gate).toMatchObject({
    open: true,
    missing: [],
    boxes: [{ id: 'nothing-online', status: 'ticked' }],
  });
  expect((await identityOf(project)).values.goesOnline).toBe('no');
  expect((await readState(project)).status).toBe('gate-ready');
  // Their signature takes it as it is, and nothing else is asked.
  await sign(project, gate.print);
  await advance(project, [box('one')]);
  expect((await readState(project)).stage).toBe(7);
});

it('is passed once: asked for again, nothing changes', async () => {
  const project = await at(6);
  await skipOnline(project, sources);
  const { print } = await gateOf(project, goLive);
  await skipOnline(project, sources);
  expect(await settleOnline(project, sources)).toBe(false);
  expect((await gateOf(project, goLive)).print).toBe(print);
});

it('is passed by the word of the sheet, whoever wrote it there', async () => {
  const project = await at(6);
  expect(await settleOnline(project, sources)).toBe(false);
  expect(await idsOf(project)).toContain('deployment');
  await fillIdentity(project, { goesOnline: 'no' });
  expect(await settleOnline(project, sources)).toBe(true);
  expect(await idsOf(project)).toEqual(['nothing-online']);
});

it('has nothing to pass before it is at work, nor after', async () => {
  const project = await at(5);
  await expect(skipOnline(project, sources)).rejects.toMatchObject({ code: 'not-at-work' });
  expect((await identityOf(project)).values.goesOnline).toBeUndefined();
  await fillIdentity(project, { goesOnline: 'no' });
  expect(await settleOnline(project, sources)).toBe(false);
  expect((await readState(project)).stage).toBe(5);
});

it('waits for their answer, even in a project that goes on without them', async () => {
  const project = await at(6);
  await startPace(project);
  expect(await isFree(project.root)).toBe(true);
  const [id = ''] = await ask(project, [online]);
  expect(await isLeftToThem(project, online)).toBe(true);
  // The kind of question that the app does answer.
  expect(await isLeftToThem(project, { ...online, field: 'domain' })).toBe(false);
  expect(await takeNext(project, sources)).toBeUndefined();
  expect(await pendingOf(project)).toContainEqual(expect.objectContaining({ id }));
  await rule(project, [{ id, answer: 'no' }]);
  expect(await settleOnline(project, sources)).toBe(true);
  expect((await gateOf(project, goLive)).open).toBe(true);
});

it('goes on as before for the ones who say yes', async () => {
  const project = await at(5);
  // Said long before, it is asked once more: by then, they know what it takes.
  await rule(project, [{ id: (await ask(project, [online]))[0] ?? '', answer: 'yes' }]);
  expect(await isToAskOnline(project)).toBe(false);
  await on(project);
  expect(await isToAskOnline(project)).toBe(true);
  const [id = ''] = await ask(project, [online]);
  await rule(project, [{ id, answer: 'yes' }]);
  expect(await isToAskOnline(project)).toBe(false);
  expect(await settleOnline(project, sources)).toBe(false);
  expect(await idsOf(project)).toContain('deployment');
  await expect(signBox(project, goLive, 'after-deployment', '')).rejects.toThrow();
});
