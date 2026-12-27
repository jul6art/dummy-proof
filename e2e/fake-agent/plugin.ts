// Loads a plugin the way the real agent does, after its documentation (hooks, plugins and MCP, read on 2026-12-26).
// When the real one changes, this changes with it.
import { type ChildProcessByStdio, spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Readable, Writable } from 'node:stream';

interface Hook {
  type: string;
  command: string;
  args: string[];
  timeout?: number;
  onFailure?: 'block' | 'continue';
}

type Hooks = Record<string, { matcher?: string; hooks: Hook[] }[]>;

export interface Outcome {
  /** Why it cannot go on: a tool is not used, a turn does not end. */
  refused?: string;
  /** A hook gave the permission: the real one does not ask the person. */
  isAllowed?: true;
  /** What a hook puts in the place of all that the tool was given. */
  input?: Json;
  /** What the hooks tell the agent. */
  context?: string;
}

type Json = Record<string, unknown>;

export class Plugin {
  readonly #folder: string;
  readonly #project: string;
  readonly #hooks: Hooks;
  #server: ChildProcessByStdio<Writable, Readable, null> | undefined;
  #greeting: Promise<unknown> | undefined;
  readonly #waiting = new Map<number, (message: Json) => void>();
  #requests = 0;

  constructor(folder: string, project: string) {
    this.#folder = folder;
    this.#project = project;
    this.#hooks = this.#read('hooks/hooks.json').hooks as Hooks;
  }

  #read(path: string): Json {
    return JSON.parse(readFileSync(join(this.#folder, path), 'utf8'));
  }

  #environment(): NodeJS.ProcessEnv {
    return { ...process.env, CLAUDE_PROJECT_DIR: this.#project, CLAUDE_PLUGIN_ROOT: this.#folder };
  }

  #resolve = (text: string): string =>
    text
      .replace(/\$\{CLAUDE_PLUGIN_ROOT\}/g, () => this.#folder)
      .replace(/\$\{(\w+):-([^}]*)\}/g, (_, name, otherwise) => process.env[name] ?? otherwise);

  /** Tells the hooks of an event, and reads what they decide. The matcher is the name of a tool. */
  async tell(event: string, about: object, matched?: string): Promise<Outcome> {
    const input = { session_id: 'fake', cwd: this.#project, hook_event_name: event, ...about };
    const outcome: Outcome = {};
    for (const { matcher, hooks } of this.#hooks[event] ?? []) {
      if (matcher && matched !== undefined && !new RegExp(`^(?:${matcher})$`).test(matched)) continue;
      for (const hook of hooks) Object.assign(outcome, await this.#run(hook, event, input));
    }
    return outcome;
  }

  async #run(hook: Hook, event: string, input: object): Promise<Outcome> {
    const child = spawn(this.#resolve(hook.command), hook.args.map(this.#resolve), {
      cwd: this.#project,
      env: this.#environment(),
      stdio: 'pipe',
      timeout: (hook.timeout ?? 600) * 1_000,
    });
    child.stdin.on('error', () => {});
    child.stdin.end(JSON.stringify(input));
    const exit = new Promise<number | null>((done) => {
      child.on('error', () => done(null));
      child.on('close', done);
    });
    const read = async (stream: Readable) => (await stream.setEncoding('utf8').toArray()).join('');
    const [printed, errors, code] = await Promise.all([read(child.stdout), read(child.stderr), exit]);
    if (code === 2) return { refused: errors };
    try {
      if (code !== 0) throw new Error(errors);
      // Read as it is: words for who sums the conversation up.
      if (event === 'PreCompact') return printed ? { context: printed } : {};
      const said = Object(JSON.parse(printed || '{}')) as Json;
      const own = Object(said.hookSpecificOutput) as Json;
      if (own.permissionDecision === 'deny') return { refused: String(own.permissionDecisionReason) };
      if (said.decision === 'block') return { refused: String(said.reason) };
      if (own.permissionDecision === 'allow') return { isAllowed: true };
      if (own.updatedInput) return { input: Object(own.updatedInput) };
      return typeof own.additionalContext === 'string' ? { context: own.additionalContext } : {};
    } catch {
      // Most failures let the action go on. A hook that is a gate says so.
      if (event !== 'PreToolUse' || hook.onFailure !== 'block') return {};
      return { refused: `failed; blocking because onFailure is "block"\n${errors}` };
    }
  }

  #start(): ChildProcessByStdio<Writable, Readable, null> {
    const { state } = this.#read('.mcp.json').mcpServers as Record<
      string,
      { command: string; args: string[]; env: Record<string, string> }
    >;
    if (!state) throw new Error('no server "state"');
    const env = Object.fromEntries(
      Object.entries(state.env).map(([name, value]) => [name, this.#resolve(value)]),
    );
    const server = spawn(this.#resolve(state.command), state.args.map(this.#resolve), {
      cwd: this.#project,
      env: { ...this.#environment(), ...env },
      stdio: ['pipe', 'pipe', 'inherit'],
    });
    let left = '';
    server.stdout.setEncoding('utf8').on('data', (chunk) => {
      const lines = (left + chunk).split('\n');
      left = lines.pop() ?? '';
      for (const line of lines) {
        const message = JSON.parse(line) as Json;
        this.#waiting.get(message.id as number)?.(message);
      }
    });
    return server;
  }

  #send(message: object): void {
    this.#server?.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
  }

  #ask(method: string, params: object): Promise<unknown> {
    const id = ++this.#requests;
    return new Promise((done, fail) => {
      this.#waiting.set(id, ({ result, error }) =>
        error ? fail(new Error(String(Object(error).message))) : done(result),
      );
      this.#send({ id, method, params });
    });
  }

  async #greet(): Promise<void> {
    this.#server = this.#start();
    const clientInfo = { name: 'fake-agent', version: '0.0.0' };
    await this.#ask('initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo });
    this.#send({ method: 'notifications/initialized' });
  }

  /** Asks the server of the plugin, started at the first request. */
  async request(method: string, params: object): Promise<unknown> {
    this.#greeting ??= this.#greet();
    await this.#greeting;
    return this.#ask(method, params);
  }

  close(): void {
    this.#server?.stdin.end();
  }
}
