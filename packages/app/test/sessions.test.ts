import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionEvent } from '../electron/api.ts';
import { argumentsOf, asPaste, checkKeys, checkSize, checkText, Sessions } from '../electron/sessions.ts';

describe('the command of a session', () => {
  const files = { plugin: '/app/plugin', settings: '/data/session.json' };

  it('is the agent with three options, and no other', () => {
    expect(argumentsOf(files, 'some-id', false)).toEqual([
      '--plugin-dir',
      '/app/plugin',
      '--settings',
      '/data/session.json',
      '--session-id',
      'some-id',
    ]);
  });

  it('opens the folders of the person, and none of its other options is one of them', () => {
    const [option, ...others] = argumentsOf(files, 'some-id', false, {
      folders: ['/a', '/b'],
      prompt: '/dummy-proof:kickoff',
    });
    expect([option, ...others.slice(0, 3)]).toEqual(['--add-dir', '/a', '/b', '--plugin-dir']);
    // It is a message, and not the value of an option.
    expect(others.slice(-3)).toEqual(['--session-id', 'some-id', '/dummy-proof:kickoff']);
  });

  it('asks for the same conversation when it is resumed', () => {
    expect(argumentsOf(files, 'some-id', true).slice(4)).toEqual(['--resume', 'some-id']);
  });
});

describe('what the interface types for the person', () => {
  it('is one paste, whatever its lines', () => {
    expect(asPaste('one\ntwo\r\nthree\ttab é')).toBe('\x1b[200~one\rtwo\rthree\ttab é\x1b[201~');
  });

  it('cannot leave the paste to press keys', () => {
    expect(asPaste('a\x1b[201~\x03b\x9b201~\x00')).toBe('\x1b[200~a[201~b201~\x1b[201~');
  });

  it.each([undefined, null, 3, '', ' \n ', ['a']])('is refused when it is not a text: %j', (message) => {
    expect(() => checkText(message)).toThrow('Not a text');
  });
});

it('keys that are not keys are refused', () => {
  for (const message of [undefined, 3, ['a'], 'a'.repeat(9 * 1024 * 1024)]) {
    expect(() => checkKeys(message)).toThrow('Not keys');
  }
  expect(() => checkText('a'.repeat(9 * 1024 * 1024))).toThrow('Not a text');
});

it.each([
  undefined,
  {},
  { columns: 80 },
  { columns: 0, rows: 24 },
  { columns: 80, rows: -1 },
  { columns: 80.5, rows: 24 },
  { columns: '80', rows: 24 },
  { columns: 100_000, rows: 24 },
])('a size that is not one is refused: %j', (message) => {
  expect(() => checkSize(message)).toThrow('Not a size');
});

function isAlive(pid: number): boolean {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
}

