import fs, { mkdir, readFile, writeFile } from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ask,
  fieldsOfStack,
  filesToSign,
  gateOf,
  identityOf,
  type Project,
  packsOf,
  pendingOf,
  prove,
  type Question,
  readPack,
  refusalToWrite,
  templateOf,
  whereOf,
} from '@dummy-proof/engine';
import { fillIdentity, rule, signBox, valueFrom } from '@dummy-proof/engine/person';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { parse } from 'yaml';
import { file, folder, start, text } from './helpers/project.ts';

const core = fileURLToPath(new URL('../../pack-core', import.meta.url));
const sources = { core, packs: join(core, 'none') };
const all = (await readPack(core)).stages[1] ?? [];
/** The gate of a project that is not made for others. */
const boxes = all.filter(({ when }) => !when);
const stage = { stage: 1 };
const specs = 'docs/specs.md';

async function write(project: Project, path: string, content: string): Promise<void> {
  const whole = join(project.root, path);
  await mkdir(dirname(whole), { recursive: true });
  await writeFile(whole, content);
}

/** A project at its planning, with the gate of the pack and the agreements of the person beside it. */
async function planned(checklist = boxes): Promise<Project> {
  const project = await start('repository', checklist);
  const at = (from: string) => join(project.root, '.dummy-proof', from);
  await writeFile(
    at('stages/1.yaml'),
    (await readFile(at('stages/0.yaml'), 'utf8')).replace('stage: 0', 'stage: 1'),
  );
  await writeFile(
    at('state.json'),
    (await readFile(at('state.json'), 'utf8')).replace('"stage": 0', '"stage": 1'),
  );
  await write(project, 'docs/history.md', '# The brief\n\nBookings without a phone.\n');
  return { ...project, agreements: join(await folder(), 'agreements.json') };
}

/** The specs of the pack, with a sentence under each title. */
const written = async (project: Project, more = ''): Promise<string> =>
  `${(await templateOf(project, sources, specs)).replace(/<!--[\s\S]*?-->/g, 'Something is said here.')}\n${more}`;

const choice = (more: Partial<Question> = {}): Question => ({
  text: 'Which database?',
  options: ['SQLite', 'PostgreSQL'],
  recommended: 'SQLite',
  why: 'One file is enough',
  ...more,
});
const answer = async (project: Project, question: Question, words: string): Promise<string> => {
  const [id = ''] = await ask(project, [question]);
  const [ruling] = await rule(project, [{ id, answer: words }]);
  return ruling?.id ?? '';
};
const statusOf = async (project: Project, id: string) =>
  (await gateOf(project, stage)).boxes.find((box) => box.id === id)?.status;
const signIt = async (project: Project, id: string) => {
  const { print } = await filesToSign(project, stage, id);
  return signBox(project, stage, id, print);
};

