import { chmod, mkdir, readdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { folder } from './project.ts';

/** Programs that each leave their name when they run. */
export async function spies(): Promise<{
  spy: (name: string, then?: string) => Promise<string>;
  seen: () => Promise<string[]>;
}> {
  // Git gives them to its own shell, on Windows too: a place is written there as it is anywhere else.
  const ran = join(await folder(), 'ran').replaceAll('\\', '/');
  await mkdir(ran);
  const spy = async (name: string, then = 'cat') => {
    const path = `${dirname(ran)}/${name}.sh`;
    await writeFile(path, `#!/bin/sh\ntouch "${ran}/${name}"\n${then}\n`);
    await chmod(path, 0o755);
    return path;
  };
  return { spy, seen: () => readdir(ran) };
}
