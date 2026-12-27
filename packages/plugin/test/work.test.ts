// The same batch, by an agent that starts others and by one that plays each role: the boxes and their proofs are the same.
import { execFileSync } from 'node:child_process';
import { appendFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { type Project, planBatches, startBatch } from '@dummy-proof/engine';
import { expect, it } from 'vitest';
import { box, folder, goTo, play, read, start, write } from './session.ts';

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
