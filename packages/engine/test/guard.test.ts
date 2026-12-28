import { execFileSync } from 'node:child_process';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  type BoxTemplate,
  gateOf,
  noteCommits,
  noteStrays,
  type Project,
  packsOf,
  pendingOf,
  prove,
  refusalAtCommit,
  refusalToRun,
  requestWaiver,
  setBreakdown,
  startBatch,
} from '@dummy-proof/engine';
import { answerWaiver } from '@dummy-proof/engine/person';
import { describe, expect, it } from 'vitest';
import { box, put, text } from './helpers/project.ts';
import { git, repository, shell } from './helpers/repository.ts';

const core = fileURLToPath(new URL('../../pack-core', import.meta.url));
async function write({ root }: Project, path: string, content: string | Buffer): Promise<void> {
  await mkdir(join(root, path, '..'), { recursive: true });
  await writeFile(join(root, path), content);
}

// In pieces: a tool that looks for keys would find this one here.
const key = `sk_live_${'aB3dE5fG'.repeat(3)}`;
const commit = 'git commit -m "The code"';
const config = 'code/config.ts';

async function made(sheet = ''): Promise<Project> {
  const project = await repository({ code: { type: 'file', path: 'code/a.ts' } });
  await write(project, 'LICENSE', 'MIT License\n');
  if (sheet) await put(project, 'project.yaml', `${await text(project, 'project.yaml')}${sheet}`);
  for (const [name, value] of [
    ['user.name', 'T'],
    ['user.email', 't@example.com'],
    ['commit.gpgsign', 'false'],
  ])
    git(project, 'config', name ?? '', value ?? '');
  git(project, 'add', '-A');
  git(project, 'commit', '-qm', 'The start');
  return project;
}
const stage = async (project: Project, path: string, content: string | Buffer) => {
  await write(project, path, content);
  git(project, 'add', '--', path);
};
/** All that the engine wrote, one text after the other. */
async function kept({ root }: Project): Promise<string> {
  const folder = join(root, '.dummy-proof');
  const names = await readdir(folder, { recursive: true, withFileTypes: true });
  const files = names.filter((one) => one.isFile()).map((one) => join(one.parentPath, one.name));
  return (await Promise.all(files.map((path) => readFile(path, 'utf8')))).join('\n');
}

