// Codex, as the app starts it: the fake one reads its command line, and the hooks and the server of the plugin answer it.
import { execFileSync, spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { type BoxTemplate, createProject, gaugeFile, note, type Project } from '@dummy-proof/engine';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type Adapter, type Beginning, claudeCode, codex, isConversation } from '../electron/adapters.ts';
import { findAgent, versionOf } from '../electron/agent.ts';

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const fakes = new Map<Adapter, string>([
  [claudeCode, here('../../../e2e/fake-agent/agent.ts')],
  [codex, here('../../../e2e/fake-agent/codex.ts')],
]);
const box = (id: string): BoxTemplate => ({
  id,
  label: { en: `The box ${id}`, fr: `La case ${id}` },
  expects: { type: 'file', path: `docs/${id}.md` },
});

let work: string;
let project: Project;
beforeEach(async () => {
  work = realpathSync.native(mkdtempSync(join(tmpdir(), "the agent's-")));
  const root = join(work, 'clinic');
  for (const one of [root, join(work, 'app')]) mkdirSync(one);
  execFileSync('git', ['init', '-q'], { cwd: root });
  project = await createProject(root, { documents: 'repository', checklist: [box('history'), box('sheet')] });
});
afterEach(() => rmSync(work, { recursive: true, force: true, maxRetries: 10 }));

/** Has a fake agent do these things, started as the app starts the real one. One line for each. */
function play(adapter: Adapter, steps: object[], beginning: Beginning = {}): string[] {
  const env = {
    DUMMY_PROOF_RUNTIME: process.execPath,
    DUMMY_PROOF_AGREEMENTS: join(work, 'app/agreements.json'),
    DUMMY_PROOF_GAUGES: join(work, 'app/gauges'),
  };
  // The app of the person can be in a folder whose name has a space.
  const files = {
    plugin: here(process.platform === 'win32' ? '../../plugin/dist/windows' : '../../plugin'),
    settings: join(work, 'app/session.json'),
    env,
    display: 'modern' as const,
  };
  writeFileSync(files.settings, JSON.stringify({ env }));
  const scenario = join(work, 'scenario.json');
  writeFileSync(scenario, JSON.stringify(steps.flatMap((step) => [step, { say: '\u001e' }])));
  const args = adapter.argumentsOf(files, 's-1', false, beginning);
  const { stdout, stderr, status } = spawnSync(process.execPath, [fakes.get(adapter) ?? '', ...args], {
    cwd: project.root,
    encoding: 'utf8',
    env: { ...process.env, ...env, ...adapter.env, DUMMY_PROOF_FAKE_AGENT_SCENARIO: scenario },
  });
  if (status !== 0) throw new Error(stderr);
  return stdout
    .split('\u001e\n')
    .slice(0, -1)
    .map((said) => said.trimEnd());
}
const patch = (path: string, ...lines: string[]) =>
  `*** Begin Patch\n*** Add File: ${path}\n${lines.map((line) => `+${line}\n`).join('')}*** End Patch`;

