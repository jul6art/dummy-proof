import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  besideOf,
  choiceAt,
  gateOf,
  hasTalked,
  modelsAt,
  modelsIn,
  note,
  noteAgent,
  noteModel,
  otherAgentIn,
  type Project,
  readState,
  startBatch,
} from '@dummy-proof/engine';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { box, put, start, text } from './helpers/project.ts';

const nothing = { session: {}, stages: {}, roles: {} };

/** A project whose batch is at work. */
async function developing(): Promise<Project> {
  const project = await start();
  const state = { ...(await readState(project)), stage: 4, batches: [{ id: '0001-slots', status: 'todo' }] };
  await put(project, 'stages/4.yaml', await text(project, 'stages/0.yaml'));
  await put(project, 'state.json', JSON.stringify(state));
  await mkdir(join(project.root, '.dummy-proof/batches/0001-slots'), { recursive: true });
  await put(project, 'batches/0001-slots/batch.yaml', 'record: docs/adr/0001-slots.md\ntests: []\n');
  await startBatch(project, '0001-slots', [box('ready')]);
  return project;
}

describe('the models that the person chose', () => {
  it('are kept as they are, and what is not one of them is not chosen', () => {
    const chosen = {
      session: { model: 'opus', effort: 'high' },
      stages: { 0: { model: 'fable' }, 7: { effort: 'low' } },
      roles: { tester: { model: 'haiku', effort: 'low' }, quality: { effort: 'max' } },
    };
    expect(modelsIn(chosen)).toEqual(chosen);
    const others = { session: { model: 'gpt-6.2-sol', effort: 'ultra' }, stages: {}, roles: {} };
    expect(modelsIn(others)).toEqual(others);
    for (const wrong of [
      undefined,
      null,
      'opus',
      [],
      { session: 'opus', stages: 'fable', roles: ['tester'] },
    ])
      expect(modelsIn(wrong)).toEqual(nothing);
    expect(
      modelsIn({
        session: { model: 'claude-opus-5-6', effort: 'high; rm', other: 1 },
        stages: {
          1: { model: 'sonnet', effort: 'loud' },
          2: { model: 'gpt' },
          8: { model: 'opus' },
          '-1': { model: 'opus' },
        },
        roles: {
          tester: { model: 'gpt' },
          stranger: { model: 'opus' },
          builder: { model: 'sonnet', effort: 3 },
        },
      }),
    ).toEqual({
      session: {},
      stages: { 1: { model: 'sonnet' } },
      roles: { builder: { model: 'sonnet' } },
    });
  });

  it('are the ones of the stage before the ones of the project, one by one', () => {
    const chosen = modelsIn({
      session: { model: 'opus', effort: 'high' },
      stages: { 0: { model: 'fable' }, 1: { effort: 'max' }, 2: { model: 'haiku', effort: 'low' } },
    });
    expect([0, 1, 2, 3].map((stage) => choiceAt(chosen, stage))).toEqual([
      { model: 'fable', effort: 'high' },
      { model: 'opus', effort: 'max' },
      { model: 'haiku', effort: 'low' },
      { model: 'opus', effort: 'high' },
    ]);
    // Its stage cannot be read: it starts with what is for the whole project.
    expect(choiceAt(chosen, undefined)).toEqual({ model: 'opus', effort: 'high' });
    expect(choiceAt(modelsIn(undefined), 0)).toEqual({});
  });

  it('are the ones of the project, and none without the app or when the file is damaged', async () => {
    const file = join(await mkdtemp(join(tmpdir(), 'models-')), 'models.json');
    const [mine, other] = [
      { session: { model: 'fable' }, stages: {}, roles: {} },
      { session: { effort: 'low' }, stages: { 3: { model: 'opus' } }, roles: {} },
    ];
    await writeFile(file, JSON.stringify({ '/work/mine': mine, '/work/other': other }));
    expect(await modelsAt(file, { root: '/work/mine' })).toEqual(mine);
    expect(await modelsAt(file, { root: '/work/other' })).toEqual(other);
    // Kept before the stages had their own.
    await writeFile(file, JSON.stringify({ '/work/mine': { session: { model: 'fable' }, roles: {} } }));
    expect(await modelsAt(file, { root: '/work/mine' })).toEqual(mine);
    for (const root of ['/work/new', 'constructor', '__proto__'])
      expect(await modelsAt(file, { root }), root).toEqual(nothing);
    expect(await modelsAt(undefined, { root: '/work/mine' })).toEqual(nothing);
    await writeFile(file, '{ "/work/mine": ');
    expect(await modelsAt(file, { root: '/work/mine' })).toEqual(nothing);
  });
});