describe('a commit that holds a key', () => {
  it('is refused with the file, the line and the rule, and without the key', async () => {
    const project = await made();
    await stage(project, config, `export {};\n\nconst pay = "${key}";\n`);
    const refused = await refusalToRun(project, commit);
    expect(refused).toContain(`- ${config}:3: a key of a payment service (payment-key)`);
    expect(refused).toContain('"waiver_request"');
    expect(refused).not.toContain(key.slice(0, 12));
    // Out of the file and staged again, it is made.
    await stage(project, config, 'export const pay = process.env.PAY;\n');
    expect(await refusalToRun(project, commit)).toBeUndefined();
  });

  it('is refused for a file that keeps secrets, by its name', async () => {
    const project = await made();
    await stage(project, 'app/.env', 'A=1\n');
    await stage(project, '.env.example', 'A=\n');
    const refused = await refusalToRun(project, commit);
    expect(refused).toContain('- app/.env: a file that keeps secrets, by its name (secret-file)');
    expect(refused).not.toContain('.env.example:');
  });

  it('is read for the lines that it adds, and no other', async () => {
    const project = await made();
    await stage(project, config, `const pay = "${key}";\nconst a = 1;\n`);
    git(project, 'commit', '-qm', 'It is there already');
    await stage(project, config, `const pay = "${key}";\nconst a = 2;\n`);
    expect(await refusalToRun(project, commit)).toBeUndefined();
    await stage(project, config, 'const a = 2;\n');
    expect(await refusalToRun(project, commit)).toBeUndefined();
  });

  it.each([
    ['git add -A && git commit -m "The code"', true],
    ['git commit -am "The code"', true],
    ['git commit --all -m "The code"', true],
    ['timeout 60 git commit -am "The code"', true],
    ['timeout -k 5s 1m git commit -am "The code"', true],
    [`git commit -m "The code" ${config}`, true],
    ['git commit -m "The code" -- code', true],
    ['git "commit" -m x', true],
    // What is not staged is not in this one.
    [commit, false],
    ['git commit -q --amend --no-edit', false],
    ['git commit -m "$(cat <<\'EOF\'\nAdd all of it\n\nWith its tests\nEOF\n)"', false],
    ['git commit --author "A <a@example.com>" -m x; git status', false],
    ['git status', false],
  ])('is all that the command takes: %s', async (command, isTaken) => {
    const project = await made();
    await write(project, config, `const pay = "${key}";\n`);
    const refused = await refusalToRun(project, command);
    if (isTaken) expect(refused).toContain(`${config}:1`);
    else expect(refused).toBeUndefined();
  });

  it('is read in the first one too, and under any name', async () => {
    const project = await made();
    await rm(join(project.root, '.git'), { recursive: true });
    git(project, 'init', '-q');
    // Windows has no file with a quote in its name.
    const names = ['code/é t.ts', 'code/+++ b.ts', ...(process.platform === 'win32' ? [] : ['code/"q".ts'])];
    for (const name of names) await write(project, name, `++ 1\nconst pay = "${key}";\n-- 2\n`);
    git(project, 'add', '-A');
    const refused = await refusalToRun(project, commit);
    for (const name of names) expect(refused).toContain(`- ${name}:2:`);
  });

  const line = `const pay = "${key}";\n`;
  it.each<[string, string, (text: string) => string | Buffer]>([
    ['an attribute takes out of its differences', '*.dat -diff\n', (text) => text],
    ['an attribute calls a binary', '*.dat binary\n', (text) => text],
    ['an empty byte makes a binary', '', (text) => `// \0\n${text}`],
    [
      'an empty byte is in, that an attribute calls a text',
      '*.dat diff\n',
      (text) => `// \0abcdef1\n${text}`,
    ],
    ['has two bytes for each letter', '', (text) => Buffer.from(`\ufeff\n${text}`, 'utf16le')],
    [
      'has two bytes for each letter, and an attribute calls it a text',
      '*.dat diff\n',
      (text) => Buffer.from(`\ufeff\n${text}`, 'utf16le'),
    ],
    ['is a binary', '', (text) => Buffer.concat([Buffer.alloc(3e6, '\0\u0001\n'), Buffer.from(text)])],
  ])('is read in a file that git does not show: it %s', async (_, attributes, as) => {
    const project = await made();
    const at = 'code/a.dat';
    if (attributes) await stage(project, '.gitattributes', attributes);
    git(project, 'commit', '-q', '--allow-empty', '-m', 'The attributes');
    await noteCommits(project, true);
    // Not known to git yet, then staged, then in a commit.
    await write(project, at, as(line));
    expect(await refusalToRun(project, 'git add -A && git commit -m "x"')).toContain(`- ${at}:`);
    git(project, 'add', at);
    expect(await refusalToRun(project, commit)).toContain('(payment-key)');
    git(project, 'commit', '-qm', 'With it');
    expect(await noteCommits(project)).toContain(`- ${at}:`);
    // It is there already: a change beside it adds no key, and another key is one.
    await write(project, at, as(`${line}const a = 1;\n`));
    expect(await refusalToRun(project, 'git commit -am "x"')).toBeUndefined();
    git(project, 'add', at);
    expect(await refusalToRun(project, commit)).toBeUndefined();
    git(project, 'commit', '-qm', 'Beside it');
    expect(await noteCommits(project)).toBeUndefined();
    await write(
      project,
      at,
      as(`${line}const other = "${key.toUpperCase().replace('SK_LIVE', 'sk_live')}";\n`),
    );
    expect(await refusalToRun(project, 'git commit -am "x"')).toContain('(payment-key)');
    await stage(project, at, as('const a = 1;\n'));
    expect(await refusalToRun(project, commit)).toBeUndefined();
  });

  it('is refused by hand too, with the index that git gives its hook', async () => {
    const project = await made();
    await stage(project, config, `const pay = "${key}";\n`);
    const said = await refusalAtCommit(project);
    expect(said).toContain(`${config}:1`);
    expect(said).not.toContain(key);
    const index = join(project.root, '.git/other-index');
    git(project, 'read-tree', `--index-output=${index}`, 'HEAD');
    expect(await refusalAtCommit(project, index)).toBeUndefined();
  });
});

