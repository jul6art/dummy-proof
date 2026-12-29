import { mkdir, readdir, readFile, rm, utimes, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative } from 'node:path';
import {
  type Log,
  logsOf,
  logText,
  note,
  noteBeside,
  noteStep,
  noteWords,
  type Project,
  prove,
} from '@dummy-proof/engine';
import { describe, expect, it } from 'vitest';
import { repository, script } from './helpers/repository.ts';

/** It says one line, then waits for a file before it says the other one. */
const talks = `
const { existsSync } = require('node:fs');
console.log('\\u001b[31mfirst\\u001b[0m <b>line</b>');
const clock = setInterval(() => { if (existsSync('out/go')) { clearInterval(clock); console.log('last line'); } }, 20);`;
const start = () =>
  repository({
    tests: { type: 'command', command: script(talks), prints: 'last line' },
    lint: { type: 'command', command: script('console.log("no")'), prints: 'yes' },
    brief: { type: 'file', path: 'brief.md' },
  });

const at = { stage: 0 };
const inShort = (logs: Log[]) => logs.map(({ kind, name, state }) => [kind, name, state]);
const seen = (project: Project, hasAgent = true) => logsOf(project, { hasAgent });

const textOf = async (project: Project, one?: Log) => one && logText(project, one);

it('has what a proof prints while it runs, then how it ended', async () => {
  const project = await start();
  expect(await seen(project)).toEqual([]);
  const run = prove(project, at, 'tests');
  let one: Log | undefined;
  await expect
    .poll(async () => {
      [one] = await seen(project);
      return one && (await logText(project, one));
    })
    .toBe('\u001b[31mfirst\u001b[0m <b>line</b>\n');
  expect(one).toMatchObject({ kind: 'proof', state: 'running', place: at, box: { id: 'tests' } });
  expect(Date.now() - Date.parse(one?.at ?? '')).toBeLessThan(10_000);
  await mkdir(join(project.root, 'out'), { recursive: true });
  await writeFile(join(project.root, 'out/go'), '');
  await run;
  await prove(project, at, 'lint');
  // One that runs nothing has no log.
  await writeFile(join(project.root, 'brief.md'), 'A clinic');
  await prove(project, at, 'brief');
  const [lint, tests, ...others] = await seen(project);
  expect(others).toEqual([]);
  expect(lint).toMatchObject({ state: 'failed', box: { id: 'lint', last: { reason: 'not-printed' } } });
  expect(tests).toMatchObject({ state: 'passed', box: { id: 'tests', status: 'ticked' } });
  expect(await textOf(project, tests)).toMatch(/first.*\nlast line\n$/s);
  expect(await textOf(project, lint)).toBe('no\n');
  // Again: it is there once, as it is now.
  await prove(project, at, 'tests');
  expect((await seen(project)).map(({ box }) => box?.id)).toEqual(['tests', 'lint']);
});

it('has the agents of the agent, from their start to their end', async () => {
  const project = await start();
  await note(project, 'start');
  await note(project, 'SubagentStart', { agent: 'dummy-proof:quality', id: 'a-1' });
  await note(project, 'SubagentStart', { agent: 'Explore', id: 'a-2' });
  expect(inShort(await seen(project))).toEqual([
    ['agent', 'Explore', 'running'],
    ['agent', 'dummy-proof:quality', 'running'],
  ]);
  await noteWords(project, 'a-1', '7 points, 1 finding');
  await note(project, 'SubagentStop', { agent: 'dummy-proof:quality', id: 'a-1' });
  const [explore, quality] = await seen(project);
  expect(quality).toMatchObject({ state: 'over', ended: expect.any(String) });
  expect(await textOf(project, quality)).toBe('7 points, 1 finding');
  expect(await textOf(project, explore)).toBeUndefined();
  // What it said is not in the journal, that says only what happened.
  expect(await readFile(join(project.root, '.dummy-proof/journal.jsonl'), 'utf8')).not.toContain('finding');

  // Nobody said that it ended, and the agent has nothing beside it any more.
  await noteBeside(project, []);
  expect(inShort(await seen(project))[0]).toEqual(['agent', 'Explore', 'lost']);
  // One that goes on again is not over.
  await note(project, 'SubagentStart', { agent: 'dummy-proof:quality', id: 'a-1' });
  expect(inShort(await seen(project))[0]).toEqual(['agent', 'dummy-proof:quality', 'running']);
  // The agent is not there any more, and nothing goes on without it.
  expect(inShort(await seen(project, false)).map(([, , state]) => state)).toEqual(['lost', 'lost']);
  // Another conversation has its own.
  await note(project, 'start');
  expect(await seen(project)).toEqual([]);
});

