// The hooks in the hands of Codex: each event has the form that its documentation gives, and each answer the one it reads.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdir, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { note, type Project, planBatches, readState, startBatch, turnOf } from '@dummy-proof/engine';
import { answerFor, changesIn } from '@dummy-proof/plugin/codex';
import { describe, expect, it } from 'vitest';
import { box, goTo, node, pluginFolder, start, write } from './session.ts';

type Said = {
  exitCode: number | null;
  said: string;
  errors: string;
  answer: Record<string, unknown> | undefined;
};

/** The program of the hooks, in the hands of Codex. */
function tellRaw({ root }: Project, input: string) {
  const { DUMMY_PROOF_AGREEMENTS: _, CLAUDE_PROJECT_DIR: __, ...own } = process.env;
  return spawnSync(node, [join(pluginFolder, 'dist/hook.mjs')], {
    cwd: root,
    encoding: 'utf8',
    env: { ...own, DUMMY_PROOF_AGENT: 'codex' },
    input,
  });
}

/** What the program of the hooks answers to an event of Codex. */
function tell(project: Project, event: string, more: object = {}): Said {
  const input = {
    session_id: 's-1',
    cwd: project.root,
    hook_event_name: event,
    model: 'a-model',
    turn_id: 't-1',
    ...more,
  };
  const { status, stdout, stderr } = tellRaw(project, JSON.stringify(input));
  return { exitCode: status, said: stdout, errors: stderr, answer: stdout ? JSON.parse(stdout) : undefined };
}
const use = (project: Project, tool: string, input: object) =>
  tell(project, 'PreToolUse', { tool_name: tool, tool_use_id: 'u-1', tool_input: input });
const patch = (...lines: string[]) => ({
  command: ['*** Begin Patch', ...lines, '*** End Patch'].join('\n'),
});
const whyOf = ({ answer }: Said): string => {
  const its = Object(answer?.hookSpecificOutput) as Record<string, unknown>;
  return its.permissionDecision === 'deny' ? String(its.permissionDecisionReason) : '';
};

