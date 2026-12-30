// What git puts back as it was: the project of the engine has to stay out of it. Each command is run for real, and is
// refused when it takes `.dummy-proof/` with it, and only then.
import { execFileSync } from 'node:child_process';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { type Project, refusalToRun } from '@dummy-proof/engine';
import { waive } from '@dummy-proof/engine/person';
import { describe, expect, it } from 'vitest';
import { box, start } from './helpers/project.ts';
import { git, shell } from './helpers/repository.ts';

/** All that the engine keeps, as it is: what it says of each file, and nothing of the ones that are gone. */
async function kept(project: Project): Promise<Record<string, string>> {
  const root = join(project.root, '.dummy-proof');
  const all = await readdir(root, { recursive: true, withFileTypes: true });
  const files = all.filter((one) => one.isFile()).map((one) => join(one.parentPath, one.name));
  return Object.fromEntries(
    await Promise.all(files.map(async (one) => [one, await readFile(one, 'utf8')] as const)),
  );
}

/** A project with two commits, where the person has said something since, and with a file that changed and a new one. */
async function working(documents: Project['documents']): Promise<Project> {
  const project = await start(
    documents,
    ['one', 'two', 'three'].map((id) => box(id)),
  );
  git(project, 'init', '-q');
  git(project, 'config', 'maintenance.auto', 'false');
  for (const [i, id] of ['one', 'two'].entries()) {
    if (i > 0) await waive(project, { stage: 0 }, id, 'Not here');
    await writeFile(join(project.root, 'a.ts'), `${id}\n`);
    git(project, 'add', '-A');
    git(project, 'commit', '-qm', id);
  }
  return project;
}
async function goOn(project: Project): Promise<void> {
  await waive(project, { stage: 0 }, 'three', 'Not here');
  await writeFile(join(project.root, 'a.ts'), 'now\n');
  await writeFile(join(project.root, 'b.ts'), 'new\n');
  // As the first proof of a box is.
  await writeFile(join(project.root, '.dummy-proof/new.json'), '{}\n');
}

const out = "':!.dummy-proof'";
const taking = [
  'git stash',
  'git stash -u',
  'git stash push',
  'git stash push -u -m "wip: the slots"',
  'git stash save aside',
  `git stash save -u ${out}`,
  'git stash push -- .',
  "git stash push -- . ':!.dummy-proof/person.jsonl'",
  // Nothing is named there but what is left out: all of the rest is taken.
  "git stash push -u -- ':!a.ts'",
  "git stash -- ':!a.ts' ':^b.ts'",
  "git checkout HEAD~1 -- ':!a.ts'",
  "git restore --source HEAD~1 ':(exclude)a.ts'",
  "git clean -fd -- ':!b.ts'",
  "git restore -s HEAD~1 ':!a.ts'",
  "git checkout HEAD~1 ':!a.ts'",
  'git checkout -q -f HEAD~1',
  "git restore ':(top)'",
  'git stash > /dev/null',
  'npm --version && git stash -q 2>&1 | cat',
  'echo "$(git stash)"',
  'sh -c "git stash"',
  "cat > a.ts <<'EOF'\nWhat to do\nEOF\nsh -c 'git stash'",
  'nice git stash -q',
  'nice -n 5 git stash',
  'nohup git stash',
  'if ! git stash; then exit 1; fi',
  'git checkout -- .',
  'git checkout .',
  "git checkout HEAD~1 -- '*'",
  'git checkout -- :/',
  'git checkout -f',
  'git rm -rqf .',
  'git restore .',
  'git restore --staged --worktree .',
  'git restore -SW .',
  'git restore -s HEAD~1 -- .',
  'git reset --hard',
  'git reset -q --hard HEAD~1',
  'git -c advice.detachedHead=false switch -f --detach HEAD~1',
  'git clean -fd',
  'git clean -f -d -- .',
  'git clean -fd -e b.ts',
];
const leaving = [
  `git stash push -u -- . ${out}`,
  `git stash push -- . ':(exclude).dummy-proof/'`,
  `git stash push -q -- . ':^.dummy-proof' && git stash pop -q`,
  'git stash push -- a.ts',
  'git stash push -m aside a.ts',
  'git stash list',
  'git checkout -- a.ts',
  'git checkout -f HEAD~1 -- a.ts',
  "git stash push -- a.ts ':!b.ts'",
  "git restore --source HEAD~1 a.ts ':!b.ts'",
  'git rm -rq --cached .',
  'git rm -qf a.ts',
  'git checkout -q -b other',
  `git checkout HEAD~1 -- . ${out}`,
  'git restore a.ts',
  'git restore --staged .',
  `git restore --source=HEAD~1 --staged --worktree -- . ${out}`,
  'git reset',
  'git reset -q --soft HEAD~1',
  'git clean -fdn',
  'git clean -fdq b.ts',
  `git clean -fdxq -- . ${out}`,
  'echo "no (git stash) here; git reset --hard"',
  'git log --grep "git stash"',
  "cat > a.ts <<'EOF'\nWhat not to do:\ngit reset --hard\nEOF",
];

