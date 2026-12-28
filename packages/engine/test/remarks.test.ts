import { chmod, mkdir, readdir, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import {
  createProject,
  type Project,
  packsOf,
  pendingOf,
  proposeRule,
  refusalToStop,
  remarksOf,
  untold,
  waitingIn,
  whereOf,
} from '@dummy-proof/engine';
import { agree, answerRule, checkRulesFile, keepRemark, ruleToRead } from '@dummy-proof/engine/person';
import { describe, expect, it, vi } from 'vitest';
import { box, folder, put, text } from './helpers/project.ts';

const core = join(import.meta.dirname, '../../pack-core');
const sources = { core, packs: core };
const remark = {
  text: 'I told you: the signature is never translated',
  scope: 'project',
  wantsBox: true,
} as const;
const rule = 'The footer signature is never translated.';
const command = [process.execPath, '-e', 'console.log("12 files, 0 wrong")'];
const proof = {
  id: 'footer-signature',
  label: { en: 'The signature is not translated', fr: 'La signature n’est pas traduite' },
  expects: { type: 'command', command, prints: '^[1-9]\\d* files, 0 wrong$' },
};
const about = '# Clinic\n\nWhat it is.\n';

async function planned(): Promise<Project> {
  const root = await folder();
  const project: Project = {
    ...(await createProject(root, { documents: 'repository', checklist: [box('a')] })),
    agreements: join(await folder(), 'agreements.json'),
  };
  const state = JSON.parse(await text(project, 'state.json'));
  await put(project, 'state.json', JSON.stringify({ ...state, stage: 1 }));
  await put(project, 'stages/1.yaml', (await text(project, 'stages/0.yaml')).replace('stage: 0', 'stage: 1'));
  await writeFile(join(root, 'CLAUDE.md'), about);
  return project;
}
const idOf = async (project: Project) => (await remarksOf(project)).at(-1)?.id;
const documentOf = (project: Project) => readFile(join(project.root, 'CLAUDE.md'), 'utf8');

describe('what the person wants kept', () => {
  it('is told to the agent, and waits for its rule', async () => {
    const project = await planned();
    await keepRemark(project, remark);
    expect(await remarksOf(project)).toMatchObject([{ ...remark, isOver: false }]);
    expect(await untold(project)).toMatchObject([{ remark }]);
    expect(await pendingOf(project)).toEqual([]);
    expect(await ruleToRead(project)).toBeUndefined();
  });

  it('is refused before the starter kit, without words, or with a key in it', async () => {
    const project = await planned();
    for (const wrong of [{ text: ' ' }, { scope: 'everywhere' }, { text: `Use sk-${'a'.repeat(30)}` }])
      await expect(keepRemark(project, { ...remark, ...wrong } as never)).rejects.toThrow();
    const state = JSON.parse(await text(project, 'state.json'));
    await put(project, 'state.json', JSON.stringify({ ...state, stage: 0 }));
    await expect(keepRemark(project, remark)).rejects.toMatchObject({ code: 'too-soon' });
    expect(await remarksOf(project)).toEqual([]);
  });
});

describe('a rule that the agent proposes', () => {
  it('is written where the person read it, once they say yes, and nothing is before that', async () => {
    const project = await planned();
    await keepRemark(project, remark);
    await proposeRule(project, { remark: await idOf(project), rule }, sources);
    expect(await documentOf(project)).toBe(about);
    // It waits for them, and the agent does not wait with it.
    expect(await pendingOf(project)).toMatchObject([{ rule: { rule } }]);
    expect(await whereOf(project)).toMatchObject({ status: 'waiting', for: 'agent' });
    expect((await refusalToStop(project)) ?? '').not.toContain('rule');
    const read = await ruleToRead(project);
    expect(read).toMatchObject({ file: 'CLAUDE.md', before: about, line: 7, rule });
    expect(read?.after).toBe(`${about}\n## Rules to keep\n\n- ${rule}\n`);
    await expect(
      answerRule(project, sources, { print: 'another', isKept: true, hasBox: false }),
    ).rejects.toMatchObject({ code: 'changed' });
    const said = await answerRule(project, sources, {
      print: read?.print ?? '',
      isKept: true,
      hasBox: false,
    });
    expect(said).toEqual({ file: 'CLAUDE.md', line: 7 });
    expect((await documentOf(project)).split('\n')[6]).toBe(`- ${rule}`);
    expect(await pendingOf(project)).toEqual([]);
    expect((await untold(project)).at(-1)).toMatchObject({
      rule: { rule, isKept: true, scope: 'project', file: 'CLAUDE.md', line: 7 },
    });
    await expect(proposeRule(project, { remark: await idOf(project), rule }, sources)).rejects.toMatchObject({
      code: 'exists',
    });
  });

  it('is left without a trace in the project when the person says no', async () => {
    const project = await planned();
    await keepRemark(project, remark);
    await proposeRule(project, { remark: await idOf(project), rule, box: proof }, sources);
    const { print = '' } = (await ruleToRead(project)) ?? {};
    expect(await answerRule(project, sources, { print, isKept: false, hasBox: true })).toBeUndefined();
    expect(await documentOf(project)).toBe(about);
    expect((await packsOf(project, sources)).batch.some(({ id }) => id === proof.id)).toBe(false);
    expect(await ruleToRead(project)).toBeUndefined();
    expect((await untold(project)).at(-1)).toMatchObject({ rule: { rule, isKept: false } });
  });

  it('is read again when it is proposed in other words, or when its file has changed', async () => {
    const project = await planned();
    await keepRemark(project, remark);
    const id = await idOf(project);
    await proposeRule(project, { remark: id, rule: 'No.' }, sources);
    const first = await ruleToRead(project);
    await proposeRule(project, { remark: id, rule }, sources);
    const second = await ruleToRead(project);
    expect(second?.rule).toBe(rule);
    await writeFile(join(project.root, 'CLAUDE.md'), `${about}More.\n`);
    for (const one of [first, second])
      await expect(
        answerRule(project, sources, { print: one?.print ?? '', isKept: true, hasBox: false }),
      ).rejects.toMatchObject({ code: 'changed' });
    expect(await documentOf(project)).toBe(`${about}More.\n`);
  });

  it('goes at the end of its part, and the rest of the document does not move', async () => {
    const project = await planned();
    const write = (words: string) => writeFile(join(project.root, 'CLAUDE.md'), words);
    for (const [before, after, line] of [
      ['', '## Rules to keep\n\n- It holds.\n', 3],
      [
        '# A\n\n## Rules to keep\n\n- One.\n\n## Next\n\nB',
        '# A\n\n## Rules to keep\n\n- One.\n- It holds.\n\n## Next\n\nB',
        6,
      ],
      [
        '# A\r\n\r\n## Règles à tenir\r\n\r\n- Un.\r\n',
        '# A\r\n\r\n## Règles à tenir\r\n\r\n- Un.\r\n- It holds.\r\n',
        6,
      ],
      ['```\n## Rules to keep\n```\n', '```\n## Rules to keep\n```\n\n## Rules to keep\n\n- It holds.\n', 7],
      ['## Rules to keep\n', '## Rules to keep\n\n- It holds.\n', 3],
      ['## Rules to keep\n\n- One.', '## Rules to keep\n\n- One.\n- It holds.\n', 4],
      // Ends of lines of two kinds, and what is empty at the end.
      [
        '# A\r\n\nText\n## Rules to keep\n\n- One.\n',
        '# A\r\n\nText\n## Rules to keep\n\n- One.\n- It holds.\n',
        7,
      ],
      ['Text  \n\n\n', 'Text  \n\n\n## Rules to keep\n\n- It holds.\n', 6],
      ['Text  ', 'Text  \n\n## Rules to keep\n\n- It holds.\n', 5],
      // Not under a smaller title of the part.
      [
        '## Rules to keep\n\n- One.\n\n### Notes\n\nText\n',
        '## Rules to keep\n\n- One.\n- It holds.\n\n### Notes\n\nText\n',
        4,
      ],
      // A block of code that holds the marks of another one.
      [
        '````\n```\n## Rules to keep\n```\n````\n',
        '````\n```\n## Rules to keep\n```\n````\n\n## Rules to keep\n\n- It holds.\n',
        9,
      ],
      [
        '```\n~~~\n```\n\n## Rules to keep\n\n- One.\n',
        '```\n~~~\n```\n\n## Rules to keep\n\n- One.\n- It holds.\n',
        8,
      ],
      // Four spaces make words of them.
      ['    ```\n\n## Rules to keep\n\n- One.\n', '    ```\n\n## Rules to keep\n\n- One.\n- It holds.\n', 6],
      ['    ## Rules to keep\n', '    ## Rules to keep\n\n## Rules to keep\n\n- It holds.\n', 5],
      // A block that nobody ended is ended: the rule would be a line of it.
      ['# A\n\n~~~sh\nnpm test\n', '# A\n\n~~~sh\nnpm test\n~~~\n\n## Rules to keep\n\n- It holds.\n', 9],
      [
        '## Rules to keep\n\n- One.\n\n````\nnpm test',
        '## Rules to keep\n\n- One.\n\n````\nnpm test\n````\n- It holds.\n',
        8,
      ],
    ] as const) {
      await write(before);
      await keepRemark(project, remark);
      await proposeRule(project, { remark: await idOf(project), rule: 'It holds.' }, sources);
      const read = await ruleToRead(project);
      expect([read?.after, read?.line], JSON.stringify(before)).toEqual([after, line]);
      expect(after.split(/\r?\n/)[line - 1]).toBe('- It holds.');
      await answerRule(project, sources, { print: read?.print ?? '', isKept: true, hasBox: false });
      expect(await documentOf(project)).toBe(after);
    }
  });

  it('is one sentence, for a remark that waits', async () => {
    const project = await planned();
    await keepRemark(project, { ...remark, wantsBox: false });
    const id = await idOf(project);
    for (const wrong of [
      { remark: 'k-1', rule },
      { remark: id, rule: '' },
      { remark: id, rule: 'One\n\n## Another title' },
      { remark: id, rule: 'It holds <!-- from here' },
      { remark: id, rule: 'a'.repeat(501) },
      { remark: id, rule: '``` sh' },
      { remark: id, rule: 'Never open \u202Egnp.exe\u202C' },
      { remark: id, rule: `The key is sk-${'a'.repeat(30)}` },
      // They want none.
      { remark: id, rule, box: proof },
    ])
      await expect(proposeRule(project, wrong, sources), JSON.stringify(wrong)).rejects.toThrow();
    expect(await pendingOf(project)).toEqual([]);
  });
});

describe('the box of a rule', () => {
  it('is in the pack of the project, with its proof, once the person has read both', async () => {
    const project = await planned();
    for (const [id, more] of [
      ['footer-signature', {}],
      ['no-inline-style', { expects: { type: 'file', path: 'docs/style.md', contains: 'No inline style' } }],
    ] as const) {
      await keepRemark(project, remark);
      await proposeRule(
        project,
        { remark: await idOf(project), rule, box: { ...proof, id, ...more } },
        sources,
      );
      const read = await ruleToRead(project);
      expect(read?.box).toMatchObject({ id });
      await answerRule(project, sources, { print: read?.print ?? '', isKept: true, hasBox: true });
    }
    const { batch, waiting } = await packsOf(project, sources);
    // They have agreed to it by saying yes: it does not ask them again.
    expect(waiting).toBeUndefined();
    expect(await waitingIn(project, sources)).toBeUndefined();
    // Its command too, that they read with it.
    const agreed = JSON.parse(await readFile(String(project.agreements), 'utf8'));
    expect(JSON.stringify(agreed)).toContain(JSON.stringify(command));
    const theirs = ['footer-signature', 'no-inline-style'];
    expect(batch.filter(({ id }) => theirs.includes(id))).toMatchObject([
      { id: 'footer-signature', label: proof.label, expects: proof.expects },
      { id: 'no-inline-style', expects: { type: 'file', contains: 'No inline style' } },
    ]);
  });

  it('leaves no rule behind it when it cannot be taken, and none twice', async () => {
    const project = await planned();
    const own = join(await folder(), 'rules.md');
    await writeFile(own, '# Mine\n');
    const pack = join(project.root, '.dummy-proof/pack');
    for (const scope of ['project', 'all'] as const) {
      await keepRemark(project, { ...remark, scope });
      await proposeRule(project, { remark: await idOf(project), rule, box: proof }, sources);
      const { print = '', line } = (await ruleToRead(project, own)) ?? {};
      const said = await text(project, 'person.jsonl');
      const answer = () => answerRule(project, sources, { print, isKept: true, hasBox: true }, own);
      await mkdir(pack);
      await writeFile(
        join(pack, 'pack.yaml'),
        'format: 1\nname: came\nversion: "1"\nlanguages: [en, fr]\ndescription: { en: a, fr: a }\n',
      );
      // It came with the project since then, and it waits for them.
      for (const _ of [1, 2]) await expect(answer()).rejects.toMatchObject({ code: 'changed' });
      expect([await documentOf(project), await readFile(own, 'utf8')]).toEqual([about, '# Mine\n']);
      expect(await text(project, 'person.jsonl')).toBe(said);
      await rm(pack, { recursive: true });
      expect(await answer()).toMatchObject({ line });
      const words = scope === 'project' ? await documentOf(project) : await readFile(own, 'utf8');
      expect(words.split(rule)).toHaveLength(2);
      // Back to what it was, for the other one.
      await rm(pack, { recursive: true });
      await writeFile(join(project.root, 'CLAUDE.md'), about);
    }
  });

  it('is not asked for twice when the rule could not be written the first time', async () => {
    // Nobody is held back there: neither Windows, nor the one who can do all.
    if (process.platform === 'win32' || process.getuid?.() === 0) return;
    const project = await planned();
    const its = await folder();
    const own = join(its, 'rules.md');
    await writeFile(own, '# Mine\n');
    await keepRemark(project, { ...remark, scope: 'all' });
    await proposeRule(project, { remark: await idOf(project), rule, box: proof }, sources);
    const { print = '' } = (await ruleToRead(project, own)) ?? {};
    const answer = () => answerRule(project, sources, { print, isKept: true, hasBox: true }, own);
    await chmod(its, 0o500);
    await expect(answer()).rejects.toThrow();
    await chmod(its, 0o700);
    expect(await readFile(own, 'utf8')).toBe('# Mine\n');
    expect(await answer()).toMatchObject({ line: 5 });
    expect((await readFile(own, 'utf8')).split(rule)).toHaveLength(2);
    expect((await packsOf(project, sources)).batch.filter(({ id }) => id === proof.id)).toHaveLength(1);
    const said = (await text(project, 'person.jsonl')).trimEnd().split('\n').at(-1) ?? '';
    expect(JSON.parse(said)).toMatchObject({ act: 'rule', isKept: true, scope: 'all', box: proof.id });
  });

  it('is not added when the person wants the rule alone', async () => {
    const project = await planned();
    await keepRemark(project, remark);
    await proposeRule(project, { remark: await idOf(project), rule, box: proof }, sources);
    const { print = '' } = (await ruleToRead(project)) ?? {};
    await answerRule(project, sources, { print, isKept: true, hasBox: false });
    expect(await documentOf(project)).toContain(rule);
    await expect(readFile(join(project.root, '.dummy-proof/pack/pack.yaml'))).rejects.toThrow();
  });

  it('says something else than the ones that are there, in each language, and by a proof', async () => {
    const project = await planned();
    await keepRemark(project, remark);
    const id = await idOf(project);
    const { batch } = await packsOf(project, sources);
    for (const wrong of [
      { id: batch[0]?.id },
      { id: '../a' },
      { label: { en: 'Only one' } },
      { expects: { type: 'signature' } },
      { expects: { type: 'command' } },
      { expects: { type: 'command', command } },
      { expects: { type: 'command', command, prints: '(' } },
      { expects: { type: 'file', path: 'README.md' } },
      { expects: { type: 'file', path: '../README.md', contains: 'a' } },
    ])
      await expect(
        proposeRule(project, { remark: id, rule, box: { ...proof, ...wrong } }, sources),
        JSON.stringify(wrong),
      ).rejects.toThrow();
  });

  it('waits for the pack that came with the project, and that the person has not read', async () => {
    const project = await planned();
    const own = join(project.root, '.dummy-proof/pack');
    await mkdir(own);
    await writeFile(
      join(own, 'pack.yaml'),
      '# Ours\nformat: 1\nname: ours\nversion: "1"\nlanguages: [en]\ndescription: { en: a }\n',
    );
    await writeFile(
      join(own, 'batch.yaml'),
      '# Why\nboxes:\n  - id: ours\n    label: { en: Ours }\n    expects: { type: signature }\n',
    );
    await keepRemark(project, remark);
    const given = { remark: await idOf(project), rule, box: { ...proof, label: { en: 'Only one' } } };
    await expect(proposeRule(project, given, sources)).rejects.toMatchObject({ code: 'too-soon' });
    await agree(project, sources, (await waitingIn(project, sources))?.print ?? '');
    await proposeRule(project, given, sources);
    const { print = '' } = (await ruleToRead(project)) ?? {};
    await answerRule(project, sources, { print, isKept: true, hasBox: true });
    expect((await packsOf(project, sources)).batch.map(({ id }) => id)).toEqual(
      expect.arrayContaining(['ours', 'footer-signature']),
    );
    expect(await readFile(join(own, 'batch.yaml'), 'utf8')).toContain('# Why');
  });
});

describe('a rule for all the projects of the person', () => {
  it('goes in the document that they named, and the project does not know where it is', async () => {
    const project = await planned();
    const own = join(await folder(), 'rules.md');
    await writeFile(own, '# Mine\n');
    await keepRemark(project, { ...remark, scope: 'all' });
    await proposeRule(project, { remark: await idOf(project), rule }, sources);
    await expect(ruleToRead(project)).rejects.toMatchObject({ code: 'unknown' });
    const read = await ruleToRead(project, own);
    expect(read).toMatchObject({ before: '# Mine\n', line: 5 });
    await answerRule(project, sources, { print: read?.print ?? '', isKept: true, hasBox: false }, own);
    expect(await readFile(own, 'utf8')).toBe(`# Mine\n\n## Rules to keep\n\n- ${rule}\n`);
    expect(await documentOf(project)).toBe(about);
    expect(await text(project, 'person.jsonl')).not.toContain('rules.md');
    expect((await untold(project)).at(-1)).toEqual({
      id: expect.any(String),
      rule: { rule, isKept: true, scope: 'all' },
    });
  });

  it('changes one document, and no other file of the project nor of the folder where theirs is', async () => {
    const project = await planned();
    const theirs = await folder();
    const own = join(theirs, 'rules.md');
    await writeFile(own, '# Mine\n');
    for (const one of [project.root, theirs])
      for (const name of ['settings.json', 'commands.md']) await writeFile(join(one, name), '{}');
    const all = async () => {
      const found = new Map<string, string>();
      for (const root of [project.root, theirs])
        for (const one of await readdir(root, { recursive: true, withFileTypes: true })) {
          const path = join(one.parentPath, one.name);
          // What the engine keeps of the project is its own business.
          if (one.isFile() && !path.includes('.dummy-proof')) found.set(path, await readFile(path, 'utf8'));
        }
      return found;
    };
    for (const [scope, document] of [
      ['project', join(project.root, 'CLAUDE.md')],
      ['all', own],
    ] as const) {
      const before = await all();
      expect(before.size).toBeGreaterThanOrEqual(6);
      await keepRemark(project, { ...remark, scope });
      await proposeRule(project, { remark: await idOf(project), rule }, sources);
      const { print = '' } = (await ruleToRead(project, own)) ?? {};
      await answerRule(project, sources, { print, isKept: true, hasBox: false }, own);
      const after = await all();
      expect([...after.keys()]).toEqual([...before.keys()]);
      expect([...after].filter(([path, words]) => before.get(path) !== words).map(([path]) => path)).toEqual([
        document,
      ]);
    }
  });

  it('is in a document, and never in what a program keeps for itself', async () => {
    const root = await folder();
    await writeFile(join(root, 'settings.json'), '{}');
    for (const wrong of [undefined, 'rules.md', root, join(root, 'nothing.md'), join(root, 'settings.json')])
      await expect(checkRulesFile(wrong), String(wrong)).rejects.toThrow();
    await writeFile(join(root, 'rules.md'), '');
    expect(await checkRulesFile(join(root, 'rules.md'))).toContain('rules.md');
    // In the folder of a program, only the document that an agent reads first.
    vi.stubEnv('HOME', root);
    vi.stubEnv('USERPROFILE', root);
    const at = async (name: string) => {
      await mkdir(dirname(join(root, name)), { recursive: true });
      await writeFile(join(root, name), '');
      return checkRulesFile(join(root, name)).then(
        () => true,
        ({ code }) => code,
      );
    };
    for (const right of [
      '.agent/CLAUDE.md',
      '.other/AGENTS.md',
      '.config/agent/AGENTS.md',
      'notes/rules.md',
      'notes/skills.md',
      // A project of theirs that has this name.
      'code/agents/AGENTS.md',
    ])
      expect(await at(right), right).toBe(true);
    for (const wrong of [
      '.agent/agents/reviewer.md',
      '.agent/commands/CLAUDE.md',
      '.agent/skills/review/SKILL.md',
      '.agent/notes.txt',
      '.agent/NOTES.md',
      'code/other/.agent/agents/reviewer.md',
      'code/other/.editor/rules/style.mdc',
      'code/other/.forge/instructions.md',
      '.ssh/notes.txt',
      'Library/Application Support/App/rules.txt',
      // Kept in a folder that is not hidden, they are what they are.
      'dotfiles/agent/agents/reviewer.md',
      'dotfiles/agent/Commands/git/commit.md',
      'dotfiles/agent/skills/review/notes.md',
      'code/review/SKILL.md',
    ])
      expect(await at(wrong), wrong).toBe('outside');
    // Kept elsewhere, it is read there by a link: that is where the person sees it.
    await at('.dotfiles/agent/CLAUDE.md');
    await mkdir(join(root, '.linked'));
    const link = join(root, '.linked/CLAUDE.md');
    await symlink(join(root, '.dotfiles/agent/CLAUDE.md'), link);
    expect(await checkRulesFile(link)).toBe(await realpath(join(root, '.dotfiles/agent/CLAUDE.md')));
    // The other way round, a link of theirs opens nothing of a program.
    await symlink(join(root, '.agent/agents/reviewer.md'), join(root, 'notes/linked.md'));
    await expect(checkRulesFile(join(root, 'notes/linked.md'))).rejects.toMatchObject({ code: 'outside' });
    // Nor does one that is kept with the commands: it is the one that is read there.
    await symlink(join(root, 'notes/rules.md'), join(root, 'dotfiles/agent/Commands/linked.md'));
    await expect(checkRulesFile(join(root, 'dotfiles/agent/Commands/linked.md'))).rejects.toMatchObject({
      code: 'outside',
    });
    vi.unstubAllEnvs();
  });
});
