// The program of every hook: one event on its input, one answer on its output.
import { realpath } from 'node:fs/promises';
import { text } from 'node:stream/consumers';
import { keepGauge } from '@dummy-proof/engine';
import { answerFor, eventsOf, gaugeOf } from './codex.ts';
import { answer, type HookInput } from './hooks.ts';
import { isCodex } from './project.ts';

const said = await text(process.stdin);

/** Where the app reads what the agent says of itself. */
const gauges = process.env.DUMMY_PROOF_GAUGES;

async function answerOfCodex(input: HookInput, folder: string): Promise<object | undefined> {
  const gauge = gaugeOf(input);
  // Nothing is held back when it cannot be written.
  if (gauge && gauges) await keepGauge(gauges, await realpath(folder), gauge).catch(() => {});
  for (const event of await eventsOf(input)) {
    const one = answerFor(input, await answer(event, folder));
    // One of its files is refused: the patch is.
    if (one) return one;
  }
  return undefined;
}

/** A hook that fails lets the tool go on there, unless it ends with this code. An event that nobody can read could be one. */
function holdBack(error: unknown, event = 'PreToolUse'): undefined {
  if (event !== 'PreToolUse') throw error;
  console.error(`Dummy-Proof could not check this, and nothing is done without it. ${error}`);
  process.exitCode = 2;
}

async function answerNow(): Promise<object | string | undefined> {
  let event: string | undefined;
  try {
    const input = Object(JSON.parse(said)) as HookInput;
    event = String(input.hook_event_name);
    const folder = process.env.CLAUDE_PROJECT_DIR || String(input.cwd);
    return await (isCodex ? answerOfCodex(input, folder) : answer(input, folder));
  } catch (error) {
    if (!isCodex) throw error;
    return holdBack(error, event);
  }
}

const output = await answerNow();
// What is said of a conversation to sum up is read as it is.
if (output) process.stdout.write(typeof output === 'string' ? output : JSON.stringify(output));
