// The Model Context Protocol over the standard streams, one message a line: only what a server of tools needs.
// Written from the revision 2025-11-25. The next one drops the greeting, and still serves the servers that have it.
import type { Readable, Writable } from 'node:stream';

const versions = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];

export interface Server {
  name: string;
  version: string;
  instructions: string;
  tools: object[];
  /** Called when the agent is there. */
  greet?: () => void;
  call(name: string, given: unknown, signal: AbortSignal): Promise<object>;
}

type Id = string | number;

/** The lines of a stream. A reader of text would also cut at the other ends of line that JSON leaves in its strings. */
export async function* linesOf(input: Readable): AsyncGenerator<string> {
  let left = '';
  for await (const chunk of input.setEncoding('utf8')) {
    const lines = (left + chunk).split('\n');
    left = lines.pop() ?? '';
    yield* lines;
  }
  if (left) yield left;
}

/** Serves until the input ends. Whatever comes, one bad message does not stop the others. */
export async function serve(server: Server, input: Readable, output: Writable): Promise<void> {
  const running = new Map<Id, AbortController>();
  const send = (message: object) => output.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
  const fail = (id: Id | null, code: number, message: string) => send({ id, error: { code, message } });

  const calls: Record<
    string,
    (params: Record<string, unknown>, signal: AbortSignal) => object | Promise<object>
  > = {
    initialize: ({ protocolVersion }) => {
      server.greet?.();
      return {
        protocolVersion: versions.find((one) => one === protocolVersion) ?? versions[0],
        capabilities: { tools: {} },
        serverInfo: { name: server.name, version: server.version },
        instructions: server.instructions,
      };
    },
    ping: () => ({}),
    'tools/list': () => ({ tools: server.tools }),
    'tools/call': ({ name, arguments: given }, signal) => server.call(String(name), given, signal),
  };

  async function receive(line: string): Promise<void> {
    let message: unknown;
    try {
      message = JSON.parse(line);
    } catch {
      fail(null, -32700, 'Not JSON');
      return;
    }
    const { id, method, params } = Object(message) as Record<string, unknown>;
    if (method === 'notifications/cancelled') running.get(Object(params).requestId)?.abort();
    // The other notifications ask for nothing.
    if (id === undefined && typeof method === 'string') return;
    if ((typeof id !== 'string' && typeof id !== 'number') || typeof method !== 'string') {
      fail(null, -32600, 'Not a request');
      return;
    }
    const run = Object.hasOwn(calls, method) ? calls[method] : undefined;
    if (!run) {
      fail(id, -32601, `No method ${method}`);
      return;
    }
    const controller = new AbortController();
    running.set(id, controller);
    try {
      const result = await run(Object(params) as Record<string, unknown>, controller.signal);
      // The one who cancelled does not wait for an answer.
      if (!controller.signal.aborted) send({ id, result });
    } catch (error) {
      if (!controller.signal.aborted) fail(id, -32603, (error as Error).message);
    } finally {
      if (running.get(id) === controller) running.delete(id);
    }
  }

  const received = new Set<Promise<void>>();
  for await (const line of linesOf(input)) {
    if (!line.trim()) continue;
    const one = receive(line).finally(() => received.delete(one));
    received.add(one);
  }
  // The agent has left: nobody waits for what is running.
  for (const controller of running.values()) controller.abort();
  await Promise.all(received);
}
