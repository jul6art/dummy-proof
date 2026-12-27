import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Gauge, gaugeFile, keepGauge } from '@dummy-proof/engine';
import { expect, it, onTestFinished, vi } from 'vitest';
import { Gauges } from '../electron/gauges.ts';

const soon = { timeout: 5_000, interval: 20 };

/** A project, and the gauges of the app that looks at it. */
function place() {
  const data = realpathSync(mkdtempSync(join(tmpdir(), 'gauges-')));
  onTestFinished(() => rmSync(data, { recursive: true, force: true }));
  const project = join(data, 'clinic');
  mkdirSync(project);
  const at = { stage: 2 as number | undefined };
  const told = vi.fn();
  const files = { folder: join(data, 'gauges'), file: join(data, 'spent.json') };
  const open = () => new Gauges(files, async () => at.stage, told);
  const gauges = open();
  const say = (gauge: Partial<Gauge>) => keepGauge(files.folder, project, { session: 's-1', ...gauge });
  /** Says a cost, and waits until it is counted. */
  const cost = async (amount: number, session = 's-1') => {
    await say({ session, cost: amount });
    const last = () => JSON.parse(readFileSync(files.file, 'utf8'))[project].sessions[session];
    await vi.waitFor(() => expect(last()).toBe(amount), soon);
  };
  return { project, gauges, open, say, cost, at, told, files };
}

it('shows what the agent says, in less than a second, and nothing for what it does not say', async () => {
  const { project, gauges, say, told } = place();
  expect(gauges.of(project)).toEqual({ stages: {} });
  gauges.start(project);
  told.mockClear();
  const before = performance.now();
  await say({ model: 'Opus', effort: 'high', context: 8, plan: { used: 38 }, week: { used: 41 } });
  await vi.waitFor(() => expect(told).toHaveBeenCalledWith(project), soon);
  expect(performance.now() - before).toBeLessThan(1_000);
  expect(gauges.of(project)).toEqual({
    model: 'Opus',
    effort: 'high',
    context: 8,
    plan: { used: 38 },
    week: { used: 41 },
    stages: {},
  });
  await say({ model: 'Haiku' });
  await vi.waitFor(() => expect(gauges.of(project)).toEqual({ model: 'Haiku', stages: {} }), soon);
  // Another agent starts: what the one before said is not of this one.
  gauges.start(project);
  expect(gauges.of(project)).toEqual({ stages: {} });
});

it('counts for each stage what is between two things said', async () => {
  const { project, gauges, open, cost, at } = place();
  gauges.start(project);
  // Where the conversation starts from: it may have begun long before.
  await cost(1);
  expect(gauges.of(project).stages).toEqual({});
  await cost(1.5);
  await vi.waitFor(() => expect(gauges.of(project).stages).toEqual({ 2: 0.5 }), soon);
  at.stage = 3;
  await cost(1.75);
  await cost(3.75);
  expect(gauges.of(project).stages).toEqual({ 2: 0.5, 3: 2.25 });
  // Another conversation, then the first one again.
  await cost(10, 's-2');
  await cost(11, 's-2');
  await cost(4.75);
  expect(gauges.of(project).stages).toEqual({ 2: 0.5, 3: 4.25 });
  // It says less than before: it starts again from there.
  await cost(0.25);
  await cost(0.5);
  expect(gauges.of(project).stages).toEqual({ 2: 0.5, 3: 4.5 });
  // It is still there the next time the app starts, until the project is off the list.
  const next = open();
  expect(next.of(project).stages).toEqual({ 2: 0.5, 3: 4.5 });
  next.forget(project);
  expect(open().of(project).stages).toEqual({});
});

it('leaves out a cost whose stage nobody can read, and what is damaged', async () => {
  const { project, gauges, open, cost, at, files } = place();
  gauges.start(project);
  await cost(1);
  at.stage = undefined;
  await cost(2);
  expect(gauges.of(project).stages).toEqual({});
  writeFileSync(files.file, JSON.stringify({ [project]: { stages: { 2: 'much', 3: 1 } }, other: null }));
  expect(open().of(project).stages).toEqual({ 3: 1 });
  writeFileSync(files.file, '{');
  expect(open().of(project).stages).toEqual({});
  // A file that is not a gauge says nothing.
  writeFileSync(join(files.folder, gaugeFile(project)), '{ "session": ');
  expect(gauges.of(project).stages).toEqual({});
});
