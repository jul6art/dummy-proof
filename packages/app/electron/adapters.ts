// What is of one agent and of no other: the names of its program, how it says its version, and what it is started with. The
// hooks, the state and the gates are the same behind each of them.
import { join } from 'node:path';
import { effortsOf, modelsOf } from '@dummy-proof/engine';
import { projectRules } from '@dummy-proof/engine/person';
import type { Display, NamedChoice } from './api.ts';
import { startLineOf } from './launcher.ts';

export interface Files {
  /** The plugin the agent loads for the session, and only for it. */
  plugin: string;
  /** The settings of the session, in the data of the app. */
  settings: string;
  /** What the app tells the plugin. It is in the settings too, above the ones of the project. */
  env: Record<string, string>;
  display: Display;
}

/** The name of a conversation, as the app makes them and as the agents say them. It goes on a command line. */
export const isConversation = (value: unknown): value is string =>
  typeof value === 'string' && /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/.test(value);

/** What the agent is asked to lead: a skill of the plugin, and what the person said of it on the launch screen. */
export interface Lead {
  skill: string;
  about?: string | undefined;
}

/** What a session starts with, beside how it starts. */
export interface Beginning {
  /** What a new conversation begins with. */
  lead?: Lead | undefined;
  /** What the person chose for this project, and for the stage that it is at. */
  chosen?: NamedChoice;
  /** The conversation to go on with, as the agent said it last: it can have begun another one by itself. */
  current?: string | undefined;
}

export interface Adapter {
  /** As its own documentation writes it. */
  name: string;
  /** Its contract was played with the real one, and each of its refusals was seen. Without that, nobody is offered it. */
  isProven: boolean;
  /** Its program, on Windows and on the other systems. */
  programs: { win32: string[]; other: string[] };
  /** The line that says its version. Anything else it prints can hold another number. */
  version: RegExp;
  /** The versions that it was tried with, as its plugin says them too: from the first one, up to the last one, not in it. */
  tried?: { from: string; before: string };
  /** The plugin gives it no agent for each role: it plays them one after the other. */
  isAlone: boolean;
  /** What the plugin is told of it. */
  env: Record<string, string>;
  /** Its models and its efforts, as its command line names them. The ones of another agent are nothing to it. */
  models: readonly string[];
  efforts: readonly string[];
  argumentsOf(files: Files, id: string, isResumed: boolean, beginning?: Beginning): string[];
  /** Its own settings for how it draws, by their names. */
  looksOf(display: Display): Record<string, string | number>;
  /**
   * Whether it works, by the title that it gives its terminal. Nothing when this title does not say. Missing when none of
   * its titles does.
   */
  isAtWork?(title: string): boolean | undefined;
  /** What the person approves in it before it runs it: another text is another approval. Missing when it asks for none. */
  toApprove?(files: Pick<Files, 'plugin'>): string;
  /** The message that has it lead something. */
  wordsOf(lead: Lead, plugin: string): string;
}

/** What was chosen by the names of this agent. A choice with the model of another one is not for it, whole. */
export function ofIts(
  its: Pick<Adapter, 'models' | 'efforts'>,
  { model, effort }: NamedChoice = {},
): NamedChoice {
  if (model !== undefined && !its.models.includes(model)) return {};
  const hasEffort = effort !== undefined && its.efforts.includes(effort);
  return { ...(model === undefined ? {} : { model }), ...(hasEffort ? { effort } : {}) };
}

/** A longer line is hard to read, in a large window. */
const mostColumns = 100;

const commandOf = ({ skill, about }: Lead): string => `/dummy-proof:${skill}${about ? ` ${about}` : ''}`;

/**
 * Three options, and the message that a new conversation starts with. The model and the effort come after them when the
 * person chose some for this project: otherwise they are the ones of the person, as the permissions always are. What they
 * opened out of the project is not here: an option for it would load the skills and the agents of that folder, when the
 * plugin lets the agent read it, and no more.
 */
export const claudeCode: Adapter = {
  name: 'Claude Code',
  isProven: true,
  isAlone: false,
  programs: { win32: ['claude.exe', 'claude.cmd'], other: ['claude'] },
  version: /^(\d+\.\d+\.\d+\S*) \(Claude Code\)$/m,
  tried: { from: '2.1.328', before: '3.0.0' },
  env: {},
  models: modelsOf['claude-code'],
  efforts: effortsOf['claude-code'],
  argumentsOf({ plugin, settings }, id, isResumed, { lead, chosen: all } = {}) {
    const { model, effort } = ofIts(claudeCode, all);
    const chosen = [...(model ? ['--model', model] : []), ...(effort ? ['--effort', effort] : [])];
    const start = [isResumed ? '--resume' : '--session-id', id];
    const own = ['--plugin-dir', plugin, '--settings', settings, ...chosen, ...start];
    return lead ? [...own, commandOf(lead)] : own;
  },
  // After its documentation (fullscreen and settings, read on 2026-12-28). They go in the settings of the session.
  looksOf: (display) =>
    display === 'classic'
      ? { tui: 'default' }
      : { tui: 'fullscreen', theme: 'custom:dummy-proof:dummy-proof', maxProseWidth: mostColumns },
  wordsOf: commandOf,
};

