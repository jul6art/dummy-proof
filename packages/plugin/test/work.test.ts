// The same batch, by an agent that starts others and by one that plays each role: the boxes and their proofs are the same.
import { execFileSync } from 'node:child_process';
import { appendFile } from 'node:fs/promises';
import { join } from 'node:path';
import { type Project, planBatches, startBatch } from '@dummy-proof/engine';
import { expect, it } from 'vitest';
import { box, goTo, play, read, start, write } from './session.ts';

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
  // Two sessions, and a program for each tool they use.
}, 20_000);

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
