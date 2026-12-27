// The program of every hook: one event on its input, one answer on its output.
import { text } from 'node:stream/consumers';
import { answerFor, eventsOf } from './codex.ts';
import { answer, type HookInput } from './hooks.ts';
import { isCodex } from './project.ts';

const input = Object(JSON.parse(await text(process.stdin))) as HookInput;
const folder = process.env.CLAUDE_PROJECT_DIR || String(input.cwd);

async function answerOfCodex(): Promise<object | undefined> {
  for (const event of await eventsOf(input)) {
    const said = answerFor(input, await answer(event, folder));
    // One of its files is refused: the patch is.
    if (said) return said;
  }
  return undefined;
}

/** A hook that fails lets the tool go on there, unless it ends with this code. */
function holdBack(error: unknown): undefined {
  if (input.hook_event_name !== 'PreToolUse') throw error;
  console.error(`Dummy-Proof could not check this, and nothing is done without it. ${error}`);
  process.exitCode = 2;
}

const output = isCodex ? await answerOfCodex().catch(holdBack) : await answer(input, folder);
// What is said of a conversation to sum up is read as it is.
if (output) process.stdout.write(typeof output === 'string' ? output : JSON.stringify(output));
