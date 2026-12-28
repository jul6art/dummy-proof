// The keys of the installation that the tests start: known here, for a project that a test makes to be of the same person.
import { createPrivateKey, createPublicKey, generateKeyPairSync, sign } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openProject, signList, strangersOf, useKeys } from '@dummy-proof/engine';
import { answerStrangers } from '@dummy-proof/engine/person';
import { _electron as electron } from '@playwright/test';

const variable = 'DUMMY_PROOF_E2E_KEY';
/** Where Chromium keeps its part of the key on Windows. */
const kept = 'Local State';
const app = createRequire(fileURLToPath(new URL('../packages/app/package.json', import.meta.url)));
const { productName } = app('./package.json') as { productName: string };

/**
 * Once for all the tests: the key as the app writes it. On macOS, by the keychain that Chromium pretends to have. Elsewhere,
 * by the one of the machine: on Linux, a keyring gives it by the name of the app, and Windows keeps a part of it in a file
 * of the data of the app, that goes with what it locked.
 */
export default async function setup(): Promise<void> {
  const secret = generateKeyPairSync('ed25519').privateKey.export({ format: 'der', type: 'pkcs8' });
  const folder = await mkdtemp(join(tmpdir(), 'keys-'));
  const main = join(folder, 'main.cjs');
  const begins = `app.setName(${JSON.stringify(productName)}); app.on('window-all-closed', () => {});`;
  await writeFile(main, `const { app } = require('electron'); ${begins}`);
  const one = await electron.launch({
    executablePath: app('electron') as string,
    args: ['--use-mock-keychain', main, `--user-data-dir=${join(folder, 'data')}`],
  });
  try {
    const locked = await one.evaluate(async ({ safeStorage, app }, text) => {
      await app.whenReady();
      return (await safeStorage.encryptStringAsync(text)).toString('base64');
    }, secret.toString('base64'));
    await one.close();
    const state = process.platform === 'win32' ? await readFile(join(folder, 'data', kept), 'utf8') : '{}';
    const { os_crypt } = JSON.parse(state) as { os_crypt?: object };
    process.env[variable] = JSON.stringify({ secret: secret.toString('base64'), locked, os_crypt });
  } finally {
    await one.close();
    await rm(folder, { recursive: true, force: true, maxRetries: 10 });
  }
}

const said = process.env[variable];
const { secret, locked, os_crypt } = JSON.parse(said ?? '{}') as {
  secret?: string;
  locked?: string;
  os_crypt?: object;
};
/** Has the test sign as an installation does. `userData`: where this one keeps how far it went in each project. */
function signAs(userData?: string): void {
  if (!secret) return;
  const key = createPrivateKey({ key: Buffer.from(secret, 'base64'), format: 'der', type: 'pkcs8' });
  useKeys({
    key: String(createPublicKey(key).export({ format: 'jwk' }).x),
    sign: (text) => sign(null, Buffer.from(text), key).toString('base64url'),
    ...(userData ? { heads: join(userData, 'heads.json') } : {}),
  });
}
signAs();

/** Takes on what a test wrote by hand in a project, as the person does. */
export async function takeOn(root: string): Promise<void> {
  if (!existsSync(join(root, '.dummy-proof/project.yaml'))) return;
  // Some are damaged on purpose.
  const project = await openProject(root).catch(() => undefined);
  const found = project && (await strangersOf(project).catch(() => undefined));
  if (project && found) await answerStrangers(project, { print: found.print, isTaken: true });
}

/** Gives an installation these keys, unless it has some, and has its projects be of the same person. */
export async function settleIn(userData: string): Promise<void> {
  const file = join(userData, 'person.key');
  signAs(userData);
  if (!locked || existsSync(file)) return;
  await mkdir(userData, { recursive: true });
  await writeFile(file, Buffer.from(locked, 'base64'));
  if (os_crypt) await writeFile(join(userData, kept), JSON.stringify({ os_crypt }));
  const list = await readFile(join(userData, 'projects.json'), 'utf8').catch(() => '[]');
  for (const one of JSON.parse(list) as (string | { path: string })[])
    await takeOn(typeof one === 'string' ? one : one.path);
}

/** What the person agreed to have run in a project, as the app keeps it. */
export async function agreeIn(userData: string, root: string, commands: string[][]): Promise<void> {
  const file = join(userData, 'agreements.json');
  const { n = 0, projects = {} } = JSON.parse(await readFile(file, 'utf8').catch(() => '{}'));
  const all = { ...projects, [await realpath(root)]: { commands } };
  await writeFile(file, JSON.stringify(signList({ n: n + 1, projects: all }, 'agreements')));
}

/** The sites that they said yes to for a project, as the app keeps them. */
export async function allowIn(userData: string, path: string, sites: string[]): Promise<void> {
  const list = signList({ projects: { [path]: sites } }, 'sites');
  await writeFile(join(userData, 'sites.json'), JSON.stringify(list));
}
