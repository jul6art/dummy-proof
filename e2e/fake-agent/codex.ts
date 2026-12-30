// Stands in for Codex, after its documentation (hooks, configuration and MCP, read on 2026-12-27). It reads its command line
// as the real one does, and nothing of the settings of this computer.
// DUMMY_PROOF_FAKE_AGENT_SCENARIO names a JSON file, a list of steps played in order. Each one prints a line:
//   { "patch": "*** Begin Patch…" }        has a patch applied, if no hook refuses it. Only the files that it adds are written
//   { "run": "ls" }                        runs a command, if no hook refuses it
//   { "call": "prove", "input": {…} }      calls a tool of the server "dummy_proof", if no hook refuses it
//   { "stop": true }                       ends its turn, if no hook sends it back
//   { "event": "SessionStart", "with": {} } tells the hooks of anything else
//   { "tools": true }                      lists the tools of the server
// Without this file, it holds a conversation in its terminal, see talk.ts.
import { execSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { Client, run } from './plugin.ts';
import { talk } from './talk.ts';

type Json = Record<string, unknown>;

/** A value of its settings: the part of TOML that a command line has. */
function read(toml: string): unknown {
  const names = /("(?:[^"\\]|\\.)*")|([\w-]+)\s*=/g;
  return JSON.parse(toml.replace(names, (_, text, name) => text ?? `"${name}":`));
}

const settings = new Map<string, unknown>();
const words = process.argv.slice(2);
/** It names its conversations by itself, or goes on with the one that it is given. */
const conversation = words[0] === 'resume' ? words[1] : randomUUID();
/** What is left of the line once its options are read. */
const prompt = words.slice(words[0] === 'resume' ? 2 : 0).find((word, i, all) => {
  return !word.startsWith('-') && !/^(-c|--model)$/.test(all[i - 1] ?? '');
});
for (const [i, option] of process.argv.entries()) {
  if (option !== '-c') continue;
  const [, name = '', value = ''] = /^([^=]+)=(.*)$/s.exec(process.argv[i + 1] ?? '') ?? [];
  settings.set(name, read(value));
}

/** What reads its lines: on Windows, the shell of the system, that is given them as they are, between quotes. */
const shell = (line: string): [file: string, args: string[]] =>
  process.platform === 'win32' ? ['cmd.exe', ['/C', `"${line}"`]] : ['/bin/sh', ['-c', line]];

interface Hook {
  matcher?: string;
  hooks: { type: string; command: string; timeout?: number }[];
}

/** The person trusts its hooks in "/hooks": until then, it goes on without them and says so. Here, a file says that they did. */
const trust = process.env.DUMMY_PROOF_FAKE_CODEX_TRUST;
const isTrusted = () => !trust || existsSync(trust);
const commands = {
  '/hooks': () => {
    if (trust) writeFileSync(trust, '');
    return 'the hooks are trusted';
  },
  // No turn begins with it, and its hooks are told of nothing.
  '/model': () => 'a menu of models',
};

/** Tells its hooks of an event. A refusal says why, and the rest is what they add for the agent. */
async function tell(event: string, about: Json): Promise<{ refused?: string; context?: string }> {
  const input = {
    session_id: conversation,
    cwd: process.cwd(),
    hook_event_name: event,
    model: 'fake',
    turn_id: 't-1',
    ...about,
  };
  const outcome: { refused?: string; context?: string } = {};
  if (!isTrusted()) return outcome;
  for (const { matcher, hooks } of (settings.get(`hooks.${event}`) ?? []) as Hook[]) {
    if (matcher && !new RegExp(matcher).test(String(about.tool_name))) continue;
    for (const { command, timeout = 600 } of hooks) {
      const how = {
        ...{ cwd: process.cwd(), env: process.env, timeout: timeout * 1_000 },
        windowsVerbatimArguments: true,
      };
      const { printed, errors, code } = await run(...shell(command), how, input);
      if (code === 2) outcome.refused = errors;
      // It lets the tool go on when a hook fails.
      if (code !== 0 || !printed) continue;
      const said = JSON.parse(printed) as Json;
      const its = Object(said.hookSpecificOutput) as Json;
      if (its.hookEventName !== undefined && its.hookEventName !== event) throw new Error('another event');
      if (its.permissionDecision === 'deny') outcome.refused = String(its.permissionDecisionReason);
      if (said.decision === 'block') outcome.refused = String(said.reason);
      if (typeof its.additionalContext === 'string') outcome.context = its.additionalContext;
    }
  }
  return outcome;
}

