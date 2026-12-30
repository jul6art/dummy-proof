import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ask, awaySince, createProject, note, type Project } from '@dummy-proof/engine';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ChannelChosen } from '../electron/api.ts';
import { awayText, checkChannel, Phones } from '../electron/away.ts';
import { type Say, Workspaces } from '../electron/workspaces.ts';
import { patience } from './patience.ts';

const core = fileURLToPath(new URL('../../pack-core', import.meta.url));
const soon = { timeout: 10_000 * patience, interval: 50 };
const label = { en: 'The brief', fr: 'Le brief' };
const question = (text: string) => ({
  text,
  options: ['Yes', 'No'],
  recommended: 'Yes',
  why: 'Nobody said it',
});

let work: string;
let root: string;
let project: Project;
let workspaces: Workspaces;
let said: string;

/** A pack with a channel that writes down what it is given, and nothing more. */
function packed(exitCode = 0): { packs: string; chosen: ChannelChosen } {
  const packs = mkdtempSync(join(work, 'pack-'));
  cpSync(core, packs, { recursive: true });
  const code = `require('node:fs').appendFileSync(${JSON.stringify(said)}, JSON.stringify(process.argv.slice(1)) + '\\n'); process.exitCode = ${exitCode}`;
  const command = [process.execPath, '-e', code, '--', '{project}', '{text}'];
  const channels = { phone: { label: { en: 'Phone', fr: 'Téléphone' }, command } };
  writeFileSync(join(packs, 'channels.yaml'), JSON.stringify({ channels }));
  return { packs, chosen: { id: 'phone', command } };
}
function open(packs = core): void {
  workspaces?.leave(root);
  workspaces = new Workspaces(
    join(work, 'agreements.json'),
    { core: packs, packs: join(work, 'packs') },
    () => {},
  );
  workspaces.phones = new Phones(join(work, 'channels.json'));
}
const sent = (): unknown[] =>
  existsSync(said)
    ? readFileSync(said, 'utf8')
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line))
    : [];
const settled = () => new Promise((done) => setTimeout(done, 400));

beforeEach(async () => {
  work = realpathSync.native(mkdtempSync(join(tmpdir(), 'away-')));
  root = join(work, 'clinic');
  said = join(work, 'said.txt');
  mkdirSync(root);
  const expects = { type: 'file' as const, path: 'docs/history.md' };
  project = await createProject(root, {
    documents: 'repository',
    checklist: [{ id: 'brief', label, expects }],
  });
  open();
});
afterEach(() => {
  workspaces.leave(root);
  // Windows keeps a folder as long as a program works in it.
  rmSync(work, { recursive: true, force: true, maxRetries: 20 });
});

it(
  'tells the person once that something waits: the name of the project and one sentence, nothing of the question',
  soon,
  async () => {
    const { packs, chosen } = packed();
    open(packs);
    expect(await workspaces.away(root)).toEqual({
      channels: [{ ...chosen, label: { en: 'Phone', fr: 'Téléphone' } }],
      sample: {
        en: 'The agent is waiting for an answer: 2 questions in the queue.',
        fr: expect.stringContaining('2 questions'),
      },
    });
    expect(await workspaces.stepAway(root, chosen)).toBe('kept');
    expect(await workspaces.away(root)).toMatchObject({
      since: expect.stringMatching(/^2/),
      channel: 'phone',
    });
    await ask(project, [question('Is the clinic open on Sunday?'), question('Who can cancel?')]);
    await vi.waitFor(() => expect(sent()).toHaveLength(1), soon);
    expect(sent()).toEqual([['clinic', 'The agent is waiting for an answer: 2 questions in the queue.']]);
    // Something waits already: one more is no news.
    await ask(project, [question('And on Monday?')]);
    await settled();
    expect(sent()).toHaveLength(1);

    expect(await workspaces.comeBack(root)).toMatchObject({ asked: 3, done: [], proven: 0 });
    expect(await awaySince(project)).toBeUndefined();
    expect((await workspaces.away(root)).channel).toBe('phone');
    // They know what waits when they leave again.
    await workspaces.stepAway(root, chosen);
    await ask(project, [question('And on Tuesday?')]);
    await settled();
    expect(sent()).toHaveLength(1);
  },
);

it('tells it in the language of the app, and says when it did not leave', soon, async () => {
  const { packs, chosen } = packed(3);
  open(packs);
  workspaces.language = () => 'fr';
  await workspaces.stepAway(root, chosen);
  await ask(project, [question('Is the clinic open on Sunday?')]);
  await vi.waitFor(async () => expect(await workspaces.away(root)).toMatchObject({ hasFailed: true }), soon);
  expect(sent()).toEqual([['clinic', "L'agent attend une réponse : 1 question dans la file."]]);
  await workspaces.comeBack(root);
  expect((await workspaces.away(root)).hasFailed).toBeUndefined();
  expect([awayText('en', 1), awayText('en', 0), awayText('fr', 2), awayText('fr', 0)]).toEqual([
    'The agent is waiting for an answer: 1 question in the queue.',
    'The agent is waiting for you.',
    "L'agent attend une réponse : 2 questions dans la file.",
    "L'agent vous attend.",
  ]);
});

it('works without a channel, and nothing leaves', soon, async () => {
  expect((await workspaces.away(root)).channels).toEqual([]);
  expect(await workspaces.stepAway(root)).toBe('kept');
  await ask(project, [question('Is the clinic open on Sunday?')]);
  await settled();
  expect(await workspaces.away(root)).toMatchObject({ since: expect.any(String), channels: [] });
  expect(sent()).toEqual([]);
  expect(await workspaces.comeBack(root)).toMatchObject({ asked: 1 });
});

it('runs only the command that they read when they chose it', soon, async () => {
  const { packs, chosen } = packed();
  open(packs);
  const other = { ...chosen, command: [...chosen.command, '--all'] };
  expect(await workspaces.stepAway(root, other)).toBe('changed');
  expect(await awaySince(project)).toBeUndefined();
  await workspaces.stepAway(root, chosen);
  // The pack is another one since.
  const changed = readFileSync(join(packs, 'channels.yaml'), 'utf8').replace('"{text}"', '"{text}","more"');
  writeFileSync(join(packs, 'channels.yaml'), changed);
  expect(await workspaces.away(root)).toMatchObject({ isGone: true });
  expect((await workspaces.away(root)).channel).toBeUndefined();
  await ask(project, [question('Is the clinic open on Sunday?')]);
  await settled();
  expect(sent()).toEqual([]);
  // A project that is taken off the list takes its choice with it.
  const phones = new Phones(join(work, 'channels.json'));
  phones.choose(root, undefined);
  expect(phones.of(root)).toBeUndefined();
  for (const wrong of [undefined, {}, { id: 'phone' }, { ...chosen, more: 1 }, { id: 'phone', command: [3] }])
    expect(() => checkChannel(wrong)).toThrow('Not a channel');
  expect(checkChannel(chosen)).toEqual(chosen);
});

it('leaves the agent alone when the project has no batch that waits', soon, async () => {
  const say = vi.fn<Say>(() => true);
  workspaces.say = say;
  await note(project, 'SessionStart', { source: 'startup' });
  await note(project, 'UserPromptSubmit');
  await ask(project, [question('Is the clinic open on Sunday?')]);
  await note(project, 'Stop');
  await workspaces.stepAway(root);
  expect(say).not.toHaveBeenCalled();
});