describe('something that looks like a key, and is none', () => {
  it('is in a picture, whose bytes read as an address with a password', async () => {
    const project = await made();
    const address = (between: string) =>
      Buffer.from(`\0\n9k://aZ3x${between}:q7Lm2Wd9@b4.example.com/\n`, 'latin1');
    for (const between of ['\u0001', '\u001b[', '\xff']) {
      await stage(project, 'code/a.png', address(between));
      expect(await refusalToRun(project, commit)).toBeUndefined();
    }
    await stage(project, 'code/a.png', address(''));
    expect(await refusalToRun(project, commit)).toContain('- code/a.png:2: an address with a password in it');
  });

  it('is let go by the person, as it is there, and for no other', async () => {
    const project = await made();
    const place = { stage: 0 };
    await stage(project, config, `const pay = "${key}";\n`);
    await expect(requestWaiver(project, place, 'code/a.ts', 'why')).rejects.toThrow();
    const id = await requestWaiver(project, place, config, 'It is the one of the documentation');
    const [asked] = await pendingOf(project);
    expect(asked).toMatchObject({ id, waiver: { file: config, secret: true } });
    // Asking is no go-ahead.
    expect(await refusalToRun(project, commit)).toContain(config);
    await answerWaiver(project, id, { reason: 'It is public' });
    expect(await refusalToRun(project, commit)).toBeUndefined();
    expect(await refusalAtCommit(project)).toBeUndefined();
    expect(await pendingOf(project)).toEqual([]);
    // Another content is another decision, and so is another file.
    await stage(project, 'code/b.ts', `const pay = "${key}";\n`);
    await stage(project, config, `const pay = "${key}";\nconst b = 1;\n`);
    const refused = await refusalToRun(project, commit);
    expect(refused).toContain(`${config}:1`);
    expect(refused).toContain('code/b.ts:1');
    expect(await kept(project)).not.toContain(key);
  });

  it('is another decision than a file that its stage does not allow', async () => {
    const project = await made();
    const place = { stage: 0 };
    expect(await noteStrays(project)).toEqual([]);
    await stage(project, config, `const pay = "${key}";\n`);
    expect(await noteStrays(project)).toEqual([config]);
    // To let the key go does not let the file be there.
    const print = git(project, 'hash-object', config).trim();
    const line = { at: new Date().toISOString(), by: 'the person', act: 'waive', place, file: config, print };
    await put(project, 'person.jsonl', `${JSON.stringify({ ...line, secret: true, reason: 'A sample' })}\n`);
    expect((await gateOf(project, place)).strays).toEqual([config]);
    // And the other way round.
    await put(project, 'person.jsonl', '');
    const id = await requestWaiver(project, place, config, 'It is early');
    expect((await pendingOf(project))[0]).not.toMatchObject({ waiver: { secret: true } });
    await answerWaiver(project, id, { reason: 'Fine' });
    expect((await gateOf(project, place)).strays).toEqual([]);
    expect(await refusalToRun(project, commit)).toContain(config);
    await requestWaiver(project, place, config, 'It is a sample');
    expect((await pendingOf(project))[0]).toMatchObject({ waiver: { secret: true } });
  });

  it('waits for nobody once it is out of the file, and stays refused when they say no', async () => {
    const project = await made();
    await stage(project, config, `const pay = "${key}";\n`);
    const id = await requestWaiver(project, { stage: 0 }, config, 'why');
    await write(project, config, 'export {};\n');
    expect(await pendingOf(project)).toEqual([]);
    await expect(answerWaiver(project, id, { reason: 'yes' })).rejects.toMatchObject({ code: 'changed' });
    await stage(project, config, `const pay = "${key}";\n`);
    await answerWaiver(project, id, {});
    expect(await refusalToRun(project, commit)).toContain(config);
  });

  it('is an exception that the sheet names, for its path and its rule', async () => {
    const except =
      'secrets:\n  except:\n    - { path: "tests/**", rule: payment-key }\n    - { path: code/a.ts }\n';
    const project = await made(except);
    await stage(project, 'tests/pay.ts', `const pay = "${key}";\n`);
    expect(await refusalToRun(project, commit)).toBeUndefined();
    await stage(
      project,
      'tests/pay.ts',
      `const pay = "${key}";\nconst host = "ghp_${'aB3dE5fG7h'.repeat(4)}";\n`,
    );
    const refused = await refusalToRun(project, commit);
    expect(refused).toContain('tests/pay.ts:2');
    expect(refused).not.toContain('tests/pay.ts:1');
    await stage(project, 'code/a.ts', `const pay = "${key}";\n`);
    expect(await refusalToRun(project, commit)).toContain('code/a.ts:1');
  });

  it('is not looked for when the person left the gate out', async () => {
    const project = await made('gates: none\n');
    await stage(project, config, `const pay = "${key}";\n`);
    expect(await refusalToRun(project, commit)).toBeUndefined();
    expect(await refusalAtCommit(project)).toBeUndefined();
  });

  it.each([
    `git update-index --add ${config} && git commit -m x`,
    `cat a | git update-index --index-info; git commit -m x`,
    'npm run build && git commit -m x',
    `cd . && git stage ${config} && git commit -m x`,
    'GIT_INDEX_FILE=/tmp/other git commit -m x',
    'git -C code commit -m x',
    'git --git-dir=.git --work-tree=. commit -m x',
    'git commit -m x && git update-index --add . && git commit -m y',
  ])('is looked for in all that a command could take: %s', async (command) => {
    const project = await made();
    await write(project, config, `const pay = "${key}";\n`);
    expect(await refusalToRun(project, command)).toContain(`${config}:1`);
  });

  it.each([commit, `cd . && ${commit}`, `cd "a folder"; ${commit}`, `${commit} && git push origin master`])(
    'is looked for in what is staged when nothing comes before: %s',
    async (command) => {
      const project = await made();
      await write(project, config, `const pay = "${key}";\n`);
      expect(await refusalToRun(project, command)).toBeUndefined();
    },
  );
});

