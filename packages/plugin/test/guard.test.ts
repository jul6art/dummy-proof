// biome-ignore-all lint/suspicious/noTemplateCurlyInString: a variable of the shell is written this way.
import { execFileSync, spawnSync } from 'node:child_process';
import { appendFile, chmod, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { kitOf, type Project } from '@dummy-proof/engine';
import { expect, it } from 'vitest';
import { box, folder, node, pluginFolder, start, write } from './session.ts';

// In two parts: what looks for keys in this repository would find one.
const key = `ghp${'_'}${'a1B2'.repeat(9)}`;
const hook = '.git/hooks/pre-commit';
const core = fileURLToPath(new URL('../../pack-core', import.meta.url));

/** A project where git runs the program before each commit, the way the starter kit has it. */
async function guarded(program = join(pluginFolder, 'dist/guard.mjs')): Promise<Project> {
  const project = await start(box('brief'));
  const git = (...args: string[]) => execFileSync('git', args, { cwd: project.root });
  git('init', '-q');
  for (const [name, value] of [
    ['user.name', 'T'],
    ['user.email', 't@example.com'],
    ['commit.gpgsign', 'false'],
    ['maintenance.auto', 'false'],
    ['core.autocrlf', 'false'],
  ])
    git('config', name ?? '', value ?? '');
  await appendFile(join(project.root, '.dummy-proof/project.yaml'), 'license: MIT\n');
  const kit = await kitOf(
    project,
    { core, packs: await folder(), guard: [node, program] },
    { isDraft: true },
  );
  await write(project, hook, kit?.files.find(({ path }) => path === hook)?.text);
  await chmod(join(project.root, hook), 0o755);
  return project;
}
/** What the person types. Git tells its hooks about the commit with variables of its own. */
function commit({ root }: Project, ...more: string[]) {
  const { status, stderr } = spawnSync('git', ['commit', '-qm', 'By hand', ...more], {
    cwd: root,
    encoding: 'utf8',
  });
  return { isMade: status === 0, stderr };
}
const add = ({ root }: Project, path: string) => execFileSync('git', ['add', '--', path], { cwd: root });

it('stops a commit made by hand that holds a key, and says where without the key', async () => {
  const project = await guarded();
  await write(project, 'a b.md', `One\n${key}\n`);
  add(project, 'a b.md');
  const { isMade, stderr } = commit(project);
  expect(isMade).toBe(false);
  expect(stderr).toContain('- a b.md:2: a token of a code host (code-host-token)');
  expect(stderr).toContain('--no-verify');
  expect(stderr).not.toContain(key);
  // Out of it, the commit is made without a word.
  await write(project, 'a b.md', 'One\n');
  add(project, 'a b.md');
  expect(commit(project)).toEqual({ isMade: true, stderr: '' });
  // Named on the command line, it is not what is staged: git gives another index.
  await write(project, 'a b.md', `${key}\n`);
  await write(project, 'c.md', 'Three\n');
  add(project, 'c.md');
  expect(commit(project, '--', 'a b.md').isMade).toBe(false);
  expect(commit(project, '--', 'c.md')).toEqual({ isMade: true, stderr: '' });
  expect(commit(project, '--no-verify', '-a').isMade).toBe(true);
});

it('stops nothing when the program or the project is not there any more, and says it', async () => {
  const project = await guarded('/nowhere/${HOME}/guard.mjs');
  await write(project, 'a.md', `${key}\n`);
  add(project, 'a.md');
  const { isMade, stderr } = commit(project);
  expect(isMade).toBe(true);
  expect(stderr).toContain('Dummy-Proof is not where it was');
  const other = await guarded();
  await rm(join(other.root, '.dummy-proof'), { recursive: true });
  await write(other, 'a.md', `${key}\n`);
  add(other, 'a.md');
  expect(commit(other).isMade).toBe(true);
});