/** A value as TOML writes it: what a JSON text is made of, but for the names of a table. */
const toml = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(toml).join(', ')}]`;
  if (typeof value !== 'object' || value === null) return JSON.stringify(value);
  return `{ ${Object.entries(value)
    .map(([name, one]) => `${name} = ${toml(one)}`)
    .join(', ')} }`;
};

/** It has no skill of the plugin: it reads the file, where "$ARGUMENTS" is what comes with the name of a skill. */
const fileOf = ({ skill, about }: Lead, plugin: string): string =>
  `Read the file ${join(plugin, 'skills', skill, 'SKILL.md')} and follow it.${about ? ` In it, "$ARGUMENTS" is "${about}".` : ''}`;

/** The events that the plugin has a rule for, and the seconds that each one is given. */
const events: Record<string, number> = {
  SessionStart: 30,
  UserPromptSubmit: 30,
  PreToolUse: 30,
  PostToolUse: 30,
  PermissionRequest: 30,
  Stop: 60,
  SubagentStart: 30,
  SubagentStop: 30,
  Interrupt: 3,
  SessionEnd: 3,
};

/** The hooks of the plugin, in its settings. */
function hooksOf({ plugin }: Pick<Files, 'plugin'>): [name: string, value: unknown][] {
  const command = startLineOf('hook', plugin, 'codex');
  return Object.entries(events).map(([event, timeout]) => {
    // It would keep the half of a long text otherwise, and show its beginning.
    const more = event === 'SessionStart' ? { additionalContextLimit: 10_000 } : {};
    return [`hooks.${event}`, [{ hooks: [{ type: 'command', command, timeout, ...more }] }]];
  });
}

/**
 * Codex, after its documentation (hooks, configuration and command line, read on 2026-12-27), and as the contract found it
 * (0.180.0, on 2026-12-31). It loads no plugin for one
 * session: each of its settings is given on its command line instead, and nothing is written in the ones of the person. It
 * runs these hooks once the person has trusted them, in its own command "/hooks": nothing here does it for them.
 */
export const codex: Adapter = {
  name: 'Codex',
  isProven: true,
  isAlone: true,
  programs: { win32: ['codex.exe', 'codex.cmd'], other: ['codex'] },
  version: /^codex(?:-cli)? (\d+\.\d+\.\d+\S*)$/m,
  // Its command line is what it changes the most: the contract is played again with another one.
  tried: { from: '0.180.0', before: '1.0.0' },
  env: { DUMMY_PROOF_AGENT: 'codex' },
  models: modelsOf.codex,
  efforts: effortsOf.codex,
  argumentsOf({ plugin, env, display }, _id, isResumed, { lead, current, chosen: all } = {}) {
    const { model, effort } = ofIts(codex, all);
    const chosen = [
      ...(model ? ['--model', model] : []),
      ...(effort ? ['-c', `model_reasoning_effort=${toml(effort)}`] : []),
    ];
    const server = {
      ...(process.platform === 'win32'
        ? { command: env.DUMMY_PROOF_RUNTIME ?? 'node', env: { ELECTRON_RUN_AS_NODE: '1' } }
        : { command: join(plugin, 'launcher/run') }),
      args: [join(plugin, 'dist/server.mjs')],
      // A server is given the variables that its settings name, and no other.
      env_vars: [...Object.keys(env), 'DUMMY_PROOF_AGENT'],
      // A proof runs the tests of the project: that is longer than a minute.
      tool_timeout_sec: 3_600,
      required: true,
    };
    const settings = [
      ...Object.entries(server).map(([name, value]) => [`mcp_servers.dummy_proof.${name}`, value]),
      ...hooksOf({ plugin }),
      // It reads "AGENTS.md" alone by itself: the rules of a project are in this one, where there is no other beside it.
      ['project_doc_fallback_filenames', [projectRules]],
      ...Object.entries(codex.looksOf(display)),
      // The app has no other way to know that it works, when its hooks do not run.
      ['tui.terminal_title', ['run-state']],
    ].flatMap(([name, value]) => ['-c', `${name}=${toml(value)}`]);
    // It names its conversations by itself: without the name of the last one, another begins.
    const start = isResumed && isConversation(current) ? ['resume', current] : [];
    return [...start, ...chosen, ...settings, ...(lead ? [fileOf(lead, plugin)] : [])];
  },
  // It does not open at all with one that it does not know, and the schema of its site can be ahead of it: the contract asks
  // the one that is installed (0.180.0, on 2026-12-30, that has no width of its text yet).
  looksOf: (display): Record<string, string | number> =>
    display === 'classic'
      ? { 'tui.alternate_screen': 'never' }
      : {
          'tui.alternate_screen': 'always',
          'tui.theme': 'ansi',
        },
  // After its source (0.180.0, read on 2026-12-30), with what it puts before while it listens to a voice.
  isAtWork(title) {
    if (/^(?:● )?(?:Working|Thinking|Waiting)$/.test(title)) return true;
    return /^(?:● )?(?:Starting|Ready)$/.test(title) ? false : undefined;
  },
  toApprove: (files) => JSON.stringify(hooksOf(files)),
  wordsOf: fileOf,
};
