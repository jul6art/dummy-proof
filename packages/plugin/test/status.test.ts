import { existsSync } from 'node:fs';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { type Gauge, gaugeFile, markOfLine } from '@dummy-proof/engine';
import { expect, it } from 'vitest';
import { agreeTo, box, folder, goTo, node, play, pluginFolder, read, start } from './session.ts';

/** What the agent gives to a person with a plan, after its documentation. */
const numbers = {
  session_name: 'my-session',
  transcript_path: '/home/someone/transcript.jsonl',
  model: { id: 'claude-opus-5-5', display_name: 'Opus' },
  effort: { level: 'medium' },
  cost: { total_cost_usd: 0.5, total_duration_ms: 45_000 },
  context_window: { used_percentage: 8.4, context_window_size: 200_000 },
  rate_limits: {
    five_hour: { used_percentage: 38, resets_at: 1_798_400_000 },
    seven_day: { used_percentage: 41.2, resets_at: 1_798_800_000 },
  },
};

/** Has the agent run its status line, with what the app tells its plugin and what the person set. */
async function shown(status: object, costs?: { statusLine?: unknown }, given = costs?.statusLine) {
  const [work, data] = [await folder(), await folder()];
  const file = join(data, 'costs.json');
  if (costs) await writeFile(file, JSON.stringify(costs));
  const settings = join(data, 'session.json');
  const command = `'${node}' '${join(pluginFolder, 'dist/status.mjs')}'`;
  await writeFile(settings, JSON.stringify({ statusLine: { type: 'command', command } }));
  const env = {
    DUMMY_PROOF_GAUGES: join(data, 'gauges'),
    DUMMY_PROOF_COSTS: file,
    DUMMY_PROOF_LINE: markOfLine(String(given)),
  };
  const [printed] = await play(work, [{ status }], { settings, env });
  const [kept, ...more] = await readdir(env.DUMMY_PROOF_GAUGES).catch(() => []);
  expect(more).toEqual([]);
  const gauge = kept && (JSON.parse(await readFile(join(env.DUMMY_PROOF_GAUGES, kept), 'utf8')) as Gauge);
  return { printed, gauge, isOfThisProject: kept === gaugeFile(work), work };
}

it('leaves the few numbers of the gauges for the app, and prints a line', async () => {
  const { printed, gauge, isOfThisProject } = await shown(numbers);
  expect(printed).toBe('Opus · medium effort · context 8%');
  expect(isOfThisProject).toBe(true);
  // Neither the name of the session, nor where it is written.
  expect(gauge).toEqual({
    session: 's-1',
    model: 'Opus',
    effort: 'medium',
    context: 8.4,
    plan: { used: 38, resetsAt: 1_798_400_000_000 },
    week: { used: 41.2, resetsAt: 1_798_800_000_000 },
    cost: 0.5,
  });
});

it('says nothing of what the agent does not say', async () => {
  const young = { model: { display_name: 'Haiku' }, context_window: { used_percentage: null } };
  const { printed, gauge } = await shown(young);
  expect(printed).toBe('Haiku');
  expect(gauge).toEqual({ session: 's-1', model: 'Haiku' });
});

it('runs the line of the person with the same words, and prints it as it is', async () => {
  const seen = `"${node}" -e "process.stdin.pipe(process.stdout)"`;
  const { printed, gauge, work } = await shown(numbers, { statusLine: seen });
  expect(JSON.parse(printed ?? '')).toEqual({
    session_id: 's-1',
    cwd: work,
    workspace: { current_dir: work, project_dir: work },
    ...numbers,
  });
  expect(gauge).toMatchObject({ model: 'Opus' });
  // Its colors and its lines too. It reads nothing, and what the app tells its plugin is not told to it.
  const own = `"${node}" -p "'\\u001b[32mgreen\\u001b[0m\\n' + Object.keys(process.env).filter((one) => /^DUMMY_PROOF_[GC]/.test(one)).length"`;
  expect((await shown(numbers, { statusLine: own })).printed).toBe('\u001b[32mgreen\u001b[0m\n0');
});

it('prints its own when the one of the person fails', async () => {
  for (const statusLine of ['exit 3', 'a-command-that-is-not-there', '   ', 4])
    expect((await shown(numbers, { statusLine })).printed, String(statusLine)).toBe(
      'Opus · medium effort · context 8%',
    );
});

it('runs no line but the one that the session was started with', async () => {
  const said = 'Opus · medium effort · context 8%';
  expect((await shown(numbers, { statusLine: 'echo other' }, 'echo mine')).printed).toBe(said);
  expect((await shown(numbers, { statusLine: 'echo other' }, '')).printed).toBe(said);
});

it.skipIf(process.platform === 'win32')(
  'stops all that the line of the person started, after a while',
  async () => {
    const left = join(await folder(), 'left');
    const start = performance.now();
    // The shell is over at once, and what it started keeps the line open.
    const { printed } = await shown(numbers, { statusLine: `(sleep 9; echo > '${left}') & echo late` });
    expect(performance.now() - start).toBeLessThan(8_500);
    expect(printed).toBe('late');
    await new Promise((done) => setTimeout(done, start + 10_500 - performance.now()));
    expect(existsSync(left)).toBe(false);
  },
  20_000,
);

it('has the agent do as much as the person set, at once, and the gate is the same', async () => {
  const project = await start(
    box('proposals', { type: 'mockups', holds: 'proposals' }),
    box('choices', { type: 'mockups', holds: 'choices' }),
  );
  await goTo(project, 2);
  const file = join(await folder(), 'costs.json');
  const env = { ...(await agreeTo(project)), DUMMY_PROOF_COSTS: file };
  const state = async (costs: object) => {
    await writeFile(file, JSON.stringify(costs));
    return read((await play(project.root, [{ call: 'state' }], { env }))[0]).value as {
      gate: object;
      work: { how: string };
      mockups: object;
    };
  };
  const usual = await state({});
  expect(usual.mockups).toMatchObject({ proposalsForEach: 3 });
  expect(usual.work.how).toContain('you can give a long text to "dummy-proof:drafter"');
  const more = await state({ proposals: 5, depth: 'deep', hasDrafters: false });
  expect(more.mockups).toMatchObject({ proposalsForEach: 5 });
  expect(more.work.how).toContain('the person wants no agent beside for the texts');
  expect(more.gate).toEqual(usual.gate);
  const [told] = await play(project.root, [{ event: 'SessionStart', with: { source: 'startup' } }], { env });
  expect(told).toContain('the person wants no agent beside for the texts');
});