it('has the programs that the agent left at work, as it says them at the end of its turn', async () => {
  const project = await start();
  await note(project, 'start');
  const server = { id: 't-1', type: 'shell', description: 'The site', command: 'npm run dev' };
  const drafter = { id: 't-2', type: 'subagent', description: 'A mock-up', agent_type: 'Explore' };
  await noteBeside(project, [server, drafter, 'nothing', { id: 3 }]);
  const [first, ...others] = await seen(project);
  expect(others).toEqual([]);
  expect(first).toMatchObject({
    kind: 'program',
    name: 'The site',
    command: 'npm run dev',
    state: 'running',
  });
  await noteBeside(project, [server]);
  expect((await seen(project))[0]?.at).toBe(first?.at);
  await noteBeside(project, []);
  expect((await seen(project))[0]).toMatchObject({ state: 'over', ended: expect.any(String) });
  // Nobody says where it writes.
  expect(await textOf(project, first)).toBeUndefined();
  await noteBeside(project, [server]);
  expect((await seen(project))[0]).toMatchObject({ state: 'running' });
  expect((await seen(project, false))[0]).toMatchObject({ state: 'over' });
  await note(project, 'start');
  expect(await seen(project)).toEqual([]);
});

it('keeps no file for a name that is a path, and cuts what is long', async () => {
  const project = await start();
  await note(project, 'start');
  const files = async () => (await readdir(project.root, { recursive: true })).toSorted();
  const before = await files();
  for (const id of ['../../out', '../../../out', '../../../../out', 'a/b', '', '..', 'x'.repeat(200), 3]) {
    await noteWords(project, id, 'words');
    await note(project, 'SubagentStart', { agent: 'Explore', id });
    await noteBeside(project, [{ id, type: 'shell', description: 'Out' }]);
  }
  expect(await seen(project)).toEqual([]);
  expect((await files()).filter((one) => !before.includes(one))).toEqual([
    join('.dummy-proof/proofs/raw/beside.json'),
  ]);
  // Long words are cut: a log is not the memory of a model.
  await note(project, 'SubagentStart', { agent: 'Explore', id: 'a-1' });
  await noteWords(project, 'a-1', 'a'.repeat(300_000));
  expect((await textOf(project, (await seen(project))[0]))?.length).toBe(64 * 1024);
});

it('keeps the last words of this session only', async () => {
  const project = await start();
  await note(project, 'start');
  for (const id of ['a-1', 'a-2']) await noteWords(project, id, 'words');
  const folder = join(project.root, '.dummy-proof/proofs/raw/agents');
  expect((await readdir(folder)).toSorted()).toEqual(['a-1.txt', 'a-2.txt']);
  // Windows is a little late when it dates a file: this one is of the session all the same.
  const late = new Date(Date.now() - 600);
  await utimes(join(folder, 'a-2.txt'), late, late);
  await utimes(join(folder, 'a-1.txt'), new Date(0), new Date(0));
  await noteWords(project, 'a-3', 'words');
  expect((await readdir(folder)).toSorted()).toEqual(['a-2.txt', 'a-3.txt']);
});

it('takes from a file that somebody wrote what is a program, and nothing else', async () => {
  const project = await start();
  await note(project, 'start');
  const file = join(project.root, '.dummy-proof/proofs/raw/beside.json');
  const later = new Date(Date.now() + 60_000).toISOString();
  const site = { id: 't-1', name: 'The site', at: later };
  const others = [
    null,
    3,
    'x',
    [],
    {},
    { ...site, id: '../x' },
    { ...site, name: {} },
    { ...site, command: 3 },
  ];
  await noteBeside(project, []);
  await writeFile(file, JSON.stringify({ at: later, hasAgents: 'no', programs: [...others, site] }));
  expect(inShort(await seen(project))).toEqual([['program', 'The site', 'running']]);
  await noteBeside(project, []);
  expect(inShort(await seen(project))).toEqual([['program', 'The site', 'over']]);
});

it('goes on when a file of it is damaged, or gone', async () => {
  const project = await start();
  await note(project, 'start');
  await noteBeside(project, [{ id: 't-1', type: 'shell', description: 'The site' }]);
  await writeFile(join(project.root, '.dummy-proof/proofs/raw/beside.json'), '{ "at": 3, ');
  expect(await seen(project)).toEqual([]);
  await prove(project, at, 'lint');
  await rm(join(project.root, '.dummy-proof/proofs/raw/stages'), { recursive: true });
  expect(await seen(project)).toEqual([]);
});