describe('a patch', () => {
  it('names each file that it adds, changes, moves and takes away, and what each one will hold', () => {
    const { command } = patch(
      '*** Add File: docs/a.md',
      '+# A',
      '+',
      '*** Update File: src/b.js',
      '*** Move to: src/c.js',
      '@@ the start',
      ' one',
      '-two',
      '+2',
      ' three',
      '*** Delete File: my notes.txt',
    );
    const changes = changesIn(command);
    expect(changes.map(({ path }) => path)).toEqual(['docs/a.md', 'src/b.js', 'src/c.js', 'my notes.txt']);
    const [added, updated, moved, gone] = changes.map(({ after }) => after);
    expect(added?.('')).toBe('# A\n\n');
    for (const one of [updated, moved])
      expect(one?.('zero\none\ntwo\nthree\n')).toBe('zero\none\n2\nthree\n');
    // Not there, or there twice: nobody can say from here.
    for (const text of ['', 'one\ntwo\nthree\none\ntwo\nthree\n']) expect(updated?.(text)).toBeUndefined();
    expect(gone).toBeUndefined();
  });

  it('is refused when one of its files is out of the stage, wherever it is in it', async () => {
    const project = await start();
    const story = ['*** Add File: docs/history.md', '+Once'];
    expect(use(project, 'apply_patch', patch(...story)).said).toBe('');
    for (const other of [
      ['*** Add File: src/a.js', '+export {};'],
      ['*** Update File: src/a.js', '@@', '-a', '+b'],
      ['*** Delete File: src/a.js'],
      ['  *** Add File: src/a.js  ', '+export {};'],
    ]) {
      const refused = use(project, 'apply_patch', patch(...story, ...other));
      expect(refused.exitCode).toBe(0);
      expect(whyOf(refused)).toContain('"src/a.js" is not written now. The project is at the stage 0');
      expect(refused.answer).toEqual({
        hookSpecificOutput: {
          hookEventName: 'PreToolUse',
          permissionDecision: 'deny',
          permissionDecisionReason: expect.any(String),
        },
      });
    }
    const moved = patch(
      '*** Update File: docs/history.md',
      '*** Move to: .dummy-proof/state.json',
      '@@',
      '-a',
      '+b',
    );
    expect(whyOf(use(project, 'apply_patch', moved))).toContain('.dummy-proof/ belongs to the engine');
    for (const nothing of [{}, { command: 3 }, { command: 'a new form of patch' }])
      expect(whyOf(use(project, 'apply_patch', nothing))).toContain('names no file');
  });

  it('is refused too when a command of the shell gives it', async () => {
    const project = await start();
    const { command } = patch('*** Add File: src/a.js', '+export {};');
    for (const tool of ['Bash', 'exec_command'])
      expect(whyOf(use(project, tool, { command: `apply_patch <<'EOF'\n${command}\nEOF` }))).toContain(
        '"src/a.js"',
      );
  });

  // Windows takes some twenty seconds to say that nobody is there, and would sign in to who is.
  it.runIf(process.platform === 'win32')(
    'is refused on another computer, that nobody looks at',
    { timeout: 60_000 },
    async () => {
      const project = await start();
      const line = patch('*** Update File: \\\\192.0.2.1\\share\\a.md', '@@', '-a', '+b');
      const beside = patch('*** Update File: a.md', '@@', '-a', '+b');
      const moved = { command: `cd '//192.0.2.2/share' && apply_patch <<'EOF'\n${beside.command}\nEOF` };
      const from = performance.now();
      expect(whyOf(use(project, 'apply_patch', line))).toContain('Nobody can say from here where');
      expect(whyOf(use(project, 'Bash', moved))).toContain('Nobody can say from here where');
      expect(performance.now() - from).toBeLessThan(15_000);
    },
  );

  it('is read from the folder that the command goes to before it', async () => {
    const project = await start();
    const { command } = patch('*** Add File: history.md', '+# The idea');
    const given = (before: string) =>
      whyOf(use(project, 'Bash', { command: `${before}apply_patch <<'EOF'\n${command}\nEOF` }));
    expect(given('')).toContain('"history.md"');
    for (const before of [
      'cd docs && ',
      'cd "docs"; ',
      "cd 'docs'\n",
      'cd . && cd docs && ',
      `cd ${project.root}/docs && `,
    ])
      expect(given(before), before).toBe('');
    expect(given('cd src && ')).toContain('"src/history.md"');
    // The tool can be told its folder too.
    const [bare, inDocs] = [`apply_patch <<'EOF'\n${command}\nEOF`, { workdir: 'docs' }];
    expect(whyOf(use(project, 'exec_command', { command: bare, ...inDocs }))).toBe('');
    expect(whyOf(use(project, 'exec_command', { command: `cd .. && ${bare}`, ...inDocs }))).toContain(
      '"history.md"',
    );
    // The folder of a patch is said before it, and not in what it writes.
    const text = patch('*** Add File: history.md', '+cd docs && ls').command;
    expect(whyOf(use(project, 'Bash', { command: `apply_patch <<'EOF'\n${text}\nEOF` }))).toContain(
      '"history.md"',
    );
  });
});

