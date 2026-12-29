// Codex, whose events are told in the words that the hooks of this plugin know. Its documentation was read on 2026-12-27:
// https://learn.chatgpt.com/docs/hooks. Its events have the same names, its edits are patches of several files, and its
// answers have the same form.
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { asksAnother, type Gauge, gaugeIn } from '@dummy-proof/engine';
import type { HookInput } from './hooks.ts';

/** The name of the server "state" in its settings, that the app gives it for a session. */
const server = 'mcp__dummy_proof__';
/** The same one, as the hooks know it. */
const ours = 'mcp__plugin_dummy-proof_state__';

/** What it calls otherwise, and that has a rule here. */
const names: Record<string, string> = {
  exec_command: 'Bash',
  request_user_input: 'AskUserQuestion',
  send_input: 'SendMessage',
  spawn_agent: 'Agent',
};

/** A file that a patch changes. Without `after`, it is gone, or nobody can say. */
interface Change {
  path: string;
  after?: (before: string) => string | undefined;
}

/** One part of a file: the lines that are there, and the ones that take their place. */
interface Part {
  before: string[];
  after: string[];
}

const applied = (text: string, parts: Part[]): string | undefined => {
  let now = text;
  for (const { before, after } of parts) {
    const old = before.join('\n');
    // At two places, or at none: who applies it knows which one, and this does not.
    if (!old || now.split(old).length !== 2) return undefined;
    now = now.replace(old, () => after.join('\n'));
  }
  return now;
};

const header = /^\s*\*\*\* (Add|Delete|Update) File: (.*\S)\s*$/;
const moved = /^\s*\*\*\* Move to: (.*\S)\s*$/;

/** The files that a patch changes. A line that only looks like the name of a file counts as one. */
export function changesIn(patch: string): Change[] {
  const changes: Change[] = [];
  const lines = patch.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const [, kind, path = ''] = header.exec(lines[i] ?? '') ?? [];
    if (!kind) continue;
    const next = lines.findIndex(
      (line, at) => at > i && (header.test(line) || /^\s*\*\*\* End Patch/.test(line)),
    );
    const body = lines.slice(i + 1, next < 0 ? undefined : next);
    if (kind === 'Delete') changes.push({ path });
    if (kind === 'Add') {
      const text = body.flatMap((line) => (line.startsWith('+') ? [`${line.slice(1)}\n`] : [])).join('');
      changes.push({ path, after: () => text });
    }
    if (kind !== 'Update') continue;
    const parts: Part[] = [{ before: [], after: [] }];
    for (const line of body) {
      const last = parts.at(-1);
      if (line.startsWith('@@')) parts.push({ before: [], after: [] });
      if (/^[ -]/.test(line)) last?.before.push(line.slice(1));
      if (/^[ +]/.test(line)) last?.after.push(line.slice(1));
    }
    const after = (text: string) =>
      applied(
        text,
        parts.filter((one) => one.before.length + one.after.length > 0),
      );
    const to = body.map((line) => moved.exec(line)?.[1]).find(Boolean);
    changes.push({ path, after }, ...(to ? [{ path: to, after }] : []));
  }
  return changes;
}

/** The folder that a command goes to before it gives its patch: the names in it are from there. */
function folderBefore(command: string, cwd: string): string {
  const [before = ''] = command.split('*** Begin Patch');
  const moves = before.matchAll(/(?:^|[\s;&|({])cd\s+(?:--\s+)?(?:"([^"]*)"|'([^']*)'|([^\s;&|)]+))/g);
  return [...moves].reduce(
    (from, [, ...to]) => resolve(from, to.find((one) => one !== undefined) ?? ''),
    cwd,
  );
}

/** The files of a patch, each as a tool that writes one file. */
async function writesIn(input: HookInput, patch: string, cwd = String(input.cwd)): Promise<HookInput[]> {
  return Promise.all(
    changesIn(patch).map(async ({ path, after }) => {
      const file = resolve(cwd, path);
      // The one of another computer is not looked at, not even to say what it would hold.
      const isNear = !asksAnother(file, [String(input.cwd)]);
      const content = isNear ? after?.(await readFile(file, 'utf8').catch(() => '')) : undefined;
      const written = { file_path: file, ...(content === undefined ? {} : { content }) };
      return { ...input, tool_name: content === undefined ? 'Edit' : 'Write', tool_input: written };
    }),
  );
}

/** What the hooks are asked for one event of Codex: more than once for what does several things. */
export async function eventsOf(input: HookInput): Promise<HookInput[]> {
  const event = input.hook_event_name;
  // It says a tool at a time, where the other one says those that ran together.
  if (event === 'PostToolUse') return [{ ...input, hook_event_name: 'PostToolBatch' }];
  // Its words for who sums the conversation up are not read there.
  if (event === 'PreCompact') return [];
  if (event !== 'PreToolUse') return [input];
  const tool = String(input.tool_name);
  const { command, workdir } = Object(input.tool_input) as Record<string, unknown>;
  if (tool === 'apply_patch') {
    const writes = typeof command === 'string' ? await writesIn(input, command) : [];
    return writes.length > 0 ? writes : [{ ...input, tool_name: 'Edit', tool_input: {} }];
  }
  const name = tool.startsWith(server) ? `${ours}${tool.slice(server.length)}` : (names[tool] ?? tool);
  const one = { ...input, tool_name: name };
  // The shell applies a patch too, that it is given.
  const isPatch = name === 'Bash' && typeof command === 'string' && command.includes('*** Begin Patch');
  if (!isPatch) return [one];
  const from = resolve(String(input.cwd), typeof workdir === 'string' ? workdir : '');
  return [...(await writesIn(input, command, folderBefore(command, from))), one];
}

/** The answer in the words of Codex, or nothing: a permission that is only given again is none of its answers. */
export function answerFor(input: HookInput, said: object | string | undefined): object | undefined {
  if (typeof said !== 'object') return undefined;
  const { hookSpecificOutput: its } = said as { hookSpecificOutput?: Record<string, unknown> };
  if (!its) return said;
  if (input.hook_event_name === 'PreToolUse' && its.permissionDecision !== 'deny') return undefined;
  return { ...said, hookSpecificOutput: { ...its, hookEventName: input.hook_event_name } };
}

/**
 * What it says of itself, for the app: the name of its conversation, to go on with it, and its model. It has no status line
 * that a program can read: the rest of the gauges is not known.
 */
export const gaugeOf = ({ hook_event_name: event, session_id, model }: HookInput): Gauge | undefined =>
  event === 'SessionStart' || event === 'UserPromptSubmit'
    ? gaugeIn({ session: session_id, model })
    : undefined;