describe('what worked on a batch', () => {
  const sheet = async (project: Project) =>
    parse(await text(project, 'batches/0001-slots/batch.yaml')) as Record<string, unknown>;

  it('is written in its file as the agent says it, once each, and the gate stays the same', async () => {
    const project = await developing();
    const before = await gateOf(project, { batch: '0001-slots' });
    await noteModel(project, 'session', { model: 'claude-opus-5-6', effort: 'medium' });
    await noteModel(project, 'quality', { model: 'claude-haiku-5-5' });
    await noteModel(project, 'session', { model: 'claude-opus-5-6', effort: 'medium' });
    await noteModel(project, 'session', { model: 'claude-opus-5-6[1m]', effort: 'high' });
    // Not said, or not a name: nothing is made up.
    for (const model of [undefined, '', 'two words', 7, 'x'.repeat(200)])
      await noteModel(project, 'quality', { model });
    expect((await sheet(project)).models).toEqual({
      session: [
        { model: 'claude-opus-5-6', effort: 'medium' },
        { model: 'claude-opus-5-6[1m]', effort: 'high' },
      ],
      quality: [{ model: 'claude-haiku-5-5' }],
    });
    expect(await gateOf(project, { batch: '0001-slots' })).toEqual(before);
  });

  it('is with the agent that made the batch, when it is not the usual one', async () => {
    const project = await developing();
    await noteAgent(project, 'codex');
    await noteModel(project, 'session', { model: 'gpt-6.2-sol' });
    await noteAgent(project, 'codex');
    expect(await sheet(project)).toMatchObject({
      agent: 'codex',
      work: 'in-series',
      models: { session: [{ model: 'gpt-6.2-sol' }] },
    });
    for (const agent of ['gemini', 7, undefined]) expect(otherAgentIn(agent)).toBeUndefined();
  });

  it('is written nowhere when no batch is at work', async () => {
    const project = await start();
    const before = await text(project, 'stages/0.yaml');
    await noteModel(project, 'session', { model: 'claude-opus-5-6' });
    expect(await text(project, 'stages/0.yaml')).toBe(before);
  });
});

it('knows what goes on beside the agent, that would be lost with its session', async () => {
  const project = await start();
  expect(await besideOf(project)).toBe(0);
  await note(project, 'SubagentStart', { agent: 'dummy-proof:quality' });
  await note(project, 'SubagentStart');
  expect(await besideOf(project)).toBe(2);
  await note(project, 'SubagentStop');
  expect(await besideOf(project)).toBe(1);
  // The end of a turn says all that goes on: an agent, and a program that the plugin did not see start.
  await note(project, 'Stop', { running: 2 });
  expect(await besideOf(project)).toBe(2);
  await note(project, 'SubagentStop');
  expect(await besideOf(project)).toBe(1);
  // An agent that does not say it has the ones that were seen.
  await note(project, 'Stop');
  expect(await besideOf(project)).toBe(1);
  await note(project, 'Stop', { running: 0 });
  await note(project, 'SubagentStop');
  expect(await besideOf(project)).toBe(0);
  await note(project, 'SubagentStart');
  // Another session: what the one before did is over.
  await note(project, 'start');
  expect(await besideOf(project)).toBe(0);
});

it('does not take the end of an agent of the agent itself for the end of one that works', async () => {
  const project = await start();
  await note(project, 'SubagentStart', { agent: 'dummy-proof:quality', id: 'a-1' });
  // It has its own, that it says nothing of before: to propose the next message, once a turn is over.
  await note(project, 'SubagentStop', { agent: '', id: 'b-1' });
  expect(await besideOf(project)).toBe(1);
  await note(project, 'Stop', { running: 1 });
  await note(project, 'SubagentStop', { agent: '', id: 'b-2' });
  expect(await besideOf(project)).toBe(1);
  await note(project, 'SubagentStop', { agent: 'dummy-proof:quality', id: 'a-1' });
  expect(await besideOf(project)).toBe(0);
  // Woken up, it works again, under the same name.
  await note(project, 'SubagentStart', { agent: 'dummy-proof:quality', id: 'a-1' });
  expect(await besideOf(project)).toBe(1);
  await note(project, 'SubagentStop', { agent: 'dummy-proof:quality', id: 'a-1' });
  await note(project, 'SubagentStop', { agent: 'dummy-proof:quality', id: 'a-1' });
  expect(await besideOf(project)).toBe(0);
  // Nobody told the end of one, and the turn ended with none: the next time, it is one that works.
  await note(project, 'SubagentStart', { agent: 'dummy-proof:quality', id: 'a-2' });
  await note(project, 'Stop', { running: 0 });
  await note(project, 'SubagentStart', { agent: 'dummy-proof:quality', id: 'a-2' });
  expect(await besideOf(project)).toBe(1);
});

it('knows whether there is a conversation to go on with', async () => {
  const project = await start();
  await note(project, 'UserPromptSubmit');
  await note(project, 'start');
  await note(project, 'SessionStart', { source: 'startup' });
  expect(await hasTalked(project)).toBe(false);
  await note(project, 'UserPromptSubmit');
  await note(project, 'Stop');
  expect(await hasTalked(project)).toBe(true);
  // The one that goes on with it has said nothing yet, and it is there.
  await note(project, 'start');
  expect(await hasTalked(project)).toBe(false);
  await note(project, 'SessionStart', { source: 'resume' });
  expect(await hasTalked(project)).toBe(true);
});