const play = ({ root }: Project, command: string) =>
  execFileSync(shell, ['-c', command], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });

describe('a command that puts files back', () => {
  it.each(taking)('is refused when it takes back what the engine keeps: %s', async (command) => {
    const project = await working('repository');
    await goOn(project);
    const before = await kept(project);
    const refused = await refusalToRun(project, command);
    play(project, command);
    expect(await kept(project)).not.toEqual(before);
    expect(refused).toContain('takes .dummy-proof/ back');
    expect(refused).toContain(`git stash push -u -- . ${out}`);
  });

  it.each(leaving)('runs when it leaves that as it is: %s', async (command) => {
    const project = await working('repository');
    await goOn(project);
    const before = await kept(project);
    const refused = await refusalToRun(project, command);
    play(project, command);
    expect(await kept(project)).toEqual(before);
    expect(refused).toBeUndefined();
  });

  it('is read at once, however long it is', async () => {
    const project = await working('repository');
    for (const one of ['\n', '(', '<']) {
      const command = `cat > a.ts <<'EOF'\n${one.repeat(100_000)}\nEOF\ngit stash`;
      const start = performance.now();
      expect(await refusalToRun(project, command)).toContain('takes .dummy-proof/ back');
      // Read again from each place of the text, it would take minutes.
      expect(performance.now() - start).toBeLessThan(10_000);
    }
  });

  it('is refused when it undoes a commit that the person had said something in', async () => {
    const project = await working('repository');
    const [before, command] = [await kept(project), 'git revert --no-edit HEAD'];
    expect(await refusalToRun(project, command)).toContain('takes .dummy-proof/ back');
    expect(await refusalToRun(project, 'git revert --abort')).toBeUndefined();
    play(project, command);
    expect(await kept(project)).not.toEqual(before);
  });

  it('is refused when it takes out what git does not see', async () => {
    const project = await working('repository');
    await goOn(project);
    for (const command of ['git clean -fdx', 'git clean -xdf .', 'git stash -a'])
      expect(await refusalToRun(project, command), command).toContain('takes .dummy-proof/ back');
    // The project is hidden from git: there is nothing to put back, but all of it goes with what is ignored.
    const hidden = await working('local');
    await goOn(hidden);
    const before = await kept(hidden);
    for (const command of ['git stash -u', 'git stash pop', 'git checkout -- .', 'git reset --hard HEAD~1']) {
      expect(await refusalToRun(hidden, command), command).toBeUndefined();
      play(hidden, command);
      expect(await kept(hidden), command).toEqual(before);
    }
    expect(await refusalToRun(hidden, 'git clean -fdx')).toContain('takes .dummy-proof/ back');
    play(hidden, 'git clean -fdxq');
    await expect(kept(hidden)).rejects.toThrow('ENOENT');
  });
});
