import { chmod, mkdir, readdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { folder } from './project.ts';

/** Programs that each leave their name when they run. */
export async function spies(): Promise<{
  spy: (name: string, then?: string) => Promise<string>;
  seen: () => Promise<string[]>;
}> {
  const ran = join(await folder(), 'ran');
  await mkdir(ran);
  const spy = async (name: string, then = 'cat') => {
    const path = join(dirname(ran), `${name}.sh`);
    await writeFile(path, `#!/bin/sh\ntouch "${join(ran, name)}"\n${then}\n`);
    await chmod(path, 0o755);
    return path;
  };
  return { spy, seen: () => readdir(ran) };
}
