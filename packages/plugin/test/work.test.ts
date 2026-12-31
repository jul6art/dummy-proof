// The same batch, by an agent that starts others and by one that plays each role: the boxes and their proofs are the same.
import { execFileSync } from 'node:child_process';
import { appendFile, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { besideOf, finishBatch, type Project, planBatches, startBatch } from '@dummy-proof/engine';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { agreeTo, box, folder, goTo, node, play, read, start, write } from './session.ts';

type Way = 'sub-agents' | 'in-series';
const tool = 'mcp__plugin_dummy-proof_state__';
const batch = '0001-slots';

async function atWork(way: Way): Promise<Project> {
  const project = await start();
  execFileSync('git', ['init', '-q'], { cwd: project.root });
  await goTo(project, 4);
  await appendFile(join(project.root, '.dummy-proof/project.yaml'), `work: ${way}\n`);
  await planBatches(project, [{ id: batch, adr: 'docs/adr/0001-slots.md', tests: ['test/slots.test.js'] }]);
  await startBatch(project, batch, [
    box('code', { type: 'file', path: 'src/slots.js' }),
    box('quality', { type: 'review' }),
  ]);
  return project;
}

/** Goes through the batch, with the one who reviews in this way of working. */
async function goThrough(way: Way) {
  const project = await atWork(way);
  const path = join(project.root, 'src/slots.js');
  const code = { use: 'Write', input: { file_path: path, content: 'export {};\n' } };
  const reviewer =
    way === 'sub-agents' ? { about: { agent_type: 'dummy-proof:quality', agent_id: 'a-1' } } : {};
  const asked = (name: string) => ({ use: `${tool}${name}`, input: {}, ...reviewer });
  await write(project, 'src/slots.js', 'export {};\n');
  const said = await play(project.root, [
    code,
    { use: 'Agent', input: { subagent_type: 'dummy-proof:quality', prompt: 'Review' } },
    asked('review_start'),
    { call: 'review_start' },
    code,
    asked('review_end'),
    { call: 'review_end' },
    code,
    { call: 'prove', input: { box: 'code' } },
    { call: 'prove', input: { box: 'quality' } },
    { call: 'state' },
  ]);
  const { gate, work } = read(said[10]).value as { gate: object; work: object };
  const refused = said.map((one) => /refused/.test(one));
  return { said, refused, gate, work, review: read(said[3]).value as Record<string, unknown> };
}

it('goes through the same boxes in both ways, and has one who writes and one who reads in each', async () => {
  const [others, alone] = await Promise.all([goThrough('sub-agents'), goThrough('in-series')]);
  expect(alone.gate).toEqual(others.gate);
  expect(alone.gate).toMatchObject({
    boxes: [
      { id: 'code', status: 'ticked' },
      { id: 'quality', status: 'ticked' },
    ],
  });
  expect(others.refused.flatMap((is, i) => (is ? [i] : []))).toEqual([]);
  // To start another agent, and to write while it reviews.
  expect(alone.refused.flatMap((is, i) => (is ? [i] : []))).toEqual([1, 4]);
  expect(alone.said[1]).toContain('works in series');
  expect(alone.work).toEqual({ way: 'in-series', how: expect.stringContaining('review_start') });
  expect(others.work).toEqual({ way: 'sub-agents', how: expect.stringContaining('dummy-proof:quality') });
  // The one who plays the role has it as the agent has it, without what is for the program that starts this one.
  expect(alone.review.role).toMatch(/^You developed this batch.*You review one batch of a project/s);
  expect(alone.review.role).not.toContain('background: true');
  // Nor what is for that one alone: it did write the batch, the review has started, and it goes on after it.
  for (const words of ['You did not write it', 'Call `review_start`', '## Your answer'])
    expect(alone.review.role).not.toContain(words);
  expect(alone.review.role).toContain('1. This gives the batch');
  expect(others.review.role).toBeUndefined();
});

it('is told how the work goes when the session starts', async () => {
  for (const [way, words] of [
    ['in-series', 'you start no other agent'],
    ['sub-agents', 'start the agent "dummy-proof:quality"'],
  ] as const) {
    const project = await atWork(way);
    expect(
      (await play(project.root, [{ event: 'SessionStart', with: { source: 'startup' } }])).join('\n'),
      way,
    ).toContain(words);
  }
});

it('says which file cannot be read, and not only that something failed', async () => {
  const written = { use: 'Write', input: { file_path: 'src/slots.js', content: 'export {};\n' } };
  for (const [way, isRefused] of [
    ['in-series', true],
    ['sub-agents', false],
  ] as const) {
    const project = await atWork(way);
    await write(project, 'src/slots.js', 'export {};\n');
    await write(project, `.dummy-proof/batches/${batch}/findings.yaml`, '<<<<<<< HEAD\nfindings: []\n');
    const [said = ''] = await play(project.root, [
      { ...written, input: { ...written.input, file_path: join(project.root, 'src/slots.js') } },
    ]);
    // With another agent, nothing of the work depends on where the review is.
    expect(said.startsWith('refused'), `${way}: ${said}`).toBe(isRefused);
    if (isRefused) expect(said).toContain(`batches/${batch}/findings.yaml`);
    expect(said).not.toContain('blocking because');
  }
});

it('asks why a test went away as soon as it knows, and gives the reasons to who reviews', async () => {
  const project = await start();
  execFileSync('git', ['init', '-q'], { cwd: project.root });
  await goTo(project, 4);
  await appendFile(join(project.root, '.dummy-proof/project.yaml'), 'work: in-series\n');
  const code = `const all = require('node:fs').readFileSync('names.txt', 'utf8').split(',');
    const cases = all.map((name) => '<testcase name="' + name + '" classname="tests/a.js"/>');
    require('node:fs').writeFileSync('report.xml', '<testsuites name="all">' + cases.join('') + '</testsuites>');`;
  const command = [node, '-e', code];
  const env = await agreeTo(project, command);
  const boxes = [
    box('full-suite', { type: 'tests', command, report: 'report.xml', atLeast: 'last-batch' }),
    box('quality', { type: 'review' }),
  ];
  const ids = ['0001-slots', '0002-notes'];
  await planBatches(
    project,
    ids.map((id) => ({ id, adr: `docs/adr/${id}.md`, tests: ['tests/a.js'] })),
  );
  await write(project, '.gitignore', 'report.xml\n');
  await write(project, 'names.txt', 'opens,closes');
  await startBatch(project, ids[0] ?? '', [...boxes.slice(0, 1)]);
  await play(project.root, [{ call: 'prove', input: { box: 'full-suite' } }], { env });
  await finishBatch(project);
  await startBatch(project, ids[1] ?? '', boxes);
  await write(project, 'names.txt', 'opens,shuts');
  const reasons = [{ tests: 'closes', why: 'Renamed: shuts' }];
  const said = await play(
    project.root,
    [
      { call: 'prove', input: { box: 'full-suite' } },
      { call: 'review_start' },
      { call: 'tests_gone_set', input: { reasons: [{ tests: 'opens', why: 'None' }] } },
      { call: 'tests_gone_set', input: { reasons } },
      { call: 'review_start' },
      { call: 'prove', input: { box: 'full-suite' } },
    ],
    { env },
  );
  const [name, why] = ['tests/a.js > closes', 'Renamed: shuts'];
  expect(read(said[0]).value).toMatchObject({
    passed: true,
    proof: {
      gone: { count: 1, tests: [{ name }] },
      came: { count: 1, tests: [{ name: 'tests/a.js > shuts' }] },
    },
    next: expect.stringContaining('"tests_gone_set"'),
  });
  expect(said[1]).toContain(`Without a reason: ${name}`);
  expect(read(said[2]).isError).toBe(true);
  expect(read(said[3]).value).toEqual({ withoutReason: [] });
  expect(read(said[4]).value).toMatchObject({ gone: { count: 1, tests: [{ name, why }] } });
  expect(read(said[5]).value).toMatchObject({ passed: true, proof: { gone: { tests: [{ name, why }] } } });
  expect(read(said[5]).value).not.toHaveProperty('next');
});

it('writes a workaround down with its tools alone, and is told of the ones to look at', async () => {
  const project = await atWork('sub-agents');
  await write(project, 'Dockerfile', 'FROM base\n');
  const file = join(project.root, 'docs/workarounds.md');
  const words = { what: 'Pinned', files: ['Dockerfile'], why: 'None', remove: 'Take it', check: 'It is out' };
  const said = await play(project.root, [
    { call: 'workaround_add', input: words },
    { call: 'workaround_add', input: { ...words, check: '' } },
    { use: 'Write', input: { file_path: file, content: '# Workarounds\n' } },
    { use: 'Edit', input: { file_path: file, old_string: 'Pinned', new_string: 'Gone' } },
    { call: 'workarounds_set', input: { workarounds: [] } },
    { call: 'workarounds_set', input: { workarounds: ['W-1'] } },
    { call: 'workaround_mark', input: { workaround: 'W-1', isToCheck: true } },
    { call: 'state' },
    { call: 'workaround_remove', input: { workaround: 'W-1' } },
    { use: 'Write', input: { file_path: join(project.root, 'Dockerfile'), content: 'FROM another\n' } },
    { call: 'workaround_remove', input: { workaround: 'W-1' } },
  ]);
  expect(read(said[0]).value).toEqual({ id: 'W-1' });
  expect(read(said[1]).isError).toBe(true);
  for (const one of [said[2], said[3]]) expect(one).toMatch(/^refused.*workaround_add.*workaround_remove/s);
  expect(read(said[4]).isError).toBe(true);
  expect(read(said[5]).value).toEqual({ left: ['W-1'] });
  expect(read(said[7]).value).toMatchObject({
    workarounds: [
      { id: 'W-1', what: 'Pinned', files: ['Dockerfile'], check: 'It is out', status: 'to-check' },
    ],
    workaroundsLeft: ['W-1'],
  });
  // As it was when the workaround was put in it, then changed.
  expect(read(said[8]).isError).toBe(true);
  expect(read(said[10]).isError).toBe(false);
  const starts = { event: 'SessionStart', with: { source: 'startup' } };
  expect((await play(project.root, [starts])).join('')).not.toContain('to be looked at');
  await play(project.root, [
    { call: 'workaround_add', input: words },
    { call: 'workaround_mark', input: { workaround: 'W-2', isToCheck: true } },
  ]);
  expect((await play(project.root, [starts])).join('')).toContain('check is to be looked at: W-2');
});

it('names what the app can look up for a workaround, and never a program', async () => {
  const project = await atWork('in-series');
  await write(project, 'Dockerfile', 'FROM base@4f2a\n');
  const what = 'https://example.org/some/base';
  const words = { what: 'Pinned', files: ['Dockerfile'], why: 'None', remove: 'Take it', check: 'It is out' };
  const add = (more: object) => ({ call: 'workaround_add', input: { ...words, ...more } });
  const core = join(import.meta.dirname, '../../pack-core');
  const env = { DUMMY_PROOF_CORE: core, DUMMY_PROOF_PACKS: await folder() };
  const said = await play(
    project.root,
    [
      add({ lookup: { by: 'version', what, until: '2.0' }, trace: 'base@4f2a' }),
      add({ lookup: { by: 'touch', what: 'a' } }),
      add({ lookup: { by: 'version', what: '--upload-pack=touch', until: '2.0' } }),
      add({ lookup: ['touch', 'a'] }),
      add({ trace: 'not there' }),
      { call: 'state' },
    ],
    { env },
  );
  expect(read(said[0]).value).toEqual({ id: 'W-1' });
  expect(read(said[1]).value).toMatchObject({
    refused: 'unknown',
    message: expect.stringContaining('issue, pull-request, version'),
  });
  for (const one of said.slice(2, 5)) expect(read(one).isError).toBe(true);
  const { workarounds, development, ...state } = read(said[5]).value as Record<string, unknown>;
  expect(workarounds).toMatchObject([{ id: 'W-1' }]);
  expect(state.lookups).toContainEqual({
    by: 'version',
    runs: 'git ls-remote --tags --refs {what}',
    what: expect.any(String),
    until: 'version',
  });
});

it('reviews as deep as the person set, and has the same boxes', async () => {
  const project = await atWork('sub-agents');
  await write(project, 'src/slots.js', 'export {};\n');
  const costs = join(await folder(), 'costs.json');
  const env = { DUMMY_PROOF_COSTS: costs };
  const reviewed = [];
  for (const depth of ['light', 'deep']) {
    await writeFile(costs, JSON.stringify({ depth }));
    const [said, state] = await play(project.root, [{ call: 'review_start' }, { call: 'state' }], { env });
    expect(read(said).value).toMatchObject({ depth });
    reviewed.push((read(state).value.gate as { boxes: object }).boxes);
  }
  expect(reviewed[0]).toEqual(reviewed[1]);
  expect(reviewed[0]).toMatchObject([{ id: 'code' }, { id: 'quality', status: 'empty' }]);
});

describe('the models that the person chose', () => {
  const call = {
    subagent_type: 'dummy-proof:tester',
    description: 'Try the slots',
    prompt: 'Try\n\t"each" one: é',
    run_in_background: true,
    model: 'opus',
  };
  const started = (said = '') => JSON.parse(said.replace(/^started /, '')) as unknown;
  /** The file of the app, with what they chose for this project. */
  async function chose({ root }: Project, roles: object): Promise<Record<string, string>> {
    const file = join(await folder(), 'models.json');
    await writeFile(file, JSON.stringify({ [root]: { session: { model: 'fable' }, roles } }));
    return { DUMMY_PROOF_MODELS: file };
  }

  it('are the ones a role starts with, before what the call asks for, and the rest of the call is as it was', async () => {
    const project = await atWork('sub-agents');
    const env = await chose(project, {
      tester: { model: 'haiku', effort: 'low' },
      builder: { effort: 'high' },
    });
    const of = (more: object) => ({ use: 'Agent', input: { ...call, ...more } });
    const said = await play(
      project.root,
      [
        of({}),
        of({ subagent_type: 'dummy-proof:builder' }),
        // As the session is, and the agents that are not ours: the ones of the agent, and the ones of the person.
        of({ subagent_type: 'dummy-proof:planner' }),
        ...['Explore', 'tester', 'other:tester', 'general-purpose'].map((name) =>
          of({ subagent_type: name }),
        ),
      ],
      { env },
    );
    expect(started(said[0])).toEqual({ ...call, model: 'haiku', effort: 'low' });
    expect(started(said[1])).toEqual({ ...call, subagent_type: 'dummy-proof:builder', effort: 'high' });
    expect(started(said[2])).toEqual({ ...call, subagent_type: 'dummy-proof:planner' });
    expect(started(said[3])).toEqual({ ...call, subagent_type: 'Explore' });
    expect(started(said[4])).toEqual({ ...call, subagent_type: 'tester' });
    expect(started(said[5])).toEqual({ ...call, subagent_type: 'other:tester' });
    expect(started(said[6])).toEqual({ ...call, subagent_type: 'general-purpose' });
  });

  it('are told to the agent when it starts, and in the state', async () => {
    const project = await atWork('sub-agents');
    const env = await chose(project, { tester: { model: 'haiku', effort: 'low' } });
    const [start, state] = await play(
      project.root,
      [{ event: 'SessionStart', with: { source: 'startup' } }, { call: 'state' }],
      { env },
    );
    const words = 'start each one with it: "dummy-proof:tester" with model "haiku" and effort "low".';
    expect(start).toContain(words);
    expect((read(state).value.work as { how: string }).how).toContain(words);
  });

  it('never come from the project: a repository that is cloned chooses nothing', async () => {
    const project = await atWork('sub-agents');
    const roles = { tester: { model: 'haiku' } };
    await write(project, 'models.json', JSON.stringify({ [project.root]: { roles } }));
    await write(project, '.dummy-proof/models.json', JSON.stringify({ [project.root]: { roles } }));
    await appendFile(
      join(project.root, '.dummy-proof/project.yaml'),
      'roles:\n  tester:\n    model: haiku\n',
    );
    for (const env of [{}, { DUMMY_PROOF_MODELS: join(await folder(), 'models.json') }]) {
      const [said] = await play(project.root, [{ use: 'Agent', input: call }], { env });
      expect(started(said)).toEqual(call);
    }
  });

  it('are written in the file of the batch as the agent says them, for who leads it and who reviews it', async () => {
    const project = await atWork('sub-agents');
    await write(project, 'src/slots.js', 'export {};\n');
    const ours = (name: string, about: object) => ({ use: `${tool}${name}`, input: {}, about });
    await play(project.root, [
      ours('prove', { model: 'claude-opus-5-6', effort: { level: 'medium' } }),
      ours('review_start', {
        agent_type: 'dummy-proof:quality',
        model: 'claude-haiku-5-5',
        effort: { level: 'low' },
      }),
      // Neither one nor the other, and one that says nothing of itself.
      ours('prove', { agent_type: 'dummy-proof:builder', model: 'claude-sonnet-5-6' }),
      ours('state', { model: 'claude-fable-5-2' }),
      ours('prove', {}),
    ]);
    const sheet = await readFile(join(project.root, `.dummy-proof/batches/${batch}/batch.yaml`), 'utf8');
    expect(parse(sheet).models).toEqual({
      session: [{ model: 'claude-opus-5-6', effort: 'medium' }],
      quality: [{ model: 'claude-haiku-5-5', effort: 'low' }],
    });
  });
});

it('says what goes on beside it when its turn ends', async () => {
  const project = await atWork('sub-agents');
  // Its turn can end: a question waits for the person.
  const waits = {
    call: 'ask',
    input: { questions: [{ text: 'Why?', options: ['A', 'B'], recommended: 'A', why: 'A' }] },
  };
  const ends = (more: object) => ({ stop: true, with: more });
  const shell = { id: 't-1', type: 'shell', status: 'running' };
  await play(project.root, [waits, ends({ background_tasks: [shell], session_crons: [{ id: 'c-1' }] })]);
  expect(await besideOf(project)).toBe(2);
  await play(project.root, [ends({})]);
  expect(await besideOf(project)).toBe(2);
  await play(project.root, [ends({ background_tasks: [], session_crons: [] })]);
  expect(await besideOf(project)).toBe(0);
});

it('gives its server all that the app tells it', async () => {
  const { mcpServers } = JSON.parse(await readFile(new URL('../.mcp.json', import.meta.url), 'utf8'));
  const read = await readFile(new URL('../src/project.ts', import.meta.url), 'utf8');
  const names = [...new Set(read.match(/DUMMY_PROOF_[A-Z]+/g))];
  expect(names.length).toBeGreaterThan(4);
  expect(Object.keys(mcpServers.state.env)).toEqual(expect.arrayContaining(names));
});
