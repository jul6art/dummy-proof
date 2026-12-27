// The app, the plugin and the packs have one version: `node tools/version.ts 1.2.3` writes it everywhere it is said.
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const packages = ['app', 'engine', 'pack-core', 'pack-web-typescript', 'plugin'];
/** Each file, with what is before its version, once or more, and what is after. */
const places: Record<string, RegExp> = {
  'package.json': /^( {2}"version": ")[^"]+(")/gm,
  ...Object.fromEntries(
    packages.map((name) => [
      `packages/${name}/package.json`,
      /^( {2}"version": "|\s+"@dummy-proof\/[a-z-]+": ")[^"]+(")/gm,
    ]),
  ),
  'packages/plugin/.claude-plugin/plugin.json': /^( {2}"version": ")[^"]+(")/gm,
  'packages/pack-core/pack.yaml': /^(version: )\S+()$/gm,
  'packages/pack-web-typescript/pack.yaml': /^(version: )\S+()$/gm,
  // Only a badge that says a number. A project not released yet has none.
  'README.md': /(img\.shields\.io\/badge\/version-)\d[^-]*(-)/g,
};
const lock = 'package-lock.json';

/** Every version said, and where. */
export async function versionsIn(root: string): Promise<{ file: string; version: string }[]> {
  const said: { file: string; version: string }[] = [];
  for (const [file, place] of Object.entries(places)) {
    const text = await readFile(join(root, file), 'utf8');
    for (const [all, before = '', after = ''] of text.matchAll(place))
      said.push({ file, version: all.slice(before.length, all.length - after.length) });
  }
  for (const [name, one] of ours(JSON.parse(await readFile(join(root, lock), 'utf8')))) {
    const inner = Object.entries(one.dependencies ?? {}).filter(([to]) => to.startsWith('@dummy-proof/'));
    for (const version of [one.version, ...inner.map(([, asked]) => asked)])
      said.push({ file: `${lock} ${name}`.trim(), version: version ?? '' });
  }
  return said;
}

interface Locked {
  version?: string;
  dependencies?: Record<string, string>;
}
const ours = (file: { packages: Record<string, Locked> }): [string, Locked][] =>
  Object.entries(file.packages).filter(([name]) => name === '' || name.startsWith('packages/'));

export async function setVersion(root: string, version: string): Promise<void> {
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`Not a version: ${version}`);
  for (const [file, place] of Object.entries(places)) {
    const text = await readFile(join(root, file), 'utf8');
    await writeFile(join(root, file), text.replace(place, `$1${version}$2`));
  }
  const file = JSON.parse(await readFile(join(root, lock), 'utf8'));
  file.version = version;
  for (const [, one] of ours(file)) {
    one.version = version;
    for (const to of Object.keys(one.dependencies ?? {}))
      if (to.startsWith('@dummy-proof/') && one.dependencies) one.dependencies[to] = version;
  }
  await writeFile(join(root, lock), `${JSON.stringify(file, null, 2)}\n`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await setVersion(fileURLToPath(new URL('..', import.meta.url)), process.argv[2] ?? '');
}
