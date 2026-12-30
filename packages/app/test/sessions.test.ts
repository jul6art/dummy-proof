import { mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ModelChoice } from '@dummy-proof/engine';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { claudeCode, codex } from '../electron/adapters.ts';
import type { SessionEvent } from '../electron/api.ts';
import { asPaste, checkKeys, checkSize, checkText, endOf, Sessions } from '../electron/sessions.ts';
import { patience } from './patience.ts';

/** What is written in the terminals, and when. */
const writes = vi.hoisted((): { keys: string; at: number }[] => []);
vi.mock('node-pty', async (original) => {
  const real = await original<typeof import('node-pty')>();
  return {
    ...real,
    spawn: (...how: Parameters<typeof real.spawn>) => {
      const terminal = real.spawn(...how);
      const write = terminal.write.bind(terminal);
      terminal.write = (keys: string) => {
        writes.push({ keys, at: performance.now() });
        write(keys);
      };
      return terminal;
    },
  };
});

const { argumentsOf } = claudeCode;

describe('the command of a session', () => {
  const files = { plugin: '/app/plugin', settings: '/data/session.json', display: 'modern' as const };

  it('is the agent with three options, and no other', () => {
    for (const nothing of [undefined, {}, { chosen: {} }])
      expect(argumentsOf({ ...files, env: {} }, 'some-id', false, nothing)).toEqual([
        '--plugin-dir',
        '/app/plugin',
        '--settings',
        '/data/session.json',
        '--session-id',
        'some-id',
      ]);
  });

  it('has the model and the effort that the person chose, and nothing more than what they chose', () => {
    const added = (chosen: ModelChoice, isResumed = false) => {
      const all = argumentsOf({ ...files, env: {} }, 'some-id', isResumed, {
        chosen,
        lead: { skill: 'kickoff' },
      });
      const usual = argumentsOf({ ...files, env: {} }, 'some-id', isResumed, { lead: { skill: 'kickoff' } });
      expect([...all.slice(0, 4), ...all.slice(-3)]).toEqual(usual);
      return all.slice(4, -3);
    };
    for (const isResumed of [false, true]) {
      expect(added({ model: 'opus', effort: 'high' }, isResumed)).toEqual([
        '--model',
        'opus',
        '--effort',
        'high',
      ]);
      expect(added({ model: 'haiku' }, isResumed)).toEqual(['--model', 'haiku']);
      expect(added({ effort: 'low' }, isResumed)).toEqual(['--effort', 'low']);
    }
  });

  it('begins with a message, and what the person opened is for the plugin to let it read', () => {
    const all = argumentsOf({ ...files, env: {} }, 'some-id', false, {
      lead: { skill: 'kickoff', about: 'model' },
    });
    // It is a message, and not the value of an option.
    expect(all.slice(-3)).toEqual(['--session-id', 'some-id', '/dummy-proof:kickoff model']);
    expect(all).toHaveLength(7);
  });

  it('asks for the same conversation when it is resumed', () => {
    expect(argumentsOf({ ...files, env: {} }, 'some-id', true).slice(4)).toEqual(['--resume', 'some-id']);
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

it('keeps the end of what was printed, from the start of a line, with the modes that were on', () => {
  expect(endOf('a\nb\nc', 3)).toBe('a\nb\nc');
  expect(endOf('one\ntwo\nthree', 6)).toBe('three');
  // A paste is marked since the first line, and the mouse is not followed any more.
  const first = '\x1b[?2004;1000h\x1b[?1000l one\n';
  const cut = endOf(`${first}two two\nthree`, 6);
  expect(cut).toBe('\x1b[?2004h\x1b[?1000lthree');
  expect(endOf(`${cut}\n\x1b[?2004l four four four\nfive`, 5)).toBe('\x1b[?2004l\x1b[?1000lfive');
  expect(endOf('x'.repeat(21), 10)).toBe('x'.repeat(10));
});

it('keeps the screen of an agent that draws all over it, and ends no line', () => {
  const cell = (n: number) => `\x1b[${(n % 40) + 1};1H${String(n).padStart(6, '0')}`;
  const drawn = Array.from({ length: 5_000 }, (_, n) => cell(n)).join('');
  // Its only end of a line is far after: all that comes before it would be lost.
  const kept = endOf(`\x1b[?1049;1000;1006h${drawn}\r\nend`, 20_000);
  expect(kept.replaceAll('\x1b', '^')).toMatch(/^\^\[\?1049h\^\[\?1000h\^\[\?1006h\^\[\d+;1H\d{6}\^/);
  expect(kept.length).toBeGreaterThan(19_900);
  expect(kept.endsWith(`${cell(4_999)}\r\nend`)).toBe(true);
});

describe('the sessions', () => {
  const agent = {
    file: fileURLToPath(
      new URL(
        `../../../e2e/fake-agent/bin/claude${process.platform === 'win32' ? '.cmd' : ''}`,
        import.meta.url,
      ),
    ),
    env: { ...process.env, DUMMY_PROOF_NODE: process.execPath },
    adapter: claudeCode,
  };
  const size = { columns: 100, rows: 30 };
  let folders: string[];
  let events: SessionEvent[];
  let sessions: Sessions;
  beforeEach(() => {
    folders = ['one', 'two'].map((name) => realpathSync.native(mkdtempSync(join(tmpdir(), `${name}-`))));
    events = [];
    sessions = new Sessions(
      {
        plugin: '/app/plugin',
        settings: '/data/session.json',
        env: { DUMMY_PROOF_RUNTIME: '/app' },
        display: 'modern',
      },
      (event) => events.push(event),
    );
  });
  afterEach(async () => {
    await sessions.end();
    await vi.waitFor(() => expect(sessions.open).toEqual([]));
    for (const folder of folders) rmSync(folder, { recursive: true, force: true, maxRetries: 10 });
  });

  const said = (path = folders[0]) =>
    events.flatMap((event) => (event.path === path && 'data' in event ? [event.data] : [])).join('');
  const until = (text: string, path = folders[0]) =>
    vi.waitFor(() => expect(said(path)).toContain(text), { timeout: 4_000 * patience });
  /** The app stops at once an agent that does not leave. Windows does it by itself, after five seconds. */
  const stopped = process.platform === 'win32' ? 16_000 : 1_000;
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
      await until(`"cwd":${JSON.stringify(path)}`, path);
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

  // Windows looks in the current folder first, and an agent of npm is a script that starts "node" by its name.
  it.runIf(process.platform === 'win32')('start no program that is in the project', async () => {
    const [path = '', bin = ''] = folders;
    writeFileSync(join(path, 'node.cmd'), '@echo planted\r\n');
    const file = join(bin, 'claude.cmd');
    const program = fileURLToPath(new URL('../../../e2e/fake-agent/agent.ts', import.meta.url));
    writeFileSync(file, `@node "${program}" %*\r\n`);
    sessions.start(path, 'open', size, { ...agent, file });
    await vi.waitFor(() => expect(said()).toMatch(/ready|planted/), { timeout: 4_000 * patience });
    expect(said()).not.toContain('planted');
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
    // It can come in two pieces. A machine that has a lot to do gives them as one: it is said again until it is cut.
    const isCut = () => events.some((event) => 'data' in event && event.data.endsWith('\x1b[?20'));
    for (let left = 5; !isCut() && left > 0; left--) {
      const before = said().length;
      sessions.type(path, 'slowly ["\\u001b[?2004l","\\u001b[?20","04h","back"]\r');
      // Not what was typed, which has the same word and comes back first.
      await vi.waitFor(() => expect(said().slice(before)).toMatch(/back$/), { timeout: 5_000 * patience });
    }
    expect(isCut()).toBe(true);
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
    // What was typed, and what it answers.
    await vi.waitFor(() => expect(said(one)).toMatch(/deaf\r+\ndeaf/), { timeout: 4_000 * patience });
    const pids = [one, two].map((path) => Number(said(path).match(/"pid":(\d+)/)?.[1]));
    const alive = () => pids.map((pid) => isAlive(pid));
    expect(alive()).toEqual([true, true]);
    // The time that the app gives them: a computer that has a lot to do needs more than an instant to end the first one.
    const ending = sessions.end(2_000);
    await vi.waitFor(() => expect(alive()).toEqual([true, false]), { timeout: 1_800 });
    await ending;
    await vi.waitFor(() => expect(alive()).toEqual([false, false]), { timeout: stopped });
  });

  // An agent of npm is started by a shell there, and who comes to a terminal that is closed is told of nothing.
  it.runIf(process.platform === 'win32')('tell to leave the agent that is still on its way', async () => {
    const [path = '', bin = ''] = folders;
    const slow = `const { writeFileSync } = require('node:fs');
      writeFileSync(${JSON.stringify(join(bin, 'pid'))}, String(process.pid));
      process.on('SIGHUP', () => {
        writeFileSync(${JSON.stringify(join(bin, 'told'))}, '');
        process.exit();
      });
      process.stdin.resume();
      setTimeout(() => process.stdout.write('\\x1b[?2004h'), 500);`;
    writeFileSync(join(bin, 'agent.cjs'), slow);
    writeFileSync(join(bin, 'claude.cmd'), `@"${process.execPath}" "%~dp0agent.cjs"\r\n`);
    sessions.start(path, 'open', size, { ...agent, file: join(bin, 'claude.cmd') });
    await sessions.end();
    await vi.waitFor(() => expect(readdirSync(bin)).toContain('told'), { timeout: 4_000 });
    const pid = Number(readFileSync(join(bin, 'pid'), 'utf8'));
    await vi.waitFor(() => expect(isAlive(pid)).toBe(false), { timeout: stopped });
  });

  // On Windows, the library that holds a terminal falls with the whole app when it is told a second time to close it.
  it('end alone when their project leaves the list, and what they printed is forgotten', async () => {
    const [one = '', two = ''] = folders;
    for (const path of [one, two]) {
      sessions.start(path, 'open', size, agent);
      await until('ready', path);
    }
    await sessions.leave(one, stopped);
    expect(sessions.open).toEqual([two]);
    expect(ends(one)).toBe(1);
    expect(sessions.printed(one)).toBeUndefined();
    expect(sessions.printed(two)).toBeDefined();
    // Nothing runs there, and nobody has to know it before.
    await sessions.leave(one);
    // Added again, it starts as any other one.
    sessions.start(one, 'open', size, agent);
    await vi.waitFor(() => expect(sessions.printed(one)?.data).toContain('ready'), {
      timeout: 4_000 * patience,
    });
    expect(sessions.open.toSorted()).toEqual([one, two].toSorted());
  });

  it('are closed once, whoever asks for it again', async () => {
    const [path = ''] = folders;
    sessions.start(path, 'open', size, agent);
    await until('ready');
    const asked = [sessions.end(), sessions.end()];
    sessions.resize(path, { columns: 90, rows: 20 });
    await Promise.all(asked);
    await vi.waitFor(() => expect(sessions.open).toEqual([]), { timeout: stopped });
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

  it('press the key that stops it alone, and what comes right after in its order', async () => {
    const [path = ''] = folders;
    sessions.start(path, 'open', size, agent);
    await until('ready');
    for (const act of [() => sessions.stop(path), () => sessions.type(path, '\x1b')]) {
      sessions.type(path, 'work\r');
      await until('working');
      writes.length = 0;
      act();
      // The focus comes back to the terminal, that says it at once: read with it, the key would be lost.
      for (const keys of ['\x1b[I', 'a', 'b\r']) sessions.type(path, keys);
      expect(sessions.send(path, 'then this')).toBe(true);
      await until('received ["then this"]');
      expect(said()).toMatch(/interrupted[\s\S]*received \["ab"\][\s\S]*received \["then this"\]/);
      expect(writes.map(({ keys }) => keys)).toEqual([
        '\x1b',
        '\x1b[I',
        'a',
        'b\r',
        asPaste('then this'),
        '\r',
      ]);
      expect((writes[1]?.at ?? 0) - (writes[0]?.at ?? 0)).toBeGreaterThan(90);
      events = [];
    }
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

  it('keep what they printed, for another window, and nothing of the conversation before', async () => {
    const [one = '', two = ''] = folders;
    expect(sessions.printed(one)).toBeUndefined();
    sessions.start(one, 'open', size, agent);
    await until('ready');
    sessions.resize(one, { columns: 90, rows: 20 });
    await until('90x20');
    expect(sessions.printed(one)).toEqual({ data: said(), size: { columns: 90, rows: 20 }, isOver: false });
    expect(sessions.printed(two)).toBeUndefined();
    sessions.type(one, 'bye\r');
    await vi.waitFor(() => expect(ends()).toBe(1));
    const before = said();
    expect(sessions.printed(one)).toMatchObject({ data: before, isOver: true });
    // It goes on in the same terminal.
    sessions.start(one, 'resume', size, agent);
    expect(sessions.printed(one)).toMatchObject({ isOver: false });
    expect(sessions.printed(one)?.data.startsWith(before)).toBe(true);
    await vi.waitFor(() => expect(said().match(/ready/g)).toHaveLength(2), { timeout: 4_000 * patience });
    expect(sessions.printed(one)?.data).toBe(said());
    sessions.type(one, 'bye\r');
    await vi.waitFor(() => expect(ends()).toBe(2));
    const whole = said();
    sessions.start(one, 'new', size, agent);
    await vi.waitFor(() => expect(said().match(/ready/g)).toHaveLength(3), { timeout: 4_000 * patience });
    expect(whole + sessions.printed(one)?.data).toBe(said());
  });

  it('say when the agent begins to work, by the titles of its terminal, one of them cut in two', async () => {
    const [path = ''] = folders;
    const begins = vi.fn();
    sessions.begins = begins;
    const titled = { ...agent, adapter: { ...claudeCode, isAtWork: codex.isAtWork } as typeof codex };
    sessions.start(path, 'open', size, titled);
    await until('ready');
    // One that says nothing of its work, as the terminal of Windows gives.
    sessions.type(path, 'say "\\u001b]0;C:/codex.exe\\u0007untitled"\r');
    await until('\x07untitled');
    expect(sessions.hasWorked(path)).toBeUndefined();
    sessions.type(path, 'say "\\u001b]0;Ready\\u0007waits"\r');
    await until('\x07waits');
    expect(sessions.hasWorked(path)).toBe(false);
    expect(begins).not.toHaveBeenCalled();
    const turn = ['\x1b]0;Wor', 'king\x07', '\x1b]0;Thinking\x07', '\x1b]0;Ready\x07', 'over'];
    sessions.type(path, `slowly ${JSON.stringify(turn)}\r`);
    await until('\x07over');
    expect(begins).toHaveBeenCalledExactlyOnceWith(path);
    expect(sessions.hasWorked(path)).toBe(true);
    // Another one has not worked yet.
    sessions.type(path, 'bye\r');
    await vi.waitFor(() => expect(ends()).toBe(1), { timeout: 4_000 * patience });
    sessions.start(path, 'resume', size, titled);
    expect(sessions.hasWorked(path)).toBeUndefined();
  });

  it('say when the agent leaves, then resume its conversation or start another', async () => {
    const [path = ''] = folders;
    const ids = () =>
      [...said().matchAll(/(--session-id|--resume)","([\w-]{36})"/g)].map((m) => [m[1], m[2]]);
    sessions.start(path, 'open', size, agent);
    for (const [round, how] of (['resume', 'new'] as const).entries()) {
      await vi.waitFor(() => expect(said().match(/ready/g)).toHaveLength(round + 1), {
        timeout: 4_000 * patience,
      });
      sessions.type(path, 'where\r');
      await vi.waitFor(() => expect(ids()).toHaveLength(round + 1), { timeout: 4_000 * patience });
      sessions.type(path, 'bye\r');
      await vi.waitFor(() => expect(ends()).toBe(round + 1), { timeout: 4_000 * patience });
      expect(said()).toContain('goodbye');
      expect(sessions.open).toEqual([]);
      sessions.start(path, how, size, agent);
    }
    await vi.waitFor(() => expect(said().match(/ready/g)).toHaveLength(3), { timeout: 4_000 * patience });
    sessions.type(path, 'where\r');
    await vi.waitFor(() => expect(ids()).toHaveLength(3), { timeout: 4_000 * patience });
    const [first, second, third] = ids();
    expect(second).toEqual(['--resume', first?.[1]]);
    expect(third?.[0]).toBe('--session-id');
    expect(third?.[1]).not.toBe(first?.[1]);
  });

  it('start again with something else, and go on with their conversation, without an end to be seen', async () => {
    const [path = ''] = folders;
    const commands = () =>
      [...said().matchAll(/"args":(\[[^\]]*\])/g)].map((m) => JSON.parse(m[1] ?? '') as string[]);
    const isReady = (times: number) =>
      vi.waitFor(() => expect(said().match(/ready/g)).toHaveLength(times), { timeout: 4_000 * patience });
    const where = async (times: number) => {
      await isReady(times);
      sessions.type(path, 'where\r');
      await vi.waitFor(() => expect(commands()).toHaveLength(times), { timeout: 4_000 * patience });
      return commands().at(-1) ?? [];
    };
    expect(sessions.chosenFor(path)).toBeUndefined();
    sessions.start(path, 'open', { columns: 71, rows: 19 }, agent, {
      chosen: { effort: 'low' },
      lead: { skill: 'kickoff' },
    });
    expect(sessions.chosenFor(path)).toEqual({ effort: 'low' });
    const id = (await where(1)).at(-2) ?? '';
    let wasThere: boolean | undefined;
    const chosen = { model: 'opus', effort: 'high' } as const;
    await sessions.replace(path, 'resume', agent, async () => {
      // The other one has left: what it would still write is written.
      wasThere = sessions.open.includes(path);
      return { chosen };
    });
    expect(wasThere).toBe(false);
    expect(sessions.chosenFor(path)).toEqual(chosen);
    expect((await where(2)).slice(4)).toEqual(['--model', 'opus', '--effort', 'high', '--resume', id]);
    // As if the terminal was new: the conversation is printed again.
    expect(said().split('ready')[1]).toContain('\x1bc');
    // The agent began another conversation by itself, and says so. What is not the name of one is not used.
    const other = '0f8fad5b-d9cb-469f-a165-70867728950e';
    await sessions.replace(path, 'resume', agent, async () => ({ current: '--help' }));
    expect((await where(3)).slice(4)).toEqual(['--resume', id]);
    await sessions.replace(path, 'resume', agent, async () => ({ current: other }));
    expect((await where(4)).slice(4)).toEqual(['--resume', other]);
    // Nothing was said in it yet: there is no conversation to go on with.
    await sessions.replace(path, 'new', agent, async () => ({}));
    const last = (await where(5)).slice(4);
    expect(last).toEqual(['--session-id', expect.not.stringMatching(id)]);
    expect(ends()).toBe(0);
    expect(sessions.open).toEqual([path]);
  });

  it('go on with the same conversation twice, when the agent said nothing of itself in between', async () => {
    const [path = ''] = folders;
    const current = '0f8fad5b-d9cb-469f-a165-70867728950e';
    const its = {
      ...agent,
      adapter: {
        ...codex,
        // Its own words are for its own double: here, only what it goes on with is looked at.
        argumentsOf: (...[files, id, isResumed, beginning]: Parameters<typeof codex.argumentsOf>) =>
          codex.argumentsOf(files, id, isResumed, beginning).slice(0, isResumed ? 2 : 0),
      },
    };
    const commands = () =>
      [...said().matchAll(/"args":(\[[^\]]*\])/g)].map((m) => JSON.parse(m[1] ?? '') as string[]);
    const where = async (times: number) => {
      await vi.waitFor(() => expect(said().match(/ready/g)).toHaveLength(times), {
        timeout: 4_000 * patience,
      });
      sessions.type(path, 'where\r');
      await vi.waitFor(() => expect(commands()).toHaveLength(times), { timeout: 4_000 * patience });
      return commands().at(-1);
    };
    sessions.start(path, 'open', size, its);
    expect(sessions.goesOn(path)).toBe(false);
    await where(1);
    await sessions.replace(path, 'resume', its, async () => ({ current }));
    expect(await where(2)).toEqual(['resume', current]);
    expect(sessions.goesOn(path)).toBe(true);
    await sessions.replace(path, 'resume', its, async () => ({}));
    expect(await where(3)).toEqual(['resume', current]);
    await sessions.replace(path, 'new', its, async () => ({}));
    expect(sessions.goesOn(path)).toBe(false);
  });

  it('are over for the person when the one that takes over cannot start', async () => {
    const [path = ''] = folders;
    sessions.start(path, 'open', size, agent);
    await until('ready');
    sessions.type(path, 'deaf\r');
    await vi.waitFor(() => expect(said()).toMatch(/deaf\r+\ndeaf/), { timeout: 4_000 * patience });
    const failed = sessions.replace(path, 'resume', agent, () => Promise.reject(new Error('No')), 200);
    await expect(failed).rejects.toThrow('No');
    await vi.waitFor(() => expect(ends()).toBe(1), { timeout: stopped });
    expect(sessions.open).toEqual([]);
  });

  it('say the end of the one that stayed, when it leaves after all', async () => {
    const [path = ''] = folders;
    sessions.start(path, 'open', size, agent);
    await until('ready');
    // No time to leave: the next one does not start over it.
    await sessions.replace(path, 'resume', agent, async () => ({}), 0);
    await vi.waitFor(() => expect(ends()).toBe(1), { timeout: 5_000 * patience });
    expect(sessions.open).toEqual([]);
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

  it('know when the person is in the middle of a text', async () => {
    const [path = ''] = folders;
    sessions.start(path, 'open', size, agent);
    await until('ready');
    const after = (keys: string) => {
      sessions.type(path, keys);
      return sessions.isWriting(path);
    };
    expect(sessions.isWriting(path)).toBe(false);
    expect(after('a')).toBe(true);
    // What the terminal answers by itself, and the keys that write nothing, change nothing to it.
    expect(after('\x1b[I')).toBe(true);
    expect(after('\r')).toBe(false);
    for (const nothing of ['\x1b[I', '\x1b[?1;2c', '\x1b[A', '\x1bOP', '\x1b]11;rgb:0/0/0\x07']) {
      expect(after(nothing)).toBe(false);
    }
    // A backslash has Enter make a new line, typed key after key or not.
    expect(after('first \\')).toBe(true);
    expect(after('\r')).toBe(true);
    expect(after('\r')).toBe(false);
    expect(after('first\\\rsecond\\\r')).toBe(true);
    expect(after('\r')).toBe(false);
    // The lines of a paste are one text, that waits for its end.
    expect(after('\x1b[200~two\rlines\r\x1b[201~')).toBe(true);
    expect(after('\x03')).toBe(false);
    expect(after('sent\rand more')).toBe(true);
    // A key that answers the agent has no end: it does not hold the messages for ever.
    vi.spyOn(performance, 'now').mockReturnValue(performance.now() + 31_000);
    expect(sessions.isWriting(path)).toBe(false);
    vi.restoreAllMocks();
    expect(sessions.isWriting('/nowhere')).toBe(false);
  });

  it('do not hide an agent that cannot start', async () => {
    const [path = ''] = folders;
    const gone = { ...agent, file: join(path, 'gone') };
    // Windows says it at once, the others start a process that ends.
    if (process.platform === 'win32') {
      expect(() => sessions.start(path, 'open', size, gone)).toThrow();
    } else {
      sessions.start(path, 'open', size, gone);
      await vi.waitFor(() => expect(ends()).toBe(1), { timeout: 4_000 * patience });
    }
    expect(sessions.open).toEqual([]);
  });
});
