// Stands in for the real agent in every test: it costs nobody's plan, and its answers can be replayed.
// DUMMY_PROOF_FAKE_AGENT_SCENARIO names a JSON file, a list of steps played in order:
//   { "say": "text" }     prints a line
//   { "expect": "text" }  waits for a line, and fails if it is another one
import { readFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';

async function play(file: string): Promise<void> {
  const scenario = JSON.parse(await readFile(file, 'utf8')) as Record<string, unknown>[];
  const input = createInterface({ input: process.stdin });
  const typed = input[Symbol.asyncIterator]();
  try {
    for (const step of scenario) {
      if (typeof step.say === 'string') {
        console.log(step.say);
      } else if (typeof step.expect === 'string') {
        const line = await typed.next();
        if (line.done) throw new Error(`expected "${step.expect}", the input ended`);
        if (line.value !== step.expect) throw new Error(`expected "${step.expect}", read "${line.value}"`);
      } else {
        throw new Error(`unknown step ${JSON.stringify(step)}`);
      }
    }
  } finally {
    input.close();
  }
}

const scenario = process.env.DUMMY_PROOF_FAKE_AGENT_SCENARIO;
if (process.argv.includes('--version')) {
  // The words of the real one: the app reads them. No real version is 0.0.0.
  console.log('0.0.0 (Claude Code)');
} else if (scenario) {
  // No process.exit(): it can cut what is still being written to a pipe.
  await play(scenario).catch((error: Error) => {
    console.error(`fake agent: ${error.message}`);
    process.exitCode = 1;
  });
}
