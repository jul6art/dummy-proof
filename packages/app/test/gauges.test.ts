import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Costs, type Gauge, gaugeFile, keepGauge, usualCosts } from '@dummy-proof/engine';
import { expect, it, onTestFinished, vi } from 'vitest';
import { Gauges, type Spot } from '../electron/gauges.ts';
import { patience } from './patience.ts';

const soon = { timeout: 5_000 * patience, interval: 20 };

/** A project, and the gauges of the app that looks at it. */
function place() {
  const data = realpathSync.native(mkdtempSync(join(tmpdir(), 'gauges-')));
  onTestFinished(() => rmSync(data, { recursive: true, force: true, maxRetries: 10 }));
  const project = join(data, 'clinic');
  mkdirSync(project);
  const at: { stage: number | undefined; batch?: string; done: string[]; costs: Costs } = {
    stage: 2,
    done: [],
    costs: usualCosts,
  };
  const spot = async (): Promise<Spot | undefined> =>
    at.stage === undefined
      ? undefined
      : { stage: at.stage, ...(at.batch ? { batch: at.batch } : {}), done: at.done };
  const told = vi.fn();
  const files = { folder: join(data, 'gauges'), file: join(data, 'spent.json') };
  const open = () => new Gauges(files, spot, () => at.costs, told);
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

it('knows the conversation that was just named: the one to go on with if the agent leaves at once', async () => {
  const { project, gauges, say } = place();
  expect(gauges.conversationOf(project)).toBeUndefined();
  gauges.start(project);
  await say({ session: 's-1' });
  expect(gauges.conversationOf(project)).toBe('s-1');
  await say({ session: 's-2' });
  expect(gauges.conversationOf(project)).toBe('s-2');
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

it('keeps what each stage and each batch has cost, in the data of the app only', async () => {
  const { project, gauges, open, cost, at, files } = place();
  gauges.start(project);
  await cost(1);
  await cost(4);
  at.stage = 4;
  at.batch = 'slots';
  await cost(5);
  at.batch = 'booking';
  at.done = ['slots'];
  await cost(7);
  await cost(7.5);
  await vi.waitFor(() => expect(gauges.of(project).stages).toEqual({ 2: 3, 4: 3.5 }), soon);
  const kept = JSON.parse(readFileSync(files.file, 'utf8'))[project];
  expect(kept).toMatchObject({ batches: { slots: 1, booking: 2.5 }, last: { stage: 4, batch: 'booking' } });
  expect(readdirSync(project)).toEqual([]);
  // The app starts again: the stage that is over is still there.
  expect(open().of(project).stages).toEqual({ 2: 3, 4: 3.5 });
  // Three proposals shared the stage of the mockups. The batch at work is not over.
  expect(open().measured()).toEqual({
    proposal: { amount: 1, projects: 1 },
    depths: { standard: { amount: 1, projects: 1 } },
  });
});

it('counts a batch once it is done, and not one that was put aside or opened again', async () => {
  const { gauges, project, cost, at } = place();
  Object.assign(at, { stage: 4, batch: 'slots' });
  gauges.start(project);
  await cost(1);
  await cost(2);
  // Its question waits for the person, and another one takes its place.
  at.batch = 'notes';
  await cost(12);
  expect(gauges.measured()).toEqual({ depths: {} });
  Object.assign(at, { batch: 'booking', done: ['notes'] });
  await cost(15);
  expect(gauges.measured()).toEqual({ depths: { standard: { amount: 10, projects: 1 } } });
  // A decision opens it again: what it costs is not known any more.
  Object.assign(at, { batch: 'notes', done: ['booking'] });
  await cost(16);
  expect(gauges.measured()).toEqual({ depths: { standard: { amount: 3, projects: 1 } } });
});

it('says nothing of what is not over, or was made with two choices', async () => {
  const { project, gauges, cost, at } = place();
  gauges.start(project);
  await cost(1);
  await cost(4);
  await vi.waitFor(() => expect(gauges.of(project).stages).toEqual({ 2: 3 }), soon);
  expect(gauges.measured()).toEqual({ depths: {} });
  at.costs = { ...usualCosts, proposals: 5 };
  await cost(5);
  at.stage = 3;
  await cost(6);
  await vi.waitFor(() => expect(gauges.of(project).stages).toEqual({ 2: 4, 3: 1 }), soon);
  expect(gauges.measured()).toEqual({ depths: {} });
});

it('says nothing of what an app of before had counted, that kept no choice', async () => {
  const { project, open, cost, at, files } = place();
  at.stage = 3;
  writeFileSync(
    files.file,
    JSON.stringify({ [project]: { sessions: { 's-1': 6 }, stages: { 2: 3, 3: 1 } } }),
  );
  const next = open();
  next.start(project);
  await cost(7);
  at.stage = 4;
  await cost(8);
  await vi.waitFor(() => expect(next.of(project).stages).toEqual({ 2: 3, 3: 2, 4: 1 }), soon);
  expect(next.measured()).toEqual({ depths: {} });
});

it('is the average of the projects, each one counted once', () => {
  const { open, files } = place();
  const over = { sessions: {}, last: { stage: 5 }, done: ['one', 'two'] };
  writeFileSync(
    files.file,
    JSON.stringify({
      a: {
        ...over,
        stages: { 1: 2, 2: 6, 3: 4 },
        batches: { one: 1, two: 3 },
        asked: {
          'stage 1': 'true',
          'stage 2': '3',
          'stage 3': 'true',
          'batch one': 'deep',
          'batch two': 'deep',
        },
      },
      b: {
        ...over,
        stages: { 1: 1, 2: 16, 3: 5 },
        batches: { one: 5 },
        asked: { 'stage 1': 'false', 'stage 2': '4', 'stage 3': '', 'batch one': 'deep' },
      },
      c: { ...over, stages: { 2: 15 }, batches: { one: 9 }, asked: { 'stage 2': '5', 'batch one': 'light' } },
    }),
  );
  expect(open().measured()).toEqual({
    proposal: { amount: 3, projects: 3 },
    depths: { light: { amount: 9, projects: 1 }, deep: { amount: 3.5, projects: 2 } },
    withDrafters: { amount: 3, projects: 1 },
    alone: { amount: 1, projects: 1 },
  });
});