describe('Codex', () => {
  it('writes nothing out of its stage, and does not stop with an empty box', () => {
    const said = play(codex, [
      { event: 'SessionStart', with: { source: 'startup' } },
      { patch: patch('src/slots.js', 'export {};') },
      { run: 'touch .dummy-proof/state.json' },
      { patch: patch('docs/history.md', '# The idea', 'A clinic') },
      { stop: true },
    ]);
    expect(said[0]).toContain('Dummy-Proof leads this project through eight stages');
    expect(said[0]).toMatch(/The file \S.*[\\/]skills[\\/]kickoff[\\/]SKILL\.md leads this stage\./);
    expect(said[1]).toMatch(/^refused: "src\/slots\.js" is not written now/);
    expect(existsSync(join(project.root, 'src'))).toBe(false);
    expect(said[2]).toMatch(/^refused: \.dummy-proof\/ belongs to the engine/);
    expect(said[3]).toBe('done');
    expect(readFileSync(join(project.root, 'docs/history.md'), 'utf8')).toBe('# The idea\nA clinic\n');
    expect(said[4]).toMatch(/^refused: [\s\S]*- history: /);
  });

  it('says the name of its conversation and its model, for the app to go on with it', () => {
    const gauge = () => JSON.parse(readFileSync(join(work, 'app/gauges', gaugeFile(project.root)), 'utf8'));
    play(codex, [{ event: 'SessionStart', with: { source: 'startup' } }]);
    expect(gauge()).toEqual({ session: expect.any(String), model: 'fake' });
    expect(isConversation(gauge().session)).toBe(true);
    // They changed it in the middle, or began another one.
    play(codex, [{ event: 'UserPromptSubmit', with: { model: 'gpt-6-luna', session_id: 'another' } }]);
    expect(gauge()).toEqual({ session: 'another', model: 'gpt-6-luna' });
    // The one that has a status line says it there, and nowhere else.
    rmSync(join(work, 'app/gauges'), { recursive: true });
    play(claudeCode, [{ event: 'SessionStart', with: { source: 'startup' } }]);
    expect(existsSync(join(work, 'app/gauges'))).toBe(false);
  });

  it('is told of what a command left where the stage writes nothing', () => {
    const [, said = ''] = play(codex, [
      { event: 'SessionStart', with: { source: 'startup' } },
      { run: 'mkdir src && echo a > src/a.js' },
    ]);
    expect(said).toMatch(/^done\n[\s\S]*\["src\/a\.js"\]/);
  });

  it('is refused every tool of the state when its hooks did not run, and is told what the person does', async () => {
    await note(project, 'start');
    const steps = [{ call: 'state' }, { call: 'prove', input: { box: 'history' } }];
    for (const said of play(codex, steps)) {
      expect(said).toContain('too-soon');
      expect(said).toContain('The hooks of Dummy-Proof do not run in this session');
    }
    // The app reads it, and interrupts the agent.
    const journal = readFileSync(join(project.root, '.dummy-proof/journal.jsonl'), 'utf8');
    expect(journal.match(/"session\/unheld"/g)).toHaveLength(steps.length);
    // The ones of the session before say nothing of this one.
    play(codex, [{ event: 'SessionStart', with: { source: 'startup' } }]);
    expect(play(codex, steps)[0]).not.toContain('too-soon');
    await note(project, 'start');
    expect(play(codex, steps)[0]).toContain('too-soon');
    // The usual one can have them turned off by a setting, and there is nothing to approve in it.
    const said = play(claudeCode, steps)[0];
    expect(said).toContain('too-soon');
    expect(said).not.toContain('/hooks');
  });

  it('has the same answers of the same server as the other agent', () => {
    const steps = [
      { tools: true },
      { call: 'prove', input: { box: 'history' } },
      { call: 'prove', input: { box: 'nothing' } },
      { call: 'kit' },
      { call: 'readings' },
    ];
    const start = { event: 'SessionStart', with: { source: 'startup' } };
    const [theirs, others] = [play(claudeCode, steps), play(codex, [start, ...steps]).slice(1)];
    const plain = (said: string[]) => said.map((one) => one.replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, 'at'));
    expect(plain(others)).toEqual(plain(theirs));
    expect(theirs[0]).toContain('"name":"prove"');
    expect(theirs[1]).toContain('no-file');
  });
});

it('is given the names of its own models, and never one of another agent', () => {
  const files = {
    plugin: '/app/plugin',
    settings: '/data/session.json',
    env: {},
    display: 'modern' as const,
  };
  for (const adapter of [claudeCode, codex]) {
    const usual = adapter.argumentsOf(files, 'some-id', false);
    for (const other of [claudeCode, codex])
      for (const model of other.models) {
        const args = adapter.argumentsOf(files, 'some-id', false, { chosen: { model } });
        if (other === adapter) expect(args).toEqual(expect.arrayContaining(['--model', model]));
        else expect(args).toEqual(usual);
      }
    // Neither what is no name: it goes on a command line.
    for (const wrong of ['--settings', 'opus --settings', 'constructor', ''])
      expect(
        adapter.argumentsOf(files, 'some-id', false, { chosen: { model: wrong, effort: wrong } }),
      ).toEqual(usual);
  }
});

it('has the first agent draw with the theme of the plugin, or as it did, in the settings of its session', () => {
  expect(claudeCode.looksOf('modern')).toEqual({
    tui: 'fullscreen',
    theme: 'custom:dummy-proof:dummy-proof',
    maxProseWidth: 100,
  });
  expect(claudeCode.looksOf('classic')).toEqual({ tui: 'default' });
  // Its name is the one of the plugin, and of a file that is there.
  const manifest = JSON.parse(readFileSync(here('../../plugin/.claude-plugin/plugin.json'), 'utf8'));
  expect(manifest.name).toBe('dummy-proof');
  expect(existsSync(here('../../plugin/themes/dummy-proof.json'))).toBe(true);
});

