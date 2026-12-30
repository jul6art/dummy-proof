import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { doingOf, openProject, readState, turnOf } from '@dummy-proof/engine';
import { type ElectronApplication, expect, test } from '@playwright/test';
import { appFolder, launch, quit } from './app.ts';
import { patience } from './patience.ts';
import {
  about,
  allFromHere,
  ask,
  begins,
  ends,
  folderOfItsOwn,
  neverBlocked,
  Person,
  prove,
  state,
} from './whole.ts';

// The other way through the eight stages, from an empty folder too: a tool of the command line, that has nothing to draw and
// that does not go online, led in French, whose documents stay out of the repository. What does not go well has its part in
// it: a finding, a waiver, a workaround, and a decision that changes once everything is written.

/** All that the agent does by itself, by what it is told. */
async function lines(root: string): Promise<Record<string, object[] | object[][]>> {
  const form = async (name: string) =>
    readFile(join(appFolder, `../pack-core/documents/${name}.fr.md`), 'utf8');
  const write = (path: string, content: string) => ({
    use: 'Write',
    input: { file_path: join(root, path), content },
  });
  const run = (command: string) => ({ use: 'Bash', input: { command } });
  const commit = (message: string) => run(`git add -A && git commit -qm "${message}"`);

  const kickoff = ask(
    about('À quoi sert-il ?', ['publish', 'learn'], { field: 'purpose' }),
    about('Qui peut se servir de ce travail ?', ['MIT', 'all-rights-reserved'], { field: 'license' }),
    about('Qui voit le dépôt ?', ['public', 'private'], { field: 'visibility' }),
    about('Où vont les documents ?', ['local', 'repository'], { field: 'documents' }),
    about('Dans quelle langue se parle-t-on ?', ['fr', 'en'], { field: 'conversation' }),
    about('Dans quelle langue sont les documents ?', ['fr', 'en'], { field: 'documentsLanguage' }),
    about('Dans quelle langue est le code ?', ['en', 'fr'], { field: 'codeLanguage' }),
    about("Quelles langues parle l'outil ?", ['fr', 'fr, en'], { field: 'interfaceLanguages' }),
    about('Quand le travail est-il poussé ?', ['never', 'on-request'], { field: 'push' }),
    about('Va-t-il en ligne ?', ['no', 'yes'], { field: 'goesOnline' }),
  );
  const stack = ask(
    about('Où va le code ?', ['src, tests, .gitignore', 'lib'], { field: 'code' }),
    about('Quels fichiers sont des essais ?', ['tests', 'spec'], { field: 'testFiles' }),
    about("Qu'est-ce qui lance les essais ?", ['node tests/run.mjs', 'npm test'], { field: 'testCommand' }),
    about('Où est leur rapport ?', ['junit.xml', 'var/junit.xml'], { field: 'testReport' }),
    about("Qu'est-ce qui le démarre ici ?", ['none', 'npm start'], { field: 'localStack' }),
    about('Avec quoi est-il écrit ?', ['Node.js', 'Go'], { about: 'stack' }),
  );
  const market = (await form('market'))
    .replace('{{name}}', 'Créneaux')
    .replace(/<!--[\s\S]*?-->/g, 'Deux outils le font déjà, et aucun hors ligne.');
  const sources = ['un', 'deux', 'trois'].map((name) => `- Son prix, https://${name}.example, 2026-12-27\n`);
  const specs = (await form('specs'))
    .replace('{{name}}', 'Créneaux')
    .replace(/<!--[\s\S]*?-->/g, 'Il liste les créneaux libres (R-12). Node.js (R-18).');

  const batches = [
    { id: 'base', record: 'docs/adr/0001-base.md', needs: [], isFoundation: true },
    { id: 'list', record: 'docs/adr/0002-list.md', needs: ['base'], isFoundation: false },
  ];
  const titles: Record<string, string> = { base: 'Le socle', list: 'Lister les créneaux' };
  const record = await form('record');
  const records = batches.flatMap(({ id, record: path }, i) => [
    write(
      path,
      record
        .replace(/^# .*/, `# ADR-0${i + 1} — ${titles[id]}`)
        .replace(
          /<!--[\s\S]*?-->/g,
          'Un créneau dure trente minutes (R-21). Les essais sont au même endroit (R-20).',
        )
        .replace(/^- \[ \].*$/m, `- [ ] ${titles[id]}`),
    ),
    write(`tests/acceptance/${id}/opens.js`, `// ${titles[id]} : src/${id}.js est là.\n`),
  ]);
  // A test is a file, and says what the code must hold.
  const runner =
    "import{existsSync,readdirSync,readFileSync,writeFileSync}from'node:fs';let isRed=false;const cases=[];" +
    "for(const id of readdirSync('tests/acceptance'))for(const name of readdirSync('tests/acceptance/'+id)){" +
    "const code='src/'+id+'.js';const wants=/holds (\\w+)/.exec(readFileSync('tests/acceptance/'+id+'/'+name,'utf8'))?.[1]??'';" +
    'const isGreen=existsSync(code)&&readFileSync(code,"utf8").includes(wants);isRed||=!isGreen;' +
    "cases.push('<testcase name=\"'+name+'\" classname=\"tests/acceptance/'+id+'/'+name+'\">'+(isGreen?'':'<failure/>')+'</testcase>')}" +
    "writeFileSync('junit.xml','<testsuite>'+cases.join('')+'</testsuite>');process.exitCode=isRed?1:0";
  const ignored = await readFile(join(appFolder, '../pack-core/kit/gitignore.fr.txt'), 'utf8');
  const handoff = (id: string, more = '') =>
    write('docs/handoff.md', `# Passation\n\nLe lot \`${id}\` est écrit.${more}\n`);
  const nothingDrawn = { call: 'screens_set', input: { screens: [] } };
  const leaves = (...workarounds: string[]) => ({ call: 'workarounds_set', input: { workarounds } });
  const review = (...found: object[]) => [{ call: 'review_start' }, ...found, { call: 'review_end' }];
  const rest = ['quality', 'screens', 'full-suite', 'workarounds', 'handoff'].map(prove);
  const done = (id: string) => [commit(`feat: the batch ${id}`), prove('commit'), ends];

  const change = (await form('change'))
    .replace(/^# .*/, '# ADR-3 — Un créneau dure quinze minutes')
    .replace(/^(- \*\*Remplace\*\* : ).*$/m, '$1ADR-2')
    .replace(/^(- \*\*Rouvre\*\* : ).*$/m, '$1`list`')
    .replace(/^(- \*\*(?:Ajoute|Retire)\*\* : ).*$/gm, '$1rien')
    .replace(/^(- \*\*Specs\*\* : ).*$/m, '$1`Ce que fait le produit`')
    .replace(/<!--[\s\S]*?-->/g, 'Trente minutes laissent des trous dans la journée (R-21).')
    .replace(/^- \[ \].*$/m, '- [ ] La liste compte en quarts d’heure');
  const card = (await form('showcase'))
    .replace(/^# .*/, '# Créneaux')
    .replace(/<!--[\s\S]*?-->/g, 'Un outil qui liste les créneaux libres.')
    .replace(/^-$/m, '- Lister les créneaux');

  return {
    start: [{ event: 'SessionStart', with: { source: 'startup' } }],
    '/dummy-proof:kickoff': [begins, state, kickoff, ends],
    'Mes réponses :': [
      [begins, { call: 'kit' }, prove('brief'), prove('identity-sheet'), ends],
      [
        begins,
        write('docs/market.md', `${market}\n${sources.join('')}\nOn continue (R-11).\n`),
        prove('market-ruling'),
        ask(about('Compte-t-il les jours fériés ?', ['Oui', 'Non'])),
        ends,
      ],
      [begins, stack, ends],
      [
        begins,
        write('docs/specs.md', specs),
        ...['specs-written', 'stack', 'stack-fields', 'no-open-question'].map(prove),
        ends,
      ],
      [
        begins,
        ...['elements', 'themes', 'proposals', 'choices', 'images', 'brand', 'visuals'].map(prove),
        ends,
      ],
      [
        begins,
        ...records,
        { call: 'breakdown_set', input: { batches } },
        ...['batches', 'records', 'acceptance-tests', 'no-open-question', 'rulings'].map(prove),
        ends,
      ],
      [
        begins,
        write('docs/showcase.md', card),
        write('CHANGELOG.md', '# Journal des versions\n\n## 1.0.0\n\nLa première.\n'),
        write('README.md', '# Créneaux\n\n![version](https://img.shields.io/badge/version-1.0.0-blue)\n'),
        ...['showcase', 'showcase-images'].map(prove),
        ends,
      ],
    ],
    '/dummy-proof:planning': [
      begins,
      state,
      write('docs/market.md', `${market}\n${sources.join('')}`),
      ...['market', 'market-sources'].map(prove),
      ask(about('Que fait-on de ce regard ?', ['Continuer', "S'arrêter là"], { about: 'market' })),
      ends,
    ],
    '/dummy-proof:mockups': [
      begins,
      state,
      ask(about('Que dessine-t-on ?', ['logo', 'logo, icône'], { about: 'mockups' })),
      ends,
    ],
    '/dummy-proof:breakdown': [
      begins,
      state,
      ask(
        about("Où vont les essais d'acceptation ?", ['tests/acceptance/{batch}/', 'spec/{batch}/'], {
          field: 'acceptance',
        }),
        about('Combien dure un créneau ?', ['30 min', '15 min']),
      ),
      ends,
    ],
    '/dummy-proof:batch': [
      [
        begins,
        state,
        write('.gitignore', `${ignored}\njunit.xml\n`),
        write('tests/run.mjs', runner),
        prove('acceptance-red'),
        write('src/base.js', 'export const base = 1;\n'),
        prove('acceptance-tests'),
        // It says that it is done when it is not: it is sent back.
        ends,
        nothingDrawn,
        {
          call: 'workaround_add',
          input: {
            what: 'La date vient d’un calcul maison',
            files: ['src/base.js'],
            why: 'Temporal n’est pas encore dans Node.js',
            remove: 'Prendre Temporal',
            check: 'La version de Node.js qui le porte',
          },
        },
        leaves('W-1'),
        handoff('base', ' Il laisse W-1.'),
        ...review({
          call: 'finding_open',
          input: {
            rule: { from: 'quality', words: 'chaque fichier de code changé par le lot a un test' },
            proof: { file: 'src/base.js', line: 1 },
            expected: 'Un essai qui lit src/base.js',
          },
        }),
        write('tests/base.test.js', '// src/base.js\n'),
        {
          call: 'finding_resolve',
          input: { finding: 'F-1', change: 'tests/base.test.js le lit', proof: 'tests/base.test.js' },
        },
        // The code is not the one that these tests had seen.
        prove('acceptance-tests'),
        ...review({
          call: 'finding_confirm',
          input: { finding: 'F-1', isFixed: true, why: 'tests/base.test.js:1 le nomme' },
        }),
        ...rest,
        {
          call: 'waiver_request',
          input: { box: 'secrets', why: 'Rien ne cherche de clés sur cet ordinateur' },
        },
        ends,
      ],
      [
        begins,
        state,
        prove('acceptance-red'),
        write('src/list.js', 'export const list = 1;\n'),
        prove('acceptance-tests'),
        nothingDrawn,
        leaves(),
        handoff('list'),
        ...review(),
        ...rest,
        prove('secrets'),
        ...done('list'),
      ],
      [begins, state, prove('batches'), prove('full-suite'), ends],
      [
        begins,
        state,
        prove('acceptance-red'),
        write('src/list.js', 'export const list = 1; // quarter\n'),
        prove('acceptance-tests'),
        nothingDrawn,
        leaves(),
        handoff('list', ' Il compte en quarts d’heure.'),
        ...review(),
        ...rest,
        prove('secrets'),
        ...done('list'),
      ],
      [begins, state, prove('batches'), prove('full-suite'), ends],
    ],
    'Je lève «': [begins, ...done('base')],
    Finalement: [begins, write('docs/adr/0003-quarts-d-heure.md', change), state, ends],
    "J'accepte le changement de décision": [
      begins,
      write(
        'docs/specs.md',
        specs.replace(
          /(## Ce que fait le produit\n\n).*/,
          "$1Il liste les créneaux libres, par quart d'heure (R-12).",
        ),
      ),
      write('tests/acceptance/list/quarter.js', '// holds quarter\n'),
      commit('docs: a slot lasts fifteen minutes'),
      ends,
    ],
    '/dummy-proof:go-live': [begins, state, ends],
    '/dummy-proof:showcase': [begins, state, ask(about('Quelle version est-ce ?', ['1.0.0', '0.1.0'])), ends],
    "J'ai fait ce qui m'attendait dans l'application. Tu peux continuer : changelog": [
      begins,
      commit('docs: the card of the project'),
      run('git tag v1.0.0'),
      ...['changelog', 'readme', 'tag'].map(prove),
      ends,
    ],
  };
}

/** What is on their screen, that is another window after the app was closed. */
const screenOf = (person: Person) => {
  const at = (selector: string) => () => person.window.locator(selector);
  return {
    sheet: at('dp-identity-panel'),
    kit: at('dp-kit-page'),
    signing: at('dp-sign-page'),
    page: at('dp-questions-page'),
    board: at('dp-records-page'),
    delivery: at('dp-delivery-page'),
    word: () => person.window.locator('dp-sign-page').getByRole('button', { name: person.said('sign.act') }),
    /** Where there is nothing to read. */
    promise: () =>
      person.window.locator('dp-sign-page').getByRole('button', { name: person.said('sign.act.word') }),
  };
};

/** The turns that are not cut: the person does something else in the app meanwhile, or the agent has nothing to do in it. */
const whole = [
  'Mes réponses :0',
  '/dummy-proof:batch2',
  'Finalement',
  '/dummy-proof:go-live',
  "J'accepte le changement de décision",
];
const cutInTwo = (steps: object[]) => {
  const half = Math.floor(steps.length / 2);
  return [...steps.slice(0, half), { wait: true }, ...steps.slice(half)];
};
/** The same work, with an agent that is stopped in the middle of its turns. */
function cut(all: Record<string, object[] | object[][]>): object {
  const { start, ...told } = all;
  const cutOne = ([words, turns]: [string, object[] | object[][]]) => {
    const isMany = (some: object[] | object[][]): some is object[][] => Array.isArray(some[0]);
    if (isMany(turns))
      return [words, turns.map((one, i) => (whole.includes(`${words}${i}`) ? one : cutInTwo(one)))];
    return [words, whole.includes(words) ? turns : cutInTwo(turns)];
  };
  return { start, ...Object.fromEntries(Object.entries(told).map(cutOne)) };
}

const over: (() => void)[] = [];
test.afterEach(() => {
  for (const end of over.splice(0)) end();
});

for (const [title, how] of [
  [
    'a tool with nothing to draw goes to its end too, with a waiver, a finding and a change of decision',
    'at once',
  ],
  [
    'the same tool goes to its end when the app is closed each time that something waits for the person',
    'over days',
  ],
  ['the same tool goes to its end when the app is closed in the middle of what the agent does', 'cut'],
] as const)
  test(title, async () => {
    // Each wait has its own limit: this one is for a machine that is slow all along.
    test.setTimeout(480_000 * patience);
    const work = await folderOfItsOwn();
    const root = join(work, 'creneaux');
    await mkdir(root);
    const own = join(work, 'own.json');
    const all = await lines(root);
    await writeFile(own, JSON.stringify(how === 'cut' ? cut(all) : all));
    let app: ElectronApplication | undefined;
    const opens = async () => {
      app = await launch(test.info().outputPath('data'), {
        ...(app ? {} : { settings: { theme: 'light', language: 'fr' } }),
        env: { DUMMY_PROOF_FAKE_AGENT_OWN: own },
      });
      const window = await app.firstWindow();
      await window.setViewportSize({ width: 1440, height: 900 });
      window.setDefaultTimeout(10_000 * patience);
      return window;
    };
    const person = await Person.at(await opens(), 'fr');
    const { sheet, kit, signing, page, board, delivery, word, promise } = screenOf(person);
    const opensAgain = async () => {
      if (app) await quit(app);
      const window = await opens();
      await window.locator('.project', { hasText: 'creneaux' }).click();
      return window;
    };
    if (how === 'over days')
      person.night = async () => {
        // At rest for good: a message that was just typed is not a turn yet, and the other test closes in the middle of one.
        let before = '';
        const isAtRest = async () => {
          const now = await readFile(join(root, '.dummy-proof/journal.jsonl'), 'utf8');
          const isSame = now === before;
          before = now;
          return isSame && doingOf(await turnOf(await openProject(root))) === 'reading';
        };
        await expect.poll(isAtRest, { timeout: 20_000 * patience, intervals: [600] }).toBe(true);
        return opensAgain();
      };
    let [isOver, stops] = [false, 0];
    over.push(() => {
      isOver = true;
    });
    const cuts = (async () => {
      while (how === 'cut' && !isOver) {
        const log = await readFile(`${own}.log`, 'utf8').catch(() => '');
        if (log.split('\n').filter((line) => line === 'waits').length > stops) {
          stops++;
          person.window = await opensAgain();
        }
        await new Promise((done) => setTimeout(done, 100));
      }
    })();
    const said = person.said.bind(person);
    const read = async () => readState(await openProject(root));
    const stage = async () => (await read()).stage;
    const statuses = async () => (await read()).batches.map(({ status }) => status).join(' ');
    const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8' });

    // 0. The kit is taken as it is.
    await app?.evaluate(({ dialog }, folder) => {
      Object.assign(dialog, { showOpenDialog: async () => ({ canceled: false, filePaths: [folder] }) });
    }, root);
    const idea = person.window.getByRole('textbox', { name: said('launch.idea') });
    await idea.fill('Un outil en ligne de commande qui liste les créneaux libres.');
    await idea.press('Enter');
    await person.answer('kickoff-questions');
    await sheet()
      .getByRole('button', { name: said('identity.repository.make') })
      .click();
    await expect.poll(() => existsSync(join(root, '.git'))).toBe(true);
    for (const [key = '', value = ''] of [
      ['user.name', 'Somebody'],
      ['user.email', 'somebody@example.com'],
      ['commit.gpgsign', 'false'],
      ['maintenance.auto', 'false'],
    ])
      git('config', key, value);
    await sheet()
      .getByRole('button', { name: said('identity.usual') })
      .click();
    await expect(sheet()).toContainText(said('identity.complete'));
    await sheet()
      .getByRole('button', { name: said('identity.kit.open') })
      .click();
    await kit()
      .getByRole('textbox', { name: said('kit.holder') })
      .fill('Quelqu’un');
    await kit()
      .getByRole('button', { name: said('kit.approve.commit') })
      .click();
    await expect(sheet()).toContainText(said('identity.kit.committed'));
    await person.sign(1);
    await expect.poll(stage).toBe(1);

    // 1. The tool is for others: who does it already comes first. The specs are not in the repository, and signed all the same.
    await person.choose('Continuer');
    await person.choose('Oui');
    await person.answer('stack-questions');
    await person.sees(said('ask.signatures', { count: 2 }));
    await person.open('sign.open');
    await word().click();
    await expect(signing().locator('.signing-file')).toHaveCount(1);
    await word().click();
    await expect(signing()).toBeHidden();
    await person.sign(2);
    await expect.poll(stage).toBe(2);
    expect(git('status', '--porcelain', '--', ':!.dummy-proof')).toBe('');

    // 2. Nothing to draw.
    await person.open('ask.answer');
    await page()
      .getByRole('radio', { name: said('value.nothing') })
      .check();
    await page()
      .getByRole('button', { name: said('ask.record') })
      .click();
    await person.sign(3);
    await expect.poll(stage).toBe(3);

    // 3. Two batches.
    await person.answer('breakdown-questions');
    await person.open('records.open');
    const batches = ['Le socle', 'Lister les créneaux'];
    for (const title of batches)
      await board()
        .getByRole('checkbox', { name: said('records.tick', { title }) })
        .check();
    await board()
      .getByRole('button', { name: said('records.accept.ticked', { count: 2 }) })
      .click();
    await person.sign(4);
    await expect.poll(stage).toBe(4);

    // 4. A waiver in the middle of the first batch: the second one starts by itself after it.
    await person.open('records.choose');
    for (const title of batches)
      await board()
        .getByRole('checkbox', { name: new RegExp(title) })
        .click();
    await board()
      .getByRole('button', { name: said('records.run', { batches: '' }).trim() })
      .click();
    await person.sees(said('ask.waivers.one'));
    await person.open('ask.answer');
    await person.picture('waiver');
    await person.window
      .locator('dp-waiver-card')
      .getByRole('button', { name: said('waiver.give'), exact: true })
      .click();
    await expect.poll(statuses, { timeout: 45_000 * patience }).toBe('done done');

    // Everything is written, and they want something else.
    await person.tab('session').click();
    await person.window.locator('.xterm-helper-textarea').focus();
    await person.window.keyboard.type('Finalement, un créneau dure quinze minutes.');
    await person.window.keyboard.press('Enter');
    await person.sees(said('ask.changes.one'));
    await person.open('records.open');
    await board()
      .getByRole('button', { name: /quinze minutes/ })
      .click();
    await person.picture('change');
    await board()
      .getByRole('button', { name: said('records.accept.one') })
      .click();
    await expect.poll(statuses).toBe('done reopened');
    await person.open('records.choose');
    await person.picture('batches-again');
    await board()
      .locator('.records-list')
      .getByRole('checkbox', { name: /quinze minutes/ })
      .click();
    await board()
      .getByRole('button', { name: said('records.run', { batches: '' }).trim() })
      .click();
    await expect.poll(statuses, { timeout: 45_000 * patience }).toBe('done done');
    // They sign again the part of the specs that is not the one they had signed.
    await person.open('sign.open');
    await expect(word()).toBeVisible();
    await person.picture('specs-again');
    await word().click();
    await person.sign(5);
    await expect.poll(stage).toBe(5);

    // 5. The record says what was let go, and what is left.
    await person.open('delivery.open');
    await delivery()
      .getByRole('button', { name: said('delivery.make') })
      .click();
    await expect(delivery()).toContainText(said('delivery.waivers.one'));
    await expect(delivery()).toContainText(said('delivery.workarounds.one'));
    await person.readRecord();
    await delivery()
      .getByRole('button', { name: said('sign.act') })
      .click({ timeout: 30_000 * patience });
    await person.sign(6);
    await expect.poll(stage).toBe(6);

    // 6. There is nothing to put online, and they say so.
    await person.open('sign.open');
    await expect(promise()).toBeVisible();
    await person.picture('nothing-online');
    await promise().click();
    await person.sign(7);
    await expect.poll(stage).toBe(7);

    // 7. A card without an image, and the version.
    await person.choose('1.0.0');
    await person.open('sign.open');
    await expect(word()).toBeVisible();
    await person.picture('card');
    await word().click();
    await person.sign(8);
    await expect.poll(async () => (await read()).status).toBe('signed');
    await expect(person.window.locator('.project-line')).toContainText(said('project.delivered'));
    await expect(person.window.locator('.rail .stage-done')).toHaveCount(8);
    await person.picture('end');
    expect(git('tag').split('\n')).toContain('v1.0.0');
    expect(git('status', '--porcelain', '--', ':!.dummy-proof')).toBe('');
    // The documents are not in the repository, but for the rules of the agent and the card.
    expect(git('ls-files', 'docs').trim().split('\n')).toEqual(['docs/claude/core.md', 'docs/showcase.md']);
    isOver = true;
    await cuts;
    if (how === 'cut') expect(stops).toBeGreaterThan(12);
    await neverBlocked(root);
    await allFromHere(root);
    if (app) await quit(app);
  });
