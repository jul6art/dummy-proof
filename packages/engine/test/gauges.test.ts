import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Gauge, gaugeFile, gaugeIn, keepGauge } from '@dummy-proof/engine';
import { expect, it, onTestFinished } from 'vitest';

const whole: Gauge = {
  session: 's-1',
  model: 'Opus',
  effort: 'medium',
  context: 8.5,
  plan: { used: 38, resetsAt: 1_798_400_000_000 },
  week: { used: 0 },
  cost: 1.25,
};

it('keeps what it knows, and nothing else of what is told', () => {
  expect(gaugeIn({ ...whole, account: 'someone@example.com', plan: { ...whole.plan, name: 'Max' } })).toEqual(
    whole,
  );
  expect(gaugeIn({ session: 's-1' })).toEqual({ session: 's-1' });
  for (const nobody of [undefined, null, 'Opus', [], {}, { ...whole, session: '' }, { ...whole, session: 4 }])
    expect(gaugeIn(nobody), JSON.stringify(nobody)).toBeUndefined();
});

it('leaves out what is not a number that can be, and never says zero for it', () => {
  const wrong = { model: 4, effort: '', context: null, plan: {}, week: { used: null }, cost: -1 };
  expect(gaugeIn({ session: 's-1', ...wrong })).toEqual({ session: 's-1' });
  expect(gaugeIn({ session: 's-1', context: 101, cost: Number.NaN, model: 'x'.repeat(81) })).toEqual({
    session: 's-1',
  });
  // Over its limit, a plan is full. An end that is no date is not one.
  expect(gaugeIn({ session: 's-1', plan: { used: 104, resetsAt: 'soon' } })?.plan).toEqual({ used: 100 });
  // It is printed in a terminal: nothing in it is an order there.
  expect(gaugeIn({ session: 's-1', model: '\u001b[2JOpus\n' })?.model).toBe('[2JOpus');
});

it('is one file for each folder, whole at any time', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'gauges-'));
  onTestFinished(() => rm(folder, { recursive: true, force: true, maxRetries: 10 }));
  const inside = join(folder, 'new');
  await Promise.all([1, 2, 3, 4].map((cost) => keepGauge(inside, '/work/clinic', { ...whole, cost })));
  await keepGauge(inside, '/work/garden', whole);
  expect((await readdir(inside)).toSorted()).toEqual(
    [gaugeFile('/work/clinic'), gaugeFile('/work/garden')].toSorted(),
  );
  expect(gaugeIn(JSON.parse(await readFile(join(inside, gaugeFile('/work/clinic')), 'utf8')))).toMatchObject({
    model: 'Opus',
  });
  // The name of a project is not in the one of its file.
  expect(gaugeFile('/work/clinic')).toMatch(/^[\da-f]{32}\.json$/);
});
