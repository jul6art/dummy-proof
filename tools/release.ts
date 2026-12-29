// Gets a release ready from its seven files: `node tools/release.ts <folder> <version> [--mac-signed] [--windows-signed]`.
// Writes their checksums and the notes next to them. It publishes nothing.
import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Without the version: `releases/latest/download/<file>` always leads to the last one, from any page. */
export const files: string[] = [
  ...['arm64', 'x64'].flatMap((arch) => ['dmg', 'zip'].map((type) => `mac-${arch}.${type}`)),
  'win-x64.exe',
  'linux-x86_64.AppImage',
  'linux-amd64.deb',
].map((end) => `Dummy-Proof-${end}`);

export const checksums = 'SHA256SUMS.txt';

export interface Signed {
  mac: boolean;
  windows: boolean;
}

const beta =
  '**This is a beta.** Keep your projects in git, as the app does. What goes wrong is worth an issue: ' +
  'https://github.com/jul6art/dummy-proof/issues';

/** What to do with an app that the system does not know: the person decides, and checks the file first. */
export function notesOf(version: string, signed: Signed): string {
  const lines = [
    `# Dummy-Proof ${version}`,
    '',
    ...(version.startsWith('0.') ? [beta, ''] : []),
    'The app never checks for a new version: come back to this page to see if there is one.',
    '',
    `Each file has its checksum in \`${checksums}\`.`,
  ];
  if (!signed.mac)
    lines.push(
      '',
      '## macOS says that it cannot check the app',
      '',
      'This version is **not signed**. macOS refuses to open it the first time. If you trust this page and the',
      'checksum of your file is the right one: try to open the app once, then go to System Settings, Privacy &',
      'Security, and choose Open Anyway.',
    );
  if (!signed.windows)
    lines.push(
      '',
      '## Windows says that it protected your PC',
      '',
      'This version is **not signed**. If you trust this page and the checksum of your file is the right one:',
      'choose More info, then Run anyway.',
    );
  return `${lines.join('\n')}\n`;
}

export async function getReady(folder: string, version: string, signed: Signed): Promise<void> {
  const there = new Set(await readdir(folder));
  const missing = files.filter((file) => !there.has(file));
  if (missing.length > 0) throw new Error(`Missing: ${missing.join(', ')}`);
  const sums = await Promise.all(
    files.map(async (file) => {
      const sum = createHash('sha256').update(await readFile(join(folder, file)));
      return `${sum.digest('hex')}  ${file}\n`;
    }),
  );
  await writeFile(join(folder, checksums), sums.join(''));
  await writeFile(join(folder, 'notes.md'), notesOf(version, signed));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [folder = '', version = '', ...options] = process.argv.slice(2);
  await getReady(folder, version, {
    mac: options.includes('--mac-signed'),
    windows: options.includes('--windows-signed'),
  });
}