let client: Client | undefined;
function server(): Client {
  const its = (name: string) => settings.get(`mcp_servers.dummy_proof.${name}`);
  // A server has the variables that its settings name, and what a program needs to start.
  const names = ['PATH', 'HOME', 'SYSTEMROOT', 'TEMP', ...((its('env_vars') ?? []) as string[])];
  const env = {
    ...Object.fromEntries(names.map((name) => [name, process.env[name]])),
    ...Object(its('env')),
  };
  client ??= new Client(String(its('command')), its('args') as string[], { cwd: process.cwd(), env });
  return client;
}

/** Uses a tool, when no hook refuses it, and tells them what it did. */
async function use(tool: string, input: Json, does: () => Promise<string>): Promise<string> {
  const about = { tool_name: tool, tool_use_id: 'u-1', tool_input: input };
  const { refused } = await tell('PreToolUse', about);
  if (refused !== undefined) return `refused: ${refused}`;
  const done = await does();
  const { context } = await tell('PostToolUse', { ...about, tool_response: done });
  return context ? `${done}\n${context}` : done;
}

async function act(step: Json): Promise<string> {
  const { patch, run: command, call, event } = step;
  if (typeof patch === 'string')
    return use('apply_patch', { command: patch }, async () => {
      for (const [, path = '', body = ''] of patch.matchAll(/^\*\*\* Add File: (.*)\n((?:\+.*\n)*)/gm)) {
        await mkdir(dirname(resolve(path)), { recursive: true });
        await writeFile(path, body.replace(/^\+/gm, ''));
      }
      return 'done';
    });
  if (typeof command === 'string')
    return use('Bash', { command }, async () => {
      execSync(command, { stdio: 'ignore' });
      return 'done';
    });
  if (typeof call === 'string') {
    const input = Object(step.input) as Json;
    return use(`mcp__dummy_proof__${call}`, input, async () =>
      JSON.stringify(await server().request('tools/call', { name: call, arguments: input })),
    );
  }
  if (step.tools) return JSON.stringify(await server().request('tools/list', {}));
  const said = await tell(step.stop ? 'Stop' : String(event), Object(step.with) as Json);
  if (said.refused !== undefined) return `refused: ${said.refused}`;
  return said.context ?? (step.stop ? 'stopped' : 'told');
}

if (process.argv.includes('--version')) {
  // No real version is this one, and it is among the ones that the app takes for tried.
  console.log('codex-cli 0.999.0');
} else if (!process.env.DUMMY_PROOF_FAKE_AGENT_SCENARIO) {
  const model = words[words.indexOf('--model') + 1];
  const effort = settings.get('model_reasoning_effort');
  const chosen = [...(words.includes('--model') ? [model] : []), ...(effort ? [effort] : [])];
  const what = chosen.length > 0 ? ` with ${chosen.join(', ')}` : '';
  const resumed = words[0] === 'resume' ? `${conversation}${what}` : undefined;
  // It starts its servers before anything else.
  if (settings.has('mcp_servers.dummy_proof.command')) server();
  // Its theme has the sixteen first colours of the terminal, and it chooses the ones behind a text by itself.
  const theme = settings.get('tui.theme') === 'ansi' ? 'ansi' : 'none';
  const [quiet, own] = [`${theme}:blackBright`, `${theme}:cyan`];
  const look = () => ({
    isWhole: settings.get('tui.alternate_screen') === 'always',
    colours: {
      claude: own,
      inactive: quiet,
      promptBorder: quiet,
      success: `${theme}:green`,
      userMessageBackground: 'ansi256(236)',
      diffRemoved: 'ansi256(52)',
      diffAdded: 'ansi256(22)',
      diffAddedWord: 'ansi256(28)',
    },
    search: { key: '\x1bOR' },
  });
  const hasState = JSON.stringify(settings.get('tui.terminal_title')) === '["run-state"]';
  const says = (isAtWork: boolean) => {
    if (hasState) process.stdout.write(`\x1b]0;${isAtWork ? 'Working' : 'Ready'}\x07`);
  };
  talk({ act, prompt, resumed, commands, look, says, close: () => client?.close() });
} else {
  const steps = JSON.parse(
    await readFile(String(process.env.DUMMY_PROOF_FAKE_AGENT_SCENARIO), 'utf8'),
  ) as Json[];
  for (const step of steps) console.log(typeof step.say === 'string' ? step.say : await act(step));
  client?.close();
}
