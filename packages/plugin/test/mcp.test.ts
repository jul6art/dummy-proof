import { PassThrough } from 'node:stream';
import { serve } from '@dummy-proof/plugin/mcp';
import { published } from '@dummy-proof/plugin/tools';
import { expect, it, vi } from 'vitest';

/** A server that repeats, or waits until it is cancelled, in front of a client that writes line by line. */
function connect() {
  const [input, output] = [new PassThrough(), new PassThrough()];
  const stopped = vi.fn();
  const call = async (name: string, given: unknown, signal: AbortSignal) => {
    if (name === 'fail') throw new Error('It broke');
    if (name === 'wait') {
      await new Promise((done) => signal.addEventListener('abort', done));
      stopped();
    }
    return { content: [{ type: 'text', text: JSON.stringify(given) }] };
  };
  const server = { name: 'test', version: '1.0.0', instructions: 'Do', tools: [{ name: 'repeat' }], call };
  const ended = serve(server, input, output);
  const answers: Record<string, unknown>[] = [];
  let printed = '';
  output.on('data', (chunk) => {
    printed += chunk;
    const lines = printed.split('\n');
    printed = lines.pop() ?? '';
    answers.push(...lines.map((line) => JSON.parse(line)));
  });
  const send = (message: unknown) =>
    input.write(
      `${typeof message === 'string' ? message : JSON.stringify({ jsonrpc: '2.0', ...Object(message) })}\n`,
    );
  const answered = async (id: unknown) => {
    const found = () => answers.find((answer) => answer.id === id);
    await vi.waitFor(() => expect(found()).toBeDefined());
    return found();
  };
  return { send, answers, answered, input, ended, stopped };
}

it('greets in the revision of the client, or in its own', async () => {
  const { send, answered } = connect();
  send({ id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } });
  expect(await answered(1)).toEqual({
    jsonrpc: '2.0',
    id: 1,
    result: {
      protocolVersion: '2025-06-18',
      capabilities: { tools: {} },
      serverInfo: { name: 'test', version: '1.0.0' },
      instructions: 'Do',
    },
  });
  send({ id: 'two', method: 'initialize', params: { protocolVersion: '1999-01-01' } });
  expect(await answered('two')).toMatchObject({ result: { protocolVersion: '2025-11-25' } });
});

it('answers each request, and nothing to a notification', async () => {
  const { send, answers, answered } = connect();
  send({ method: 'notifications/initialized' });
  send({ method: 'notifications/unknown' });
  send('');
  send({ id: 1, method: 'ping' });
  send({ id: 2, method: 'tools/list' });
  send({ id: 3, method: 'tools/call', params: { name: 'repeat', arguments: { text: 'é\u2028' } } });
  expect(await answered(3)).toMatchObject({ result: { content: [{ text: '{"text":"é\u2028"}' }] } });
  expect(answers.map(({ id }) => id).sort()).toEqual([1, 2, 3]);
  expect(answers.find(({ id }) => id === 2)).toMatchObject({ result: { tools: [{ name: 'repeat' }] } });
});

it('says of each tool whether it changes work that is there: an agent takes one that says nothing for one that destroys', () => {
  type Said = Record<'readOnlyHint' | 'destructiveHint' | 'openWorldHint', boolean>;
  const all = published as { name: string; annotations: Said }[];
  const said = all.map(({ name, annotations }) => ({ name, ...annotations }));
  const asks = said.filter((one) => one.destructiveHint !== false || one.openWorldHint !== false);
  expect(asks.map(({ name }) => name).sort()).toEqual(['batch_aside', 'repair']);
  // They write, and what they write is read again by the engine or by the person.
  for (const name of ['prove', 'ask', 'waiver_request'])
    expect(said.find((one) => one.name === name)?.readOnlyHint, name).toBe(false);
});

it('goes on after what it cannot read, and after a tool that fails', async () => {
  const { send, answers, answered } = connect();
  send('{');
  send('[]');
  send('null');
  send({ id: 1, method: 'constructor' });
  send({ id: 2, method: 'server/discover' });
  send({ id: 3, method: 'tools/call', params: { name: 'fail' } });
  send({ id: 4, method: 'tools/call' });
  send({ id: 5, method: 'ping' });
  await answered(5);
  await answered(3);
  const codes = answers.map(({ id, error }) => [id, Object(error).code]);
  expect(codes).toEqual(
    expect.arrayContaining([
      [null, -32700],
      [null, -32600],
      [1, -32601],
      [2, -32601],
      [3, -32603],
      [5, undefined],
    ]),
  );
  expect(codes.filter(([id]) => id === null)).toHaveLength(3);
});

it('stops what the client cancels, and what still runs when it leaves', async () => {
  const { send, answers, answered, input, ended, stopped } = connect();
  send({ id: 1, method: 'tools/call', params: { name: 'wait' } });
  send({ id: 2, method: 'tools/call', params: { name: 'wait' } });
  send({ method: 'notifications/cancelled', params: { requestId: 1 } });
  send({ id: 3, method: 'ping' });
  await answered(3);
  await vi.waitFor(() => expect(stopped).toHaveBeenCalledTimes(1));
  input.end();
  await ended;
  expect(stopped).toHaveBeenCalledTimes(2);
  expect(answers.map(({ id }) => id)).toEqual([3]);
});
