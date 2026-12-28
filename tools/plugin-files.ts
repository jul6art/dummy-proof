// What the agent loads, gathered in one folder: the files of the plugin, as the agent of this system can start them.
import { cp, glob, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

/** Copies what the patterns find, at the same place. */
export async function gather(folder: string, patterns: string[], to: string): Promise<void> {
  for await (const file of glob(patterns, { cwd: folder })) {
    await mkdir(dirname(join(to, file)), { recursive: true });
    await cp(join(folder, file), join(to, file), { recursive: true });
  }
}

const files = [
  '.claude-plugin',
  '.mcp.json',
  'agents',
  'hooks',
  'launcher',
  'skills',
  'themes',
  'README.md',
  'dist/*.mjs',
  'dist/*.LEGAL.txt',
];

/**
 * On Windows, an agent starts a hook without a shell, and nothing but a program: a script is not one there. Its own shell
 * is, and reads ours. The words before keep it from taking the quotes of the path away, as it does with a line that begins
 * with one.
 */
const hookOnWindows = {
  command: 'cmd.exe',
  // biome-ignore lint/suspicious/noTemplateCurlyInString: read by the agent.
  args: ['/d', '/c', 'if', '1==1', '${CLAUDE_PLUGIN_ROOT}\\launcher\\on windows.cmd', 'hook'],
};

/** The server is the runtime itself, with no shell between the agent and it. */
const serverOnWindows = {
  // biome-ignore lint/suspicious/noTemplateCurlyInString: read by the agent.
  command: '${DUMMY_PROOF_RUNTIME:-node}',
  env: { ELECTRON_RUN_AS_NODE: '1' },
};

interface Hooks {
  hooks: Record<string, { hooks: object[] }[]>;
}
interface Servers {
  mcpServers: Record<string, { env: object }>;
}

/** The two files that say how our programs are started, as Windows needs them. */
export const onWindows = {
  'hooks/hooks.json': ({ hooks, ...rest }: Hooks): Hooks => ({
    ...rest,
    hooks: Object.fromEntries(
      Object.entries(hooks).map(([event, groups]) => [
        event,
        groups.map((group) => ({
          ...group,
          hooks: group.hooks.map((hook) => ({ ...hook, ...hookOnWindows })),
        })),
      ]),
    ),
  }),
  '.mcp.json': ({ mcpServers }: Servers): Servers => ({
    mcpServers: Object.fromEntries(
      Object.entries(mcpServers).map(([name, server]) => [
        name,
        { ...server, ...serverOnWindows, env: { ...server.env, ...serverOnWindows.env } },
      ]),
    ),
  }),
};

export async function gatherPlugin(from: string, to: string, platform = process.platform): Promise<void> {
  await gather(from, files, to);
  if (platform !== 'win32') return;
  for (const [file, change] of Object.entries(onWindows)) {
    const known = JSON.parse(await readFile(join(from, file), 'utf8'));
    await writeFile(join(to, file), `${JSON.stringify(change(known), null, 2)}\n`);
  }
}