describe('the form of the specs', () => {
  it('is the one of the pack, in the language of the documents, with the name of the project', async () => {
    const project = await planned();
    expect(await templateOf(project, sources, specs)).toMatch(/^# engine-\w+ – The specs\n/);
    await fillIdentity(project, { documentsLanguage: 'fr', name: 'Clinique' });
    expect(await templateOf(project, sources, specs)).toMatch(/^# Clinique – Les specs\n/);
    // One it does not have in German: the titles stay in English.
    await fillIdentity(project, { documentsLanguage: 'de' });
    expect(await templateOf(project, sources, specs)).toContain('## The stack');
    await expect(templateOf(project, sources, 'docs/other.md')).rejects.toMatchObject({
      code: 'unknown',
      message: expect.stringContaining(specs),
    });
  });

  it.each(['en', 'fr'])(
    'has each section the gate looks for, and none is full before it is written: %s',
    async (language) => {
      const project = await planned();
      await fillIdentity(project, { documentsLanguage: language });
      const form = await templateOf(project, sources, specs);
      await write(project, specs, form);
      const empty = await prove(project, stage, 'specs-written');
      expect(empty).toMatchObject({ passed: false, reason: 'no-section', files: [specs] });
      expect(empty.sections).toHaveLength(10);
      await write(project, specs, await written(project));
      expect(await prove(project, stage, 'specs-written')).toMatchObject({ passed: true });
    },
  );

  it.each([
    ['## The stack', '## What we use'],
    ['## The stack\n\nSomething is said here.', '## The stack\n\n### Tests\n\n---\n'],
    ['## The stack\n\nSomething is said here.', '## The stack\n\n<!-- Something is said here. -->'],
    ['## The stack', '```\n## The stack'],
  ])('is not followed without its stack: %s', async (before, after) => {
    const project = await planned();
    const whole = await written(project);
    expect(whole).toContain(before);
    await write(project, specs, whole.replace(before, after));
    const proof = await prove(project, stage, 'specs-written');
    expect(proof.passed).toBe(false);
    expect(proof.sections?.map(({ en }) => en)).toContain('The stack');
  });

  it('takes a title with a number, another case, or something under its own titles', async () => {
    const project = await planned();
    const whole = (await written(project))
      .replace('## The stack', '## 8. the STACK ##')
      .replace('## In short', '## **In short**')
      .replace('## The risks\n\nSomething is said here.', '## The risks\n\n### Data\n\n| One | Two |');
    await write(project, specs, whole);
    expect(await prove(project, stage, 'specs-written')).toMatchObject({ passed: true });
  });
});

describe('the stack', () => {
  it('is decided once each ruling about it is in the specs, and one at least', async () => {
    const project = await planned();
    await write(project, specs, await written(project));
    // Another ruling says nothing of it.
    await answer(project, choice({ text: 'Which name?' }), 'SQLite');
    expect(await prove(project, stage, 'stack')).toMatchObject({ passed: false, reason: 'no-ruling' });
    const data = await answer(project, choice({ about: 'stack' }), 'SQLite');
    expect(await prove(project, stage, 'stack')).toMatchObject({
      passed: false,
      reason: 'not-written-down',
      rulings: [data],
    });
    await write(project, specs, await written(project, `SQLite (${data})`));
    expect(await prove(project, stage, 'stack')).toMatchObject({ passed: true, rulings: [data] });
    // One more since: the box is empty again, until it is written too.
    await answer(project, choice({ text: 'Which language?', about: 'stack' }), 'PostgreSQL');
    expect(await statusOf(project, 'stack')).toBe('empty');
    await expect(ask(project, [choice({ about: 'money' as never })])).rejects.toMatchObject({
      code: 'damaged',
    });
  });

  it('fills its fields in the sheet, where the rest of the engine reads them, and is agreed to once', async () => {
    const project = await planned();
    expect(await prove(project, stage, 'stack-fields')).toMatchObject({
      reason: 'field-missing',
      // A product without pages answers at no address.
      fields: fieldsOfStack.filter((one) => one !== 'localAddress'),
    });
    const fields: [string, string, string][] = [
      ['code', 'src, tests, package.json', 'src'],
      ['testFiles', 'tests, src/**/*.test.{ts,tsx}', 'tests'],
      ['testCommand', 'npm test -- --outputFile "var/my report.xml"', 'npm test'],
      ['testReport', 'var/junit.xml', 'junit.xml'],
      ['localStack', "docker compose up '--wait'", 'npm start'],
    ];
    for (const [field, first, second] of fields) {
      const question = choice({ options: [first, second], recommended: first, field: field as never });
      await answer(project, question, first);
    }
    expect(parse(await text(project, 'project.yaml'))).toMatchObject({
      writes: { code: ['src', 'tests', 'package.json'] },
      tests: {
        command: ['npm', 'test', '--', '--outputFile', 'var/my report.xml'],
        report: 'var/junit.xml',
        files: ['tests', 'src/**/*.test.{ts,tsx}'],
      },
      stack: { command: ['docker', 'compose', 'up', '--wait'] },
    });
    expect(await prove(project, stage, 'stack-fields')).toMatchObject({ passed: true });
    // They have read these commands and chosen them.
    const { projects } = JSON.parse(await readFile(project.agreements ?? '', 'utf8'));
    expect(projects[project.root].commands).toEqual([
      ['npm', 'test', '--', '--outputFile', 'var/my report.xml'],
      ['docker', 'compose', 'up', '--wait'],
    ]);
    // The kickoff does not wait for them.
    expect((await identityOf(await start())).missing).not.toContain('testCommand');
  });

  it('has no command that only a shell would understand, and no place out of the code', () => {
    for (const command of [
      'npm test && rm -rf .',
      'npm test | tee a',
      'npm test > a',
      'echo $HOME',
      'echo `id`',
      'CI=1 npm test',
      'npm "test',
      'a\nb',
      'npm test\u202e',
      'np\u200bm test',
      '""',
      ' ',
    ]) {
      expect(() => valueFrom('testCommand', command), command).toThrow('Not a value');
    }
    expect(valueFrom('localStack', 'make  up \'a b\'c ""')).toEqual(['make', 'up', 'a bc', '']);
    // Windows writes a path with what a shell of the other systems takes for itself.
    const { platform } = process;
    const on = (value: string) => Object.defineProperty(process, 'platform', { value });
    onTestFinished(() => void on(platform));
    const command = '"C:\\Program Files\\php\\php.exe" vendor\\bin\\phpunit';
    on('win32');
    expect(valueFrom('testCommand', command)).toEqual([
      'C:\\Program Files\\php\\php.exe',
      'vendor\\bin\\phpunit',
    ]);
    on('linux');
    expect(() => valueFrom('testCommand', command)).toThrow('Not a value');
    for (const code of ['docs', './docs/a', '.', '../src', '/src', '.git', '.dummy-proof/a', 'C:\\src', ''])
      expect(() => valueFrom('code', code), code).toThrow('Not a value');
    expect(valueFrom('code', 'src, docsify, .github')).toEqual(['src', 'docsify', '.github']);
    for (const report of ['../junit.xml', '/tmp/junit.xml', 'junit.json'])
      expect(() => valueFrom('testReport', report), report).toThrow('Not a value');
  });

  it('has its place in a sheet that was left empty, or that holds something else there', async () => {
    const project = await planned();
    const sheet = await text(project, 'project.yaml');
    await writeFile(file(project, 'project.yaml'), `${sheet}# Mine\ntests:\nwrites: later\n`);
    const question = choice({
      options: ['npm test', 'make test'],
      recommended: 'npm test',
      field: 'testCommand',
    });
    await answer(project, question, 'make test');
    await answer(project, { ...question, options: ['src', 'app'], recommended: 'src', field: 'code' }, 'src');
    const after = await text(project, 'project.yaml');
    expect(after).toContain('# Mine');
    expect(parse(after)).toMatchObject({ tests: { command: ['make', 'test'] }, writes: { code: ['src'] } });
  });
});

describe('a question that waits', () => {
  it('keeps the gate closed, before its box is proven and after', async () => {
    const project = await planned();
    const [id = ''] = await ask(project, [choice()]);
    expect(await prove(project, stage, 'no-open-question')).toMatchObject({
      passed: false,
      reason: 'not-answered',
      questions: 1,
    });
    await rule(project, [{ id, answer: 'SQLite' }]);
    expect(await prove(project, stage, 'no-open-question')).toMatchObject({ passed: true });
    expect(await statusOf(project, 'no-open-question')).toBe('ticked');
    await ask(project, [choice({ text: 'And the backups?' })]);
    expect(await statusOf(project, 'no-open-question')).toBe('empty');
  });
});

describe('the specs the person signs', () => {
  /** All that is for the agent is proven. */
  async function ready(): Promise<{ project: Project; whole: string }> {
    const project = await planned();
    await fillIdentity(project, {
      code: ['src'],
      testFiles: ['tests'],
      testCommand: ['npm', 'test'],
      testReport: 'junit.xml',
      localStack: ['npm', 'start'],
    });
    const data = await answer(project, choice({ about: 'stack' }), 'SQLite');
    const whole = await written(project, `SQLite (${data})\n`);
    await write(project, specs, whole);
    for (const id of ['specs-written', 'stack', 'stack-fields', 'no-open-question'])
      expect(await prove(project, stage, id), id).toMatchObject({ passed: true });
    return { project, whole };
  }

  it('wait for them once the rest is there, and are theirs to read whole', async () => {
    const early = await planned();
    await write(early, specs, 'Not finished');
    const signatures = async (project: Project) =>
      (await pendingOf(project)).flatMap((one) => ('signature' in one ? [one.signature] : []));
    // Written, and still changing: nobody is called to read it.
    expect((await signatures(early)).every((one) => one.early)).toBe(true);
    expect((await whereOf(early)).pending).toEqual([]);

    const { project, whole } = await ready();
    expect(await signatures(project)).toEqual([
      { place: stage, box: 'inventory' },
      { place: stage, box: 'specs' },
    ]);
    expect((await whereOf(project)).pending).toHaveLength(2);
    const { files, label, print } = await filesToSign(project, stage, 'inventory');
    expect(files.map(({ path }) => path)).toEqual(['docs/history.md', specs]);
    expect(files[1]?.text).toBe(whole);
    expect(label).toMatchObject({ en: expect.stringContaining('Each idea') });
    // The mark of the files, as they are signed.
    const proof = await signBox(project, stage, 'inventory', print);
    expect(proof).toMatchObject({ passed: true, tree: print });
    const said = (await text(project, 'person.jsonl')).trim().split('\n').at(-1) ?? '';
    expect(JSON.parse(said)).toMatchObject({ act: 'sign', box: 'inventory', files: print });
  });

  it('are not signed as they were before they changed', async () => {
    const { project, whole } = await ready();
    const { print } = await filesToSign(project, stage, 'specs');
    await write(project, specs, `${whole}One more thing\n`);
    await expect(signBox(project, stage, 'specs', print)).rejects.toMatchObject({ code: 'changed' });
  });

  it('do not change once they are signed, until the person gives another ruling', async () => {
    const { project, whole } = await ready();
    expect(await refusalToWrite(project, specs)).toBeUndefined();
    await signIt(project, 'inventory');
    // One signature of the two: they are still at it.
    expect(await refusalToWrite(project, specs)).toBeUndefined();
    await signIt(project, 'specs');
    const refused = await refusalToWrite(project, specs);
    expect(refused).toContain('The person signed "docs/specs.md"');
    expect(refused).toContain('"ask"');
    expect((await gateOf(project, stage)).open).toBe(true);

    // Asked, it is not decided yet.
    const [id = ''] = await ask(project, [
      choice({ text: 'Two languages?', options: ['Yes', 'No'], recommended: 'No' }),
    ]);
    expect(await refusalToWrite(project, specs)).toContain('signed');
    const [ruling] = await rule(project, [{ id, answer: 'Yes' }]);
    expect(await refusalToWrite(project, specs)).toBeUndefined();
    await write(project, specs, `${whole}Two languages (${ruling?.id})\n`);
    // What they signed is not there any more: they sign again, and it is settled again.
    const { missing } = await gateOf(project, stage);
    expect(missing).toEqual(expect.arrayContaining(['inventory', 'specs']));
    for (const box of ['specs-written', 'stack', 'no-open-question']) await prove(project, stage, box);
    await signIt(project, 'inventory');
    await signIt(project, 'specs');
    expect(await refusalToWrite(project, specs)).toContain('signed');
  });

  it('show the name alone of what is not a text', async () => {
    const { project } = await ready();
    await write(project, specs, 'a\0b');
    expect((await filesToSign(project, stage, 'specs')).files).toEqual([{ path: specs }]);
    await expect(filesToSign(project, stage, 'stack')).rejects.toMatchObject({ code: 'unproven' });
  });

  it('are not shown when they change while they are read', async () => {
    const project = await planned();
    await write(project, specs, await written(project));
    const { open } = fs;
    // Another program, that writes at the worst moment.
    const changing = vi.spyOn(fs, 'open').mockImplementation(async (path, ...rest) => {
      const file = await open(path, ...rest);
      if (String(path).endsWith('specs.md')) await writeFile(String(path), 'Something else');
      return file;
    });
    syncBuiltinESMExports();
    try {
      await expect(filesToSign(project, stage, 'inventory')).rejects.toMatchObject({ code: 'changed' });
    } finally {
      changing.mockRestore();
      syncBuiltinESMExports();
    }
    expect((await filesToSign(project, stage, 'inventory')).files[1]?.text).toBe('Something else');
  });
});

describe('the frank look at a project that is made for others', () => {
  const market = 'docs/market.md';
  const sources3 = [
    '- Two of them are free, https://one.example/pricing, 2026-12-27',
    '- 2026-12-26: people ask for it, http://forum.example/t/12',
    '- [Its price](https://three.example) (2026-12-27)',
  ].join('\n');
  const form = async (project: Project, language = 'en') => {
    await fillIdentity(project, { documentsLanguage: language });
    const text = await templateOf(project, sources, market);
    return text.replace(/<!--[\s\S]*?-->/g, 'Something is said here.');
  };
  const reasonOf = async (project: Project, id: string) => {
    const said = await prove(project, stage, id);
    return said.passed ? 'passed' : said.reason;
  };

  it('is asked of what is to sell or to publish, and of nothing else', async () => {
    const project = await start();
    const gate = async () => (await packsOf(project, sources)).stages[1]?.map(({ id }) => id);
    for (const purpose of ['sell', 'publish']) {
      await fillIdentity(project, { purpose });
      expect((await gate())?.slice(0, 4)).toEqual([
        'market',
        'market-sources',
        'market-ruling',
        'specs-written',
      ]);
    }
    for (const purpose of ['internal', 'learn']) {
      await fillIdentity(project, { purpose });
      expect((await gate())?.[0]).toBe('specs-written');
    }
    await expect(fillIdentity(project, { purpose: 'fame' })).rejects.toMatchObject({ code: 'damaged' });
    // The one that never said it, and whose planning began before the question was there.
    const older = await planned();
    expect((await identityOf(older)).missing).toContain('purpose');
    expect((await gateOf(older, stage)).boxes[0]).toMatchObject({ id: 'specs-written' });
  });

  it('has each of its parts, in either language', async () => {
    const project = await planned(all);
    expect(await reasonOf(project, 'market')).toBe('no-file');
    for (const language of ['en', 'fr']) {
      const text = await form(project, language);
      await write(project, market, text);
      expect(await reasonOf(project, 'market'), language).toBe('passed');
      // It is proven before the person answers: another box asks for that.
      const decided = /(## (What was decided|Ce qui a été tranché)\n)[^#]*/;
      expect(text).toMatch(decided);
      await write(project, market, text.replace(decided, '$1\n'));
      expect(await reasonOf(project, 'market'), language).toBe('passed');
      await write(project, market, text.replace(/(## (What can end it|Ce qui peut le tuer)\n)[^#]*/, '$1\n'));
      expect(await reasonOf(project, 'market'), language).toBe('no-section');
    }
  });

  it('names three sources, with the day each one was read', async () => {
    const project = await planned(all);
    const text = await form(project);
    const lines = sources3.split('\n');
    const [one = ''] = lines;
    const without: [said: string, named: number][] = [
      ['', 0],
      [lines.slice(1).join('\n'), 2],
      // A day in an address is the one of the page, and not the one it was read.
      [sources3.replace('/pricing, 2026-12-27', '/2026-12-27/pricing'), 2],
      [sources3.replace('https://three.example', 'three'), 2],
      // On the line after, it is of nothing.
      [sources3.replace(' (2026-12-27)', '\n2026-12-27'), 2],
      // The same one is one source, and nobody read anything on a day that is not one.
      [[one, one, one].join('\n'), 1],
      [sources3.replaceAll('2026-12', '2026-13'), 0],
      [`<!--\n${sources3}\n-->`, 0],
      [sources3.replaceAll(/20\d\d/g, '2099'), 0],
      // One page is one source, however its address is written.
      [
        [
          'https://one.example/pricing',
          'http://www.one.example/pricing/',
          'HTTPS://one.example/pricing#monthly',
          'https://one.example/pricing?utm_source=a&utm_medium=b.',
        ]
          .map((address) => `- ${address} (2026-12-27)`)
          .join('\n'),
        1,
      ],
      // Nobody else can read what is on this computer, and a number is no site.
      [sources3.replace(/\w+:\/\/\w+\.example/g, 'http://localhost:3000'), 0],
      [sources3.replace(/\w+:\/\/\w+\.example/g, 'https://1'), 0],
      [sources3.replace(/\w+:\/\/\w+\.example/g, 'https://nas.local'), 0],
      // A line of a list has a space after its mark.
      [sources3.replaceAll('- ', '-'), 0],
      // A comment that begins after a block of code is one.
      [`\`\`\`html\n<p>\n\`\`\`\n<!--\n${sources3}`, 0],
    ];
    for (const [said, named] of without) {
      await write(project, market, `${text}\n${said}\n`);
      expect(await prove(project, stage, 'market-sources'), said).toMatchObject({
        passed: false,
        reason: 'few-sources',
        filled: { done: named, of: 3 },
      });
    }
    const table = lines.map((line) => line.replace('- ', '| ').replace(', http', ' | http')).join('\n');
    const numbered = lines.map((line, i) => line.replace('-', `${i + 1}.`)).join('\n');
    // It names one that is known, then its own.
    const beside = sources3.replace('http://forum', 'https://one.example/pricing http://forum');
    const quoted = sources3.replaceAll('- ', '> - ');
    // Three pages of an encyclopedia, one of each letter.
    const letters = ['a', 'b', 'c'];
    const pages = letters.map((one) => `- https://en.wiki.example/wiki/Name_(${one}) 2026-12-27`).join('\n');
    // What is written as code opens no comment.
    const code = `A comment begins with \`<!--\`.\n\n${sources3}`;
    const block = `\`\`\`html\n<!-- it goes on\n\`\`\`\n\n${sources3}`;
    const inList = `- For example:\n\n    \`\`\`html\n    <!-- it goes on\n    \`\`\`\n\n${sources3}`;
    const list = sources3.replaceAll('- ', '  * ');
    for (const said of [sources3, beside, list, numbered, table, quoted, pages, code, block, inList]) {
      await write(project, market, `${text}\n${said}\n`);
      expect(await reasonOf(project, 'market-sources'), said).toBe('passed');
    }
  });

  it('is decided only where a gate waits for it', async () => {
    const about = (one: Question['about']) => [choice(one ? { about: one } : {})];
    const without = await planned();
    await expect(ask(without, about('market'))).rejects.toMatchObject({ code: 'not-at-work' });
    expect(await ask(without, about('stack'))).toHaveLength(1);
    expect(await ask(await planned(all), about('market'))).toHaveLength(1);
  });

  it('is over once the person has said what comes of it, and is not written after the planning', async () => {
    const project = await planned(all);
    await write(project, market, `${await form(project)}\n${sources3}\n`);
    expect(await reasonOf(project, 'market-ruling')).toBe('no-ruling');
    // The answer to something else is not this one.
    await answer(project, choice({ about: 'stack' }), 'SQLite');
    expect(await reasonOf(project, 'market-ruling')).toBe('no-ruling');
    const what = { text: 'What comes of it?', options: ['go on', 'stop here'], recommended: 'go on' };
    const id = await answer(project, choice({ ...what, about: 'market' }), 'go on');
    expect(await reasonOf(project, 'market-ruling')).toBe('not-written-down');
    await write(project, market, `${await form(project)}\nGo on (${id}).\n${sources3}\n`);
    expect(await reasonOf(project, 'market-ruling')).toBe('passed');
    // Nobody writes it for a project that is not made for others.
    for (const purpose of ['internal', 'learn', undefined]) {
      if (purpose) await fillIdentity(project, { purpose });
      expect(await refusalToWrite(project, market), purpose).toContain('is not written now');
    }
    await fillIdentity(project, { purpose: 'sell' });
    expect(await refusalToWrite(project, market)).toBeUndefined();
    const at = join(project.root, '.dummy-proof/state.json');
    for (const other of [0, 2, 3, 4]) {
      const state = JSON.parse(await readFile(at, 'utf8'));
      await writeFile(at, JSON.stringify({ ...state, stage: other }));
      expect(await refusalToWrite(project, market), String(other)).toContain('is not written now');
    }
  });
});