describe('the command line of Codex', () => {
  const files = {
    plugin: '/app/plugin',
    settings: '/data/session.json',
    env: { DUMMY_PROOF_RUNTIME: '/app/run' },
    display: 'modern' as const,
  };
  const settingsIn = (args: string[]) =>
    args.flatMap((one, i) => (args[i - 1] === '-c' ? [one.slice(0, one.indexOf('='))] : []));

  it('gives it the server and the hooks for this session, and touches nothing of what the person has set', () => {
    const args = codex.argumentsOf(files, 'some-id', false);
    expect(args.filter((_, i) => i % 2 === 0)).toEqual(args.map(() => '-c').slice(args.length / 2));
    const names = settingsIn(args);
    // The rules of a project are in the file that the starter kit writes, and it reads only its own by itself.
    expect(args).toContain('project_doc_fallback_filenames=["CLAUDE.md"]');
    const others = names.filter((name) => name !== 'project_doc_fallback_filenames');
    expect(others.every((name) => /^(mcp_servers\.dummy_proof|hooks|tui)\./.test(name))).toBe(true);
    expect(names).toEqual(expect.arrayContaining(['hooks.PreToolUse', 'hooks.Stop']));
    expect(args).toContain('mcp_servers.dummy_proof.env_vars=["DUMMY_PROOF_RUNTIME", "DUMMY_PROOF_AGENT"]');
    // Its permissions, its sandbox and its trust in the hooks are for the person.
    expect(args.join(' ')).not.toMatch(/dangerously|yolo|bypass|trust|sandbox|approval|api_key|token|auth/i);
  });

  it('draws as the person chose: over the whole terminal in its colours, or line after line in their own', () => {
    const [modern, classic] = (['modern', 'classic'] as const).map((display) =>
      codex.argumentsOf({ ...files, display }, 'some-id', false),
    );
    const looks = (args: string[] = []) => args.filter((one) => one.startsWith('tui.'));
    expect(looks(modern)).toEqual([
      'tui.alternate_screen="always"',
      'tui.theme="ansi"',
      'tui.terminal_title=["run-state"]',
    ]);
    // The theme is the one that they chose in it.
    expect(looks(classic)).toEqual(['tui.alternate_screen="never"', 'tui.terminal_title=["run-state"]']);
    const others = (args: string[] = []) => args.filter((one) => one !== '-c' && !one.startsWith('tui.'));
    expect(others(modern)).toEqual(others(classic));
  });

  it('says whether it works in the title of its terminal, and any other title says nothing', () => {
    const said = (titles: string[]) => titles.map((title) => codex.isAtWork?.(title));
    expect(said(['Working', 'Thinking', 'Waiting', '● Working'])).toEqual([true, true, true, true]);
    expect(said(['Starting', 'Ready'])).toEqual([false, false]);
    expect(said(['', 'C:\\codex.exe', 'Working on it'])).toEqual([undefined, undefined, undefined]);
  });

  it('has the conversation that it says and the message, and no model of the other agent', () => {
    const usual = codex.argumentsOf(files, 'some-id', false);
    const chosen = { model: 'opus', effort: 'high' } as const;
    const words = `Read the file ${join('/app/plugin/skills/kickoff/SKILL.md')} and follow it.`;
    const lead = { skill: 'kickoff' };
    expect(codex.argumentsOf(files, 'some-id', false, { chosen, lead })).toEqual([...usual, words]);
    expect(codex.wordsOf({ ...lead, about: 'model' }, '/app/plugin')).toBe(
      `${words} In it, "$ARGUMENTS" is "model".`,
    );
    // Its own names, in its own words.
    expect(
      codex.argumentsOf(files, 'some-id', false, { chosen: { model: 'gpt-6.3-astra', effort: 'ultra' } }),
    ).toEqual(['--model', 'gpt-6.3-astra', '-c', 'model_reasoning_effort="ultra"', ...usual]);
    // The name that the app gave it is none of its own.
    expect(codex.argumentsOf(files, 'some-id', true)).toEqual(usual);
    const current = '0198c2f4-7f0e-7c31-9f0a-3f1f5e0a9b7c';
    expect(codex.argumentsOf(files, 'some-id', true, { current })).toEqual(['resume', current, ...usual]);
    // It comes from a file: what is no name of a conversation could be an option.
    for (const current of ['--dangerously-bypass-approvals-and-sandbox', '--last', 'its-own', ''])
      expect(codex.argumentsOf(files, 'some-id', true, { current })).toEqual(usual);
  });
});

it('is found by its own name, with its own words for its version', async () => {
  const isWindows = process.platform === 'win32';
  const end = isWindows ? '.cmd' : '';
  const bin = join(work, 'bin');
  mkdirSync(bin);
  for (const [name, says] of [
    ['claude', '2.1.7 (Claude Code)'],
    ['codex', 'codex-cli 0.150.1'],
  ] as const) {
    writeFileSync(
      join(bin, `${name}${end}`),
      isWindows ? `@echo ${says}\r\n` : `#!/bin/sh\necho "${says}"\n`,
    );
    chmodSync(join(bin, `${name}${end}`), 0o755);
  }
  expect(findAgent(bin, process.platform, codex)).toBe(join(bin, `codex${end}`));
  if (!isWindows) expect(findAgent(bin, 'win32', codex)).toBeUndefined();
  expect(await versionOf(join(bin, `codex${end}`), {}, undefined, codex)).toBe('0.150.1');
  expect(await versionOf(join(bin, `claude${end}`), {}, undefined, codex)).toBeUndefined();
});
