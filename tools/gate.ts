// The quality gate: `node tools/gate.ts check`, `e2e`, or both.
// Steps that do not depend on each other run together; each one prints its output when it ends.
import { spawn } from 'node:child_process';
import { mkdir, readFile, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { type Count, readPlaywright, readVitest, verdict } from './report.ts';

interface Step {
  name: string;
  /** A module path, run with the current Node: no shell, on any system. */
  run: string;
  args: string[];
  cwd?: string;
  env?: Record<string, string>;
  /** Where the step writes its count, and how to read it. */
  report?: { file: string; read: (report: unknown) => Count };
}

const root = fileURLToPath(new URL('..', import.meta.url));
const app = join(root, 'packages', 'app');
const reports = join(root, 'out', 'reports');
const resolve = createRequire(import.meta.url).resolve;
const fromApp = createRequire(join(app, 'package.json')).resolve;
const beside = (module: string, path: string, from = resolve) =>
  join(from(`${module}/package.json`), '..', path);

const vitest = beside('vitest', 'vitest.mjs');
const ng = beside('@angular/cli', 'bin/ng.js', fromApp);

function suite(name: string): Step {
  const file = join(reports, `${name}.json`);
  return {
    name,
    run: vitest,
    args: ['run', '--project', name, '--reporter=default', '--reporter=json', `--outputFile.json=${file}`],
    report: { file, read: readVitest },
  };
}

// Before everything that reads the compiled packages: on a fresh clone, there are none yet.
const types: Step = { name: 'types', run: beside('typescript', 'bin/tsc'), args: ['-b'] };
/** What the agent loads: made of the compiled packages, and tried as it is by the tests. */
const plugin: Step = { name: 'plugin files', run: join(root, 'tools', 'plugin.ts'), args: [] };

const stages: Record<string, Step[][]> = {
  check: [
    [{ name: 'format and lint', run: beside('@biomejs/biome', 'bin/biome'), args: ['ci', '.'] }, types],
    [plugin],
    [
      {
        // On its own settings: with those of the specs, the interface would see the types of Node.
        name: 'interface',
        run: beside('@angular/compiler-cli', 'bundles/src/bin/ngc.js', fromApp),
        args: ['-p', 'packages/app/tsconfig.ui.json', '--noEmit'],
      },
      {
        name: 'templates',
        run: beside('@angular/compiler-cli', 'bundles/src/bin/ngc.js', fromApp),
        args: ['-p', 'packages/app/tsconfig.spec.json', '--noEmit'],
      },
      suite('engine'),
      suite('plugin'),
      suite('pack-core'),
      suite('pack-web-typescript'),
      suite('desktop'),
      suite('tools'),
      {
        name: 'app',
        run: ng,
        args: ['test', '--watch=false'],
        cwd: app,
        report: { file: join(reports, 'app.json'), read: readVitest },
      },
    ],
  ],
  e2e: [
    [types],
    [
      plugin,
      { name: 'interface', run: ng, args: ['build'], cwd: app },
      // Electron downloads its binary at its first use: here, not on the clock of the first test.
      { name: 'electron', run: beside('electron', 'install.js', fromApp), args: [] },
    ],
    [
      {
        name: 'e2e',
        run: beside('@playwright/test', 'cli.js'),
        args: ['test', '--config', 'e2e/playwright.config.ts'],
        env: { PLAYWRIGHT_JSON_OUTPUT_FILE: join(reports, 'e2e.json') },
        report: { file: join(reports, 'e2e.json'), read: readPlaywright },
      },
    ],
  ],
};

async function execute(step: Step): Promise<{ green: boolean; line: string }> {
  // A report left by an earlier run would be read as this one's.
  if (step.report) await rm(step.report.file, { force: true });
  const chunks: Buffer[] = [];
  const exitCode = await new Promise<number>((done, fail) => {
    const child = spawn(process.execPath, [step.run, ...step.args], {
      cwd: step.cwd ?? root,
      env: { ...process.env, ...step.env },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    child.stdout.on('data', (chunk: Buffer) => chunks.push(chunk));
    child.stderr.on('data', (chunk: Buffer) => chunks.push(chunk));
    child.on('error', fail);
    child.on('close', (code) => done(code ?? 1));
  });
  process.stdout.write(`\n--- ${step.name}\n${Buffer.concat(chunks).toString()}`);
  if (!step.report) {
    return { green: exitCode === 0, line: `${step.name}: ${exitCode === 0 ? 'ok' : 'failed'}` };
  }
  try {
    const count = step.report.read(JSON.parse(await readFile(step.report.file, 'utf8')));
    return verdict(step.name, count, exitCode);
  } catch (error) {
    return { green: false, line: `${step.name}: no count (${(error as Error).message})` };
  }
}

const asked = process.argv.slice(2);
const groups = asked.flatMap((name) => {
  const found = stages[name];
  if (!found) throw new Error(`unknown part of the gate: ${name}`);
  return found;
});
if (groups.length === 0) throw new Error('say which part of the gate to run: check, e2e');

await mkdir(reports, { recursive: true });
const summary: string[] = [];
let green = true;
for (const group of groups) {
  const results = await Promise.all(group.map(execute));
  summary.push(...results.map((result) => `${result.green ? '  ok ' : ' RED '} ${result.line}`));
  green = results.every((result) => result.green);
  if (!green) break;
}
console.log(`\n${summary.join('\n')}\n\n${green ? 'Gate green.' : 'Gate RED.'}`);
process.exitCode = green ? 0 : 1;
