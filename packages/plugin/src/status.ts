// The program of the status line: it keeps for the app the few numbers that the agent gives, then prints a line.
import { execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { buffer } from 'node:stream/consumers';
import { keepGauge, markOfLine, ofWindows, startOf } from '@dummy-proof/engine';
import { lineOf, told } from './telling.ts';

const { DUMMY_PROOF_GAUGES: gauges, DUMMY_PROOF_COSTS: costs, DUMMY_PROOF_LINE: mark } = process.env;
/** Longer, and the person would look at an empty line. */
const patience = 5_000;

/**
 * The status line of the person, given in the settings of the app, and as it was when this session started: the agent can
 * write in that file. The ones of the agent are not read.
 */
async function theirs(): Promise<string | undefined> {
  try {
    const { statusLine } = Object(JSON.parse(await readFile(costs ?? '', 'utf8'))) as Record<string, unknown>;
    if (typeof statusLine !== 'string' || !statusLine.trim()) return undefined;
    return markOfLine(statusLine) === mark ? statusLine : undefined;
  } catch {
    return undefined;
  }
}

/** The shell that the agent gives such a line to: on Windows, the one of Git when it is there, or PowerShell. */
function shellFor(command: string, env: NodeJS.ProcessEnv): [file: string, args: string[]] {
  if (process.platform !== 'win32') return ['/bin/sh', ['-c', command]];
  const git = startOf(['git'], { env })?.file;
  // The one that a shell of Git finds first is a folder further than the one of the system.
  const places = git ? ['../../bin/bash.exe', '../../../bin/bash.exe'].map((place) => join(git, place)) : [];
  const bash = places.find((place) => existsSync(place));
  if (bash) return [bash, ['-c', command]];
  return [ofWindows('WindowsPowerShell\\v1.0\\powershell.exe', env), ['-NoProfile', '-Command', command]];
}

/** Runs it the way the agent would, with the same words on its input. Nothing when it fails. */
function printedBy(command: string, said: Buffer): Promise<Buffer | undefined> {
  // What the app tells its plugin is not for the programs of the person.
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !/^(DUMMY_PROOF_|ELECTRON_RUN_AS_NODE$)/.test(name)),
  );
  return new Promise((done) => {
    // A group of its own: a shell that is stopped alone leaves behind what it started, and what that holds open.
    const detached = process.platform !== 'win32';
    const [file, args] = shellFor(command, env);
    const run = spawn(file, args, { env, stdio: ['pipe', 'pipe', 'ignore'], detached, windowsHide: true });
    const stop = () => {
      try {
        if (!run.pid) return;
        // Once it is over, Windows gives its number to any other program, and that one would be stopped.
        if (!detached && (run.exitCode !== null || run.signalCode !== null)) return;
        if (detached) process.kill(-run.pid, 'SIGKILL');
        else execFile(ofWindows('taskkill.exe'), ['/pid', String(run.pid), '/T', '/F'], () => {});
      } catch {
        // It is over.
      }
    };
    const late = setTimeout(stop, patience);
    const printed: Buffer[] = [];
    // The agent does not wait for a line that is out of date.
    process.once('SIGTERM', () => {
      stop();
      process.exit();
    });
    run.stdout.on('data', (data: Buffer) => printed.push(data));
    // It can print without reading.
    run.stdin.on('error', () => {});
    run.stdin.end(said);
    const end = (seen?: Buffer) => {
      clearTimeout(late);
      done(seen);
    };
    run.on('error', () => end());
    run.on('close', (code) => end(code === 0 ? Buffer.concat(printed) : undefined));
  });
}

const said = await buffer(process.stdin);
let line = '';
try {
  const known = told(JSON.parse(said.toString('utf8')));
  if (known) {
    line = lineOf(known.gauge);
    if (gauges) await keepGauge(gauges, await realpath(known.project), known.gauge);
  }
} catch {
  // A gauge is of no use to who works in the terminal: nothing is said of it there.
}
const command = await theirs();
const printed = command && (await printedBy(command, said));
process.stdout.write(printed || `${line}\n`);