describe('a commit that nobody could read before', () => {
  /** One line of a shell, as the agent runs it. */
  const run = ({ root }: Project, line: string) =>
    execFileSync(shell, ['-c', line], { cwd: root, stdio: 'ignore' });

  it.each([
    [
      'written and committed in one go',
      `printf 'const pay = "KEY";' > ${config} && git add ${config} && git commit -qm x`,
    ],
    [
      'with an index of its own',
      `cp .git/index .git/two && GIT_INDEX_FILE=.git/two git add ${config} && GIT_INDEX_FILE=.git/two git commit -qm x`,
    ],
    ['out of a stash', 'git stash pop -q --index && git commit -qm x'],
    [
      'on another branch',
      `git checkout -q -b aside && git add ${config} && git commit -qm x && git checkout -q -`,
    ],
    [
      'taken out in the next one',
      `git add ${config} && git commit -qm x && git rm -q ${config} && git commit -qm y`,
    ],
  ])('is told as soon as it is there: %s', async (how, line) => {
    const project = await made();
    expect(await noteCommits(project, true)).toBeUndefined();
    if (!line.startsWith('printf')) await write(project, config, `const pay = "${key}";\n`);
    if (how.includes('stash')) run(project, `git add ${config} && git stash -q`);
    expect(await noteCommits(project)).toBeUndefined();
    run(project, line.replace('KEY', key));
    const said = await noteCommits(project);
    expect(said).toMatch(/- code\/config\.ts:1 \(commit [0-9a-f]{7,}\): a key of a payment service/);
    expect(said).not.toContain(key);
    expect(await kept(project)).not.toContain(key);
    // Once is enough, and what it is undone by holds none.
    expect(await noteCommits(project)).toBeUndefined();
  });

  it('is told for what is new, as the person let it go or not', async () => {
    const project = await made();
    await stage(project, 'code/old.ts', `const pay = "${key}";\n`);
    git(project, 'commit', '-qm', 'Before the session');
    expect(await noteCommits(project, true)).toBeUndefined();
    await stage(project, 'code/new.ts', 'export {};\n');
    git(project, 'commit', '-qm', 'Nothing there');
    expect(await noteCommits(project)).toBeUndefined();
    await stage(project, config, `const pay = "${key}";\n`);
    await answerWaiver(project, await requestWaiver(project, { stage: 0 }, config, 'It is public'), {
      reason: 'It is public',
    });
    git(project, 'commit', '-qm', 'Let go');
    expect(await noteCommits(project)).toBeUndefined();
    git(project, 'reset', '-q', '--soft', 'HEAD~1');
    expect(await noteCommits(project)).toBeUndefined();
  });

  it('is looked for again after what was seen last cannot be read', async () => {
    const project = await made();
    await noteCommits(project, true);
    await put(project, 'proofs/raw/commits.json', '["4b8');
    expect(await noteCommits(project, true)).toBeUndefined();
    await stage(project, config, `const pay = "${key}";\n`);
    git(project, 'commit', '-qm', 'x');
    expect(await noteCommits(project)).toContain('code/config.ts:1');
  });

  it('is not looked for without the gate, nor without a repository', async () => {
    const project = await made('gates: none\n');
    await noteCommits(project, true);
    await stage(project, config, `const pay = "${key}";\n`);
    git(project, 'commit', '-qm', 'x');
    expect(await noteCommits(project)).toBeUndefined();
    await rm(join(project.root, '.git'), { recursive: true });
    expect(await noteCommits(project)).toBeUndefined();
  });
});