describe('the sessions', () => {
  const agent = {
    file: fileURLToPath(
      new URL(
        `../../../e2e/fake-agent/bin/claude${process.platform === 'win32' ? '.cmd' : ''}`,
        import.meta.url,
      ),
    ),
    env: { ...process.env, DUMMY_PROOF_NODE: process.execPath },
  };
  const size = { columns: 100, rows: 30 };
  let folders: string[];
  let events: SessionEvent[];
  let sessions: Sessions;
  beforeEach(() => {
    folders = ['one', 'two'].map((name) => realpathSync(mkdtempSync(join(tmpdir(), `${name}-`))));
    events = [];
    sessions = new Sessions(
      { plugin: '/app/plugin', settings: '/data/session.json', env: { DUMMY_PROOF_RUNTIME: '/app' } },
      (event) => events.push(event),
    );
  });
  afterEach(async () => {
    await sessions.end();
    await vi.waitFor(() => expect(sessions.open).toEqual([]));
    for (const folder of folders) rmSync(folder, { recursive: true, force: true });
  });

  const said = (path = folders[0]) =>
    events.flatMap((event) => (event.path === path && 'data' in event ? [event.data] : [])).join('');
  const until = (text: string, path = folders[0]) =>
    vi.waitFor(() => expect(said(path)).toContain(text), { timeout: 4_000 });
  const ends = (path = folders[0]) =>
    events.filter((event) => event.path === path && 'ended' in event).length;

  it('run in the folder of their project, each with its own conversation', async () => {
    const [one = '', two = ''] = folders;
    sessions.start(one, 'open', size, agent);
    sessions.start(two, 'open', size, agent);
    expect(sessions.open).toEqual([one, two]);
    await Promise.all([until('ready', one), until('ready', two)]);
    for (const path of [one, two]) {
      sessions.type(path, 'where\r');
      await until(`"cwd":"${path}"`, path);
    }
    const ids = [one, two].map((path) => said(path).match(/"--session-id","([\w-]{36})"/)?.[1]);
    expect(new Set(ids).size).toBe(2);
    expect(ids).not.toContain(undefined);
  });

  it('do not believe to be in the terminal the app was started from', async () => {
    const [path = ''] = folders;
    const env = {
      ...agent.env,
      TERM_PROGRAM: 'Another',
      TERM_PROGRAM_VERSION: '9',
      COLORTERM: '',
      TMUX: '/tmp/1',
    };
    sessions.start(path, 'open', size, { ...agent, env });
    await until('ready');
    sessions.type(path, 'where\r');
    await until('"terminal":["Dummy-Proof","","truecolor",null]');
  });

  it('receive a text of several lines as one message', async () => {
    const [path = ''] = folders;
    sessions.start(path, 'open', size, agent);
    await until('ready');
    expect(sessions.send(path, 'first\nsecond é')).toBe(true);
    await until('received ["first","second é"]');
    expect(said().match(/received/g)).toHaveLength(1);
  });

  it('receive nothing from the interface when the agent is not reading a message', async () => {
    const [path = ''] = folders;
    sessions.start(path, 'open', size, agent);
    expect(sessions.send(path, 'too soon')).toBe(false);
    await until('ready');
    // As on a screen that asks something: there, the end of a line is an answer.
    sessions.type(path, 'say "\\u001b[?25h\\u001b[?1000;2004lquestion"\r');
    await until('question\r');
    expect(sessions.send(path, 'yes\nno')).toBe(false);
    // It can come in two pieces.
    sessions.type(path, 'slowly ["\\u001b[?20","04h","back"]\r');
    // Not what was typed, which has the same word and comes back first.
    await vi.waitFor(() => expect(said()).toMatch(/back$/), { timeout: 5_000 });
    expect(events.filter((event) => 'data' in event && event.data.endsWith('\x1b[?20'))).toHaveLength(1);
    expect(sessions.send(path, 'hello')).toBe(true);
    await until('received ["hello"]');
    expect(said()).not.toMatch(/soon|yes/);
  });

  it('do not start once the app is leaving', async () => {
    const [one = '', two = ''] = folders;
    sessions.start(one, 'open', size, agent);
    await until('ready');
    const ending = sessions.end();
    sessions.start(two, 'open', size, agent);
    await ending;
    sessions.start(two, 'open', size, agent);
    expect(sessions.open).toEqual([]);
  });

  it('end with the app, even the agent that does not want to', async () => {
    const [one = '', two = ''] = folders;
    for (const path of [one, two]) {
      sessions.start(path, 'open', size, agent);
      await until('ready', path);
      sessions.type(path, 'where\r');
      await until('"pid"', path);
    }
    sessions.type(one, 'deaf\r');
    await until('deaf\r\r\ndeaf', one);
    const pids = [one, two].map((path) => Number(said(path).match(/"pid":(\d+)/)?.[1]));
    const alive = () => pids.map((pid) => isAlive(pid));
    expect(alive()).toEqual([true, true]);
    const ending = sessions.end(400);
    await vi.waitFor(() => expect(alive()).toEqual([true, false]), { timeout: 300 });
    await ending;
    await vi.waitFor(() => expect(alive()).toEqual([false, false]), { timeout: 1_000 });
  });

  it('stop the turn of the agent, not the agent', async () => {
    const [path = ''] = folders;
    sessions.start(path, 'open', size, agent);
    await until('ready');
    sessions.type(path, 'work\r');
    await until('working');
    sessions.stop(path);
    // Pressed twice, the key would mean something else.
    sessions.stop(path);
    await until('interrupted');
    expect(sessions.open).toEqual([path]);
    sessions.type(path, 'again\r');
    await until('received ["again"]');
    expect(said()).not.toContain('rewound');
  });

  it('are the same when a project is opened again, at its new size', async () => {
    const [path = ''] = folders;
    sessions.start(path, 'open', size, agent);
    await until('ready');
    sessions.start(path, 'open', { columns: 61, rows: 17 }, agent);
    await until('61x17');
    sessions.resize(path, { columns: 62, rows: 18 });
    await until('62x18');
    expect(said().match(/ready/g)).toHaveLength(1);
  });

  it('say when the agent leaves, then resume its conversation or start another', async () => {
    const [path = ''] = folders;
    const ids = () =>
      [...said().matchAll(/(--session-id|--resume)","([\w-]{36})"/g)].map((m) => [m[1], m[2]]);
    sessions.start(path, 'open', size, agent);
    for (const [round, how] of (['resume', 'new'] as const).entries()) {
      await vi.waitFor(() => expect(said().match(/ready/g)).toHaveLength(round + 1), { timeout: 4_000 });
      sessions.type(path, 'where\r');
      await vi.waitFor(() => expect(ids()).toHaveLength(round + 1), { timeout: 4_000 });
      sessions.type(path, 'bye\r');
      await vi.waitFor(() => expect(ends()).toBe(round + 1), { timeout: 4_000 });
      expect(said()).toContain('goodbye');
      expect(sessions.open).toEqual([]);
      sessions.start(path, how, size, agent);
    }
    await vi.waitFor(() => expect(said().match(/ready/g)).toHaveLength(3), { timeout: 4_000 });
    sessions.type(path, 'where\r');
    await vi.waitFor(() => expect(ids()).toHaveLength(3), { timeout: 4_000 });
    const [first, second, third] = ids();
    expect(second).toEqual(['--resume', first?.[1]]);
    expect(third?.[0]).toBe('--session-id');
    expect(third?.[1]).not.toBe(first?.[1]);
  });

  it('refuse what is meant for a project that has none', () => {
    for (const act of [
      () => sessions.type('/nowhere', 'a'),
      () => sessions.send('/nowhere', 'a'),
      () => sessions.stop('/nowhere'),
      () => sessions.resize('/nowhere', size),
    ]) {
      expect(act).toThrow('No session');
    }
  });

  it('do not hide an agent that cannot start', async () => {
    const [path = ''] = folders;
    const gone = { ...agent, file: join(path, 'gone') };
    // Windows says it at once, the others start a process that ends.
    if (process.platform === 'win32') {
      expect(() => sessions.start(path, 'open', size, gone)).toThrow();
    } else {
      sessions.start(path, 'open', size, gone);
      await vi.waitFor(() => expect(ends()).toBe(1), { timeout: 4_000 });
    }
    expect(sessions.open).toEqual([]);
  });
});
