import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { type ElectronApplication, _electron as electron } from '@playwright/test';

export const appFolder: string = fileURLToPath(new URL('../packages/app', import.meta.url));
export const fakeAgent: string = fileURLToPath(new URL('./fake-agent/bin', import.meta.url));
export const electronPath = createRequire(join(appFolder, 'package.json'))('electron') as string;

/** The folders of a PATH that hold an agent, whatever the system calls its file. */
export function agentsOn(path: string): string[] {
  const names = ['claude', 'claude.exe', 'claude.cmd', 'claude.bat', 'claude.ps1'];
  return path.split(delimiter).filter((folder) => names.some((name) => existsSync(join(folder, name))));
}

/** The environment of a machine where the only agent is the fake one. */
export function environment(machine: NodeJS.ProcessEnv = process.env): Record<string, string> {
  const entries = Object.entries(machine).filter(
    (entry): entry is [string, string] => entry[1] !== undefined,
  );
  // Windows calls it "Path": a second spelling would leave two variables, and either could win.
  const path = entries.find(([name]) => name.toUpperCase() === 'PATH')?.[1] ?? '';
  const others = entries.filter(([name]) => name.toUpperCase() !== 'PATH');
  const real = new Set(agentsOn(path));
  const kept = path.split(delimiter).filter((folder) => !real.has(folder));
  return {
    ...Object.fromEntries(others),
    PATH: [fakeAgent, ...kept].join(delimiter),
    // Node can share its folder with the real agent, and leave the path with it.
    DUMMY_PROOF_NODE: process.execPath,
  };
}

/** Starts the built app on its own data folder, with no network and the fake agent in place of the real one. */
export function launch(userData: string): Promise<ElectronApplication> {
  return electron.launch({
    executablePath: electronPath,
    args: [appFolder, `--user-data-dir=${userData}`, '--host-resolver-rules=MAP * ~NOTFOUND'],
    env: environment(),
  });
}