describe('the other events', () => {
  it('hold its commands, and the tools of the other servers, out of the state', async () => {
    const project = await start();
    expect(whyOf(use(project, 'exec_command', { command: 'rm -rf .dummy-proof' }))).toContain(
      'belongs to the engine',
    );
    expect(whyOf(use(project, 'mcp__files__write', { path: '.dummy-proof/state.json' }))).toContain(
      'belongs to',
    );
    expect(use(project, 'Bash', { command: 'ls' }).said).toBe('');
    // It asks on the page of the app, and starts no other agent: the ones of this plugin are not there.
    expect(whyOf(use(project, 'request_user_input', {}))).toContain('with the tool "ask"');
    expect(whyOf(use(project, 'spawn_agent', { message: 'Review' }))).toContain('works in series');
  });

  it('know the tools of the state by the name of their server', async () => {
    const project = await start();
    await goTo(project, 4);
    await note(project, 'UserPromptSubmit', { asks: true });
    // A question lets it look, and nothing else.
    expect(use(project, 'mcp__dummy_proof__state', {}).said).toBe('');
    expect(whyOf(use(project, 'mcp__dummy_proof__prove', { box: 'brief' }))).toContain('This is a question');
    expect(whyOf(use(project, 'mcp__another__state', {}))).toContain('This is a question');
  });

  it('note on the batch at work that it made it, with its model, and no other agent beside it', async () => {
    const project = await start();
    await goTo(project, 4);
    await planBatches(project, [
      { id: '0001-dates', adr: 'docs/adr/0001.md', tests: ['test/dates.test.ts'] },
    ]);
    await startBatch(project, '0001-dates', [box('suite')]);
    const plan = () => readFile(join(project.root, '.dummy-proof/batches/0001-dates/batch.yaml'), 'utf8');
    expect(await plan()).toContain('work: sub-agents');
    use(project, 'mcp__dummy_proof__prove', { box: 'suite' });
    expect(await plan()).toMatch(/work: in-series[\s\S]*agent: codex[\s\S]*model: a-model/);
  });

  it('do not let it stop with an empty box, and send it back with its name', async () => {
    const project = await start();
    const { answer } = tell(project, 'Stop', { stop_hook_active: false, last_assistant_message: 'Done' });
    expect(answer).toMatchObject({ decision: 'block', reason: expect.stringContaining('brief') });
    expect(Object.keys(answer ?? {})).toEqual(['decision', 'reason']);
  });

  it('tell it where the project is when it starts, and which file leads its stage', async () => {
    const project = await start();
    const { answer } = tell(project, 'SessionStart', { source: 'startup' });
    const words = String(Object(answer?.hookSpecificOutput).additionalContext);
    expect(words).toContain(`The file ${join(pluginFolder, 'skills/kickoff/SKILL.md')} leads this stage.`);
    expect(words).toContain('In series: you play each role in this session');
    expect(words).not.toContain('The skill "');
    expect((await turnOf(project))?.event).toBe('SessionStart');
  });

  it('say after a command what it changed that the stage does not allow', async () => {
    const project = await start(box('brief'));
    execFileSync('git', ['init', '-q'], { cwd: project.root });
    tell(project, 'SessionStart', { source: 'startup' });
    await write(project, 'src/a.js');
    const { answer } = tell(project, 'PostToolUse', { tool_name: 'Bash', tool_input: {}, tool_response: '' });
    expect(answer).toMatchObject({
      hookSpecificOutput: {
        hookEventName: 'PostToolUse',
        additionalContext: expect.stringContaining('src/a.js'),
      },
    });
    expect((await readState(project)).stage).toBe(0);
  });

  it('hold a tool back when they fail themselves, and nothing else', async () => {
    const project = await start();
    // No system has such a name: whoever looks for the file fails.
    const failed = use(project, 'apply_patch', patch('*** Add File: docs/a\0.md', '+A'));
    expect(failed).toMatchObject({ exitCode: 2, said: '' });
    expect(failed.errors).toContain('Dummy-Proof could not check this');
    // Not even what is asked can be read.
    const { status, stdout, stderr } = tellRaw(project, 'an event of another form');
    expect({ status, stdout }).toEqual({ status: 2, stdout: '' });
    expect(stderr).toContain('Dummy-Proof could not check this');
    const person = join(project.root, '.dummy-proof/person.jsonl');
    await rm(person, { force: true });
    await mkdir(person);
    expect(tell(project, 'Stop', { stop_hook_active: false })).toMatchObject({ exitCode: 1, said: '' });
  });

  it('answer with nothing that is not of its answers', async () => {
    const project = await start();
    for (const event of ['PreCompact', 'UserPromptSubmit', 'PermissionRequest', 'SubagentStop', 'Interrupt'])
      expect(tell(project, event, { trigger: 'auto', prompt: 'Go on' })).toMatchObject({
        exitCode: 0,
        said: '',
      });
    // The other agent is told that a tool of the plugin can run. This one is given a refusal, or nothing.
    const allowed = { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'allow' } };
    const input = { hook_event_name: 'PreToolUse' };
    expect(answerFor(input, allowed)).toBeUndefined();
    const denied = { hookSpecificOutput: { ...allowed.hookSpecificOutput, permissionDecision: 'deny' } };
    expect(answerFor(input, denied)).toEqual(denied);
  });
});