describe('the box of the secrets', () => {
  const boxes: BoxTemplate[] = [box('secrets', { type: 'secrets' }), box('commit', { type: 'commit' })];

  it('is proven by what the batch changed, and says where the rest is', async () => {
    const project = await made();
    // There before the batch, it is not its doing.
    await stage(project, 'code/old.ts', `const pay = "${key}";\n`);
    git(project, 'commit', '-qm', 'Before');
    const at = async (stage: number) =>
      put(
        project,
        'state.json',
        (await text(project, 'state.json')).replace(/"stage": \d/, `"stage": ${stage}`),
      );
    await at(3);
    await put(
      project,
      'stages/4.yaml',
      (await text(project, 'stages/0.yaml')).replace('stage: 0', 'stage: 4'),
    );
    await write(project, 'docs/adr/0001-pay.md', '# Pay\n');
    await put(
      project,
      'project.yaml',
      `${await text(project, 'project.yaml')}tests: { acceptance: 'tests/{batch}/' }\n`,
    );
    await setBreakdown(project, [
      { id: 'pay', record: 'docs/adr/0001-pay.md', needs: [], isFoundation: true },
    ]);
    await at(4);
    await startBatch(project, 'pay', boxes);
    const place = { batch: 'pay' };
    expect(await prove(project, place, 'secrets')).toMatchObject({ passed: true });
    await write(project, config, `const pay = "${key}";\n`);
    const [seen] = (await gateOf(project, place)).boxes;
    expect(seen).toMatchObject({ status: 'empty', stale: true });
    const proof = await prove(project, place, 'secrets');
    expect(proof).toMatchObject({
      reason: 'secret-found',
      files: [config],
      found: [{ path: config, line: 1, rule: 'payment-key' }],
    });
    expect((await gateOf(project, place)).boxes[0]?.last?.found).toEqual(proof.found);
    expect(await kept(project)).not.toContain(key);
    const id = await requestWaiver(project, place, config, 'It is public');
    await answerWaiver(project, id, { reason: 'It is public' });
    expect(await prove(project, place, 'secrets')).toMatchObject({ passed: true });
    // Taken out of the file, it is still in the commit that held it.
    await stage(project, 'code/pay.ts', `const other = "${key}";\n`);
    git(project, 'commit', '-qm', 'With it');
    await stage(project, 'code/pay.ts', 'export {};\n');
    git(project, 'commit', '-qm', 'Without it');
    expect(await prove(project, place, 'secrets')).toMatchObject({
      reason: 'secret-found',
      found: [{ path: 'code/pay.ts', line: 1, commit: expect.stringMatching(/^[0-9a-f]{7,}$/) }],
    });
    git(project, 'reset', '-q', '--soft', 'HEAD~2');
    expect(await prove(project, place, 'secrets')).toMatchObject({ passed: true });
  });
});

describe('a gate in option', () => {
  it('is the one of the secrets, unless the person says no', async () => {
    const at = { core, packs: join(core, '../none') };
    const ids = async (project: Project) => (await packsOf(project, at)).batch.map(({ id }) => id);
    expect((await ids(await made())).slice(-2)).toEqual(['secrets', 'commit']);
    expect(await ids(await made('gates: none\n'))).not.toContain('secrets');
    // A slip in the file, or the name of another one, does not take it away.
    for (const said of ['[Secrets]', 'secret', '[other]', '[]', 'true']) {
      const project = await made(`gates: ${said}\n`);
      await stage(project, config, `const pay = "${key}";\n`);
      expect(await refusalToRun(project, commit), said).toContain(`${config}:1`);
    }
    const [aside] = [await made('gates: [none, other]\n')];
    await stage(aside, config, `const pay = "${key}";\n`);
    expect(await refusalToRun(aside, commit)).toBeUndefined();
    await expect(ids(await made('gates: [other]\n'))).rejects.toMatchObject({ code: 'unknown' });
  });
});