const key = `Authorization: Bearer ${'a1B2'.repeat(8)}`;

/** The lines that the agent writes of a conversation, in the only form that is known. */
const conversation = (version = '2.1.355') =>
  [
    { type: 'user', message: { role: 'user', content: 'Review the batch.\nSay what is wrong.' } },
    { type: 'api-request' },
    { type: 'assistant', message: { content: [{ type: 'thinking', thinking: 'A thought' }] } },
    { type: 'assistant', message: { content: [{ type: 'text', text: 'I read the page first.' }] } },
    {
      type: 'assistant',
      message: { content: [{ type: 'tool_use', name: 'Read', input: { file_path: 'src/page.ts' } }] },
    },
    { type: 'user', message: { content: [{ type: 'tool_result', content: 'What the page holds' }] } },
    { type: 'user', message: { content: [{ type: 'text', text: 'A reminder of the agent to itself' }] } },
    {
      type: 'assistant',
      message: {
        content: [{ type: 'tool_use', name: 'Bash', input: { command: 'npm test\nnpm run lint' } }],
      },
    },
    { type: 'assistant', message: { content: [{ type: 'text', text: 'One finding.' }] } },
  ]
    .map((line) => `${JSON.stringify({ ...line, version })}\n`)
    .join('');

describe('what an agent of the agent does', () => {
  const at = async (project: Project) => (await seen(project))[0];
  /** The agent keeps them in a folder that has the name of its own conversation, beside it. */
  async function begun(): Promise<{
    project: Project;
    file: string;
    named: { file: string; beside: string };
  }> {
    const project = await start();
    await note(project, 'start');
    await note(project, 'SubagentStart', { agent: 'dummy-proof:quality', id: 'a-1' });
    const session = join((await start()).root, 'session');
    const file = join(session, 'subagents/agent-a-1.jsonl');
    await mkdir(dirname(file), { recursive: true });
    return { project, file, named: { file, beside: `${session}.jsonl` } };
  }

  it('is followed as it goes, a line for each tool, with no key in it', async () => {
    const { project } = await begun();
    const page = join(project.root, 'src/page.ts');
    await noteStep(project, 'a-1', 'Read', { file_path: page });
    expect(await textOf(project, await at(project))).toBe('· Read src/page.ts\n');
    await noteStep(project, 'a-1', 'mcp__plugin_dummy-proof_dummy-proof__prove', { box: 'tests' });
    await noteStep(project, 'a-1', 'Bash', { command: 'npm test\nrm -rf out', description: 'Tests' });
    await noteStep(project, 'a-1', 'Bash', { command: `curl -H '${key}'` });
    // Cut where it is, it would not look like one.
    await noteStep(project, 'a-1', 'Bash', { command: `${'x '.repeat(94)}${key}` });
    await noteStep(project, 'a-1', 'Grep', { pattern: 'x'.repeat(300) });
    await noteStep(project, 'a-1', 'TodoWrite', { todos: [] });
    await noteStep(project, 'a-1', undefined, null);
    expect((await textOf(project, await at(project)))?.split('\n')).toEqual([
      '· Read src/page.ts',
      '· prove tests',
      '· Bash npm test …',
      '· Bash …',
      '· Bash …',
      `· Grep ${'x'.repeat(200)} …`,
      '· TodoWrite',
      '· undefined',
      '',
    ]);
    // Nowhere else than in its own file.
    // One that works for long is still followed: the end is what is read.
    for (let i = 0; i < 400; i++) await noteStep(project, 'a-1', 'Grep', { pattern: 'x'.repeat(200) });
    await noteStep(project, 'a-1', 'Read', { file_path: 'last.ts' });
    expect(await textOf(project, await at(project))).toMatch(/· Read last\.ts\n$/);
    for (const id of ['../../out', '', 3]) await noteStep(project, id, 'Read', {});
    expect(await readdir(join(project.root, '.dummy-proof/proofs/raw/agents'))).toEqual(['a-1.txt']);
  });

  it('is all there once it ends, from the file that the agent names', async () => {
    const { project, file, named } = await begun();
    await noteStep(project, 'a-1', 'Read', { file_path: 'src/page.ts' });
    await writeFile(file, `${conversation()}{"type":"assis`);
    expect(await noteWords(project, 'a-1', 'One finding.', named)).toBe(true);
    await note(project, 'SubagentStop', { agent: 'dummy-proof:quality', id: 'a-1' });
    expect(await at(project)).not.toHaveProperty('isWhole');
    await note(project, 'whole', { id: 'a-1' });
    expect(await at(project)).toMatchObject({ state: 'over', isWhole: true });
    const whole = [
      '> Review the batch.\n> Say what is wrong.',
      'I read the page first.',
      '· Read src/page.ts\n· Bash npm test …',
      'One finding.',
    ].join('\n\n');
    expect(await textOf(project, await at(project))).toBe(whole);
    // It is written a little after what happens.
    expect(await noteWords(project, 'a-1', 'And one more.', named)).toBe(true);
    expect(await textOf(project, await at(project))).toBe(`${whole}\n\nAnd one more.`);
    // A key that it says is not written once more, wherever it says it.
    const long40 = '8f14e45fceea167a5a36dedd4bea2543'.repeat(2);
    const pem = ['BEGIN', long40, long40, 'END'].map((one) =>
      one === long40 ? one : `-----${one} PRIVATE ${'KEY'}-----`,
    );
    for (const [kept, left] of [
      [key, '…'],
      // Only its first line says what it is, and none of the other ones looks like a key.
      [pem.join('\n'), '…'],
      // The one of PGP says one word more.
      [pem.join('\n').replaceAll('KEY-----', 'KEY BLOCK-----'), '…'],
      [`"client_secret":\n"${long40}"`, '"client_secret":\n…'],
    ]) {
      const told = `It is there:\n${kept}\nTake it out.`;
      await writeFile(file, conversation().replace('"One finding."', JSON.stringify(told)));
      for (const by of [named, undefined]) {
        expect(await noteWords(project, 'a-1', told, by)).toBe(by !== undefined);
        const text = (await textOf(project, await at(project))) ?? '';
        expect(text.endsWith(`It is there:\n${left}\nTake it out.`), kept).toBe(true);
        expect(text.split('It is there')).toHaveLength(2);
      }
    }
    // Cut in the middle, the whole of it is hidden too.
    expect(await noteWords(project, 'a-1', pem.slice(0, 2).join('\n'))).toBe(false);
    expect(await textOf(project, await at(project))).not.toContain(long40);
    // The end is what they look for.
    await writeFile(file, conversation().replace('I read the page first.', 'x'.repeat(80_000)));
    await noteWords(project, 'a-1', 'One finding.', named);
    const long = (await textOf(project, await at(project))) ?? '';
    expect(long.length).toBeLessThanOrEqual(64 * 1024);
    expect(long).toMatch(/One finding\.$/);
    // And it says that it is not all of it.
    expect(long).toMatch(/^…\n\nx/);
  });

  it('is its steps and its last words when the form of that file is not known', async () => {
    const { project, file, named } = await begun();
    await noteStep(project, 'a-1', 'Read', { file_path: 'src/page.ts' });
    const outside = file.replace('.jsonl', '.txt');
    await writeFile(outside, conversation());
    const forms: [string, string][] = [
      ['another version', conversation('3.0.1')],
      ['no version', conversation(null as never)],
      ['another form', '{"type":"assistant","version":"2.1.0","message":"One finding."}\n'],
      ['not lines', 'One finding.'],
      ['nothing', ''],
    ];
    for (const [name, text] of forms) {
      await writeFile(file, text);
      expect(await noteWords(project, 'a-1', 'One finding.', named), name).toBe(false);
      expect(await textOf(project, await at(project)), name).toBe('· Read src/page.ts\n\nOne finding.');
    }
    // Only its own file, by its whole path, in the folder of these conversations: never a folder, nor the one of another agent.
    await writeFile(file, conversation());
    expect(await noteWords(project, 'a-1', 'One finding.', named)).toBe(true);
    const elsewhere = join(dirname(dirname(file)), 'agent-a-1.jsonl');
    const ofAnother = file.replace('a-1', 'b-2');
    for (const one of [elsewhere, ofAnother]) await writeFile(one, conversation());
    for (const other of [
      outside,
      elsewhere,
      ofAnother,
      // From a disk to another, there is no such name.
      ...[relative(process.cwd(), file)].filter((one) => !isAbsolute(one)),
      `${dirname(file)}/../subagents/agent-a-1.jsonl`,
      join(file, 'x.jsonl'),
      3,
      undefined,
    ])
      expect(await noteWords(project, 'a-1', 'One finding.', { ...named, file: other })).toBe(false);
    for (const beside of [undefined, join(project.root, 'session.jsonl')])
      expect(await noteWords(project, 'a-1', 'One finding.', { file, beside })).toBe(false);
    await note(project, 'SubagentStop', { agent: 'dummy-proof:quality', id: 'a-1' });
    expect(await at(project)).not.toHaveProperty('isWhole');
  });
});
