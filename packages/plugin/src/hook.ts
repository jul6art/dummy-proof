// The program of every hook: one event on its input, one answer on its output.
import { text } from 'node:stream/consumers';
import { answer, type HookInput } from './hooks.ts';

const input = Object(JSON.parse(await text(process.stdin))) as HookInput;
const output = await answer(input, process.env.CLAUDE_PROJECT_DIR || String(input.cwd));
// What is said of a conversation to sum up is read as it is.
if (output) process.stdout.write(typeof output === 'string' ? output : JSON.stringify(output));
