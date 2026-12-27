import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openProject, readState } from '@dummy-proof/engine';
import { type ElectronApplication, expect, type Page, test } from '@playwright/test';
import { appFolder, launch, quit } from './app.ts';

// One project, from an empty folder to the end, and nothing in between that somebody made for the test: the person has the
// screens of the app, the agent has its tools, and each stage starts because the one before was signed.

const left: string[] = [];
let site: Server | undefined;
test.afterEach(async () => {
  site?.close().closeAllConnections();
  for (const folder of left.splice(0)) await rm(folder, { recursive: true, force: true });
});

const begins = { event: 'UserPromptSubmit', with: { prompt: 'Go on' } };
const ends = { stop: true };
const state = { call: 'state' };
const prove = (box: string) => ({ call: 'prove', input: { box } });
const ask = (...questions: object[]) => ({ call: 'ask', input: { questions } });
const about = (text: string, options: string[], more: object = {}) => ({
  text,
  options,
  recommended: options[0],
  why: 'It is what the brief leads to',
  ...more,
});

/** The product, once it is built: a page that somebody can look at. */
async function product(): Promise<string> {
  const page =
    '<!doctype html><meta name="viewport" content="width=device-width"><title>Clinic</title>' +
    '<style>body{margin:0;font:20px sans-serif}main{padding:20px}</style><main><h1>Book a slot</h1></main>';
  const server = createServer((_, response) => {
    response.setHeader('content-type', 'text/html');
    response.end(page);
  });
  site = server;
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

/** All that the agent does by itself, by what it is told. */
async function lines(root: string, address: string, server: string): Promise<object> {
  const form = async (name: string) =>
    readFile(join(appFolder, `../pack-core/documents/${name}.en.md`), 'utf8');
  const write = (path: string, content: string) => ({
    use: 'Write',
    input: { file_path: join(root, path), content },
  });
  const run = (command: string) => ({ use: 'Bash', input: { command } });
  const commit = (message: string) => run(`git add -A && git commit -qm "${message}"`);

  const kickoff = ask(
    about('Who can use this work?', ['all-rights-reserved', 'MIT'], { field: 'license' }),
    about('Who sees the repository?', ['private', 'public'], { field: 'visibility' }),
    about('Where do the documents go?', ['repository', 'local'], { field: 'documents' }),
    about('Which language do we talk in?', ['en', 'fr'], { field: 'conversation' }),
    about('Which language are the documents in?', ['en', 'fr'], { field: 'documentsLanguage' }),
    about('Which language is the code in?', ['en', 'fr'], { field: 'codeLanguage' }),
    about('Which languages does the interface speak?', ['en', 'en, fr'], { field: 'interfaceLanguages' }),
    about('When is the work pushed?', ['on-request', 'never'], { field: 'push' }),
    about('Does it go online?', ['yes', 'no'], { field: 'goesOnline' }),
  );
  const functions = ask(about('Can a patient cancel by themselves?', ['Yes', 'No']));
  const stack = ask(
    about('Which database?', ['SQLite', 'PostgreSQL'], { about: 'stack' }),
    about('Where does the code go?', ['src, tests, .gitignore', 'app'], { field: 'code' }),
    about('Which files are tests?', ['tests', 'spec'], { field: 'testFiles' }),
    about('What runs the tests?', ['node tests/run.mjs', 'npm test'], { field: 'testCommand' }),
    about('Where is their report?', ['junit.xml', 'var/junit.xml'], { field: 'testReport' }),
    about('What starts it here?', ['node src/serve.mjs', 'npm start'], { field: 'localStack' }),
    about('Where does it answer?', [address, 'http://localhost:3000'], { field: 'localAddress' }),
  );
  const specs = (await form('specs'))
    .replace('{{name}}', 'Clinic bookings')
    .replace(/<!--[\s\S]*?-->/g, 'Patients book by themselves, and can cancel (R-10). SQLite (R-11).');

  const page = (color: string) =>
    `<!doctype html><style>body{margin:0;font:20px sans-serif}b{display:block;height:200px;background:${color}}</style><b></b><p>Book a slot</p>`;
  const logo = (color: string) =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="${color}"/></svg>`;
  const proposals = ['#0a7d5a', '#2255cc', '#aa5500'].flatMap((color, i) => [
    {
      call: 'mockup_propose',
      input: {
        element: 'home-page',
        title: ['A banner, then the list', 'The calendar first', 'One long page'][i],
        width: 720,
        height: 450,
        drawings: [{ theme: 'light', text: page(color) }],
      },
    },
    {
      call: 'mockup_propose',
      input: {
        element: 'logo',
        title: `Logo ${i + 1}`,
        width: 128,
        height: 128,
        drawings: [{ text: logo(color) }],
      },
    },
  ]);

  const batches = [
    { id: 'base', record: 'docs/adr/0001-base.md', needs: [], isFoundation: true },
    { id: 'booking', record: 'docs/adr/0002-booking.md', needs: ['base'], isFoundation: false },
  ];
  const titles: Record<string, string> = { base: 'The foundation', booking: 'Booking a slot' };
  const record = await form('record');
  const records = batches.flatMap(({ id, record: path }, i) => [
    write(
      path,
      record
        .replace(/^# .*/, `# ADR-000${i + 1} — ${titles[id]}`)
        .replace(/<!--[\s\S]*?-->/g, 'A slot is thirty minutes (R-21). The tests are in one place (R-20).')
        .replace(/^- \[ \].*$/m, `- [ ] ${titles[id]}`),
    ),
    write(`tests/acceptance/${id}/opens.js`, `// ${titles[id]}: src/${id}.js is there.\n`),
  ]);

  const runner =
    "import{existsSync,readdirSync,writeFileSync}from'node:fs';let isRed=false;" +
    "const cases=readdirSync('tests/acceptance').map((id)=>{const isThere=existsSync('src/'+id+'.js');isRed||=!isThere;" +
    "return '<testcase name=\"opens\" classname=\"tests/acceptance/'+id+'/opens.js\">'+(isThere?'':'<failure/>')+'</testcase>'});" +
    "writeFileSync('junit.xml','<testsuite>'+cases.join('')+'</testsuite>');process.exitCode=isRed?1:0";
  const ignored = await readFile(join(appFolder, '../pack-core/kit/gitignore.en.txt'), 'utf8');
  const written = (id: string, screens: object[]) => [
    write(`src/${id}.js`, `export const ${id} = 1;\n`),
    prove('acceptance-tests'),
    { call: 'screens_set', input: { screens } },
    { call: 'workarounds_set', input: { workarounds: [] } },
    write('docs/handoff.md', `# Handoff\n\nThe batch ${id} is written.\n`),
    { call: 'review_start' },
    { call: 'review_end' },
    ...['quality', 'screens', 'full-suite', 'workarounds', 'handoff', 'secrets'].map(prove),
  ];
  const done = (id: string) => [commit(`feat: the batch ${id}`), prove('commit'), ends];

  const deployment = ask(
    about('Which files is it deployed with?', ['deploy/', 'none'], { field: 'deploymentFiles' }),
    about('What counts the variables?', ['node deploy/variables.mjs', 'none'], { field: 'variablesCheck' }),
    about('What deploys it?', ['node deploy/deploy.mjs', 'none'], { field: 'deployCommand' }),
    about('What says that it answers?', ['none', 'node deploy/site.mjs'], { field: 'siteCheck' }),
  );
  const card = (await form('showcase'))
    .replace(/^# .*/, '# Clinic bookings')
    .replace(/<!--[\s\S]*?-->/g, 'Patients book a slot by themselves.')
    .replace(/^-$/m, '- Book a slot')
    .replace(
      '## What it looks like\n',
      '## What it looks like\n\n![The page](../.dummy-proof/batches/booking/captures/home-page-desktop-light.png)\n',
    );

  return {
    start: [{ event: 'SessionStart', with: { source: 'startup' } }, begins, state, kickoff, ends],
    'My answers:': [
      [
        begins,
        { call: 'kit' },
        {
          call: 'kit_propose',
          input: { files: [{ path: 'README.md', text: '# Clinic bookings\n\nIt is being planned.\n' }] },
        },
        prove('brief'),
        prove('identity-sheet'),
        ends,
      ],
      [begins, stack, ends],
      [
        begins,
        { call: 'template', input: { path: 'docs/specs.md' } },
        write('docs/specs.md', specs),
        ...['specs-written', 'stack', 'stack-fields', 'no-open-question'].map(prove),
        ends,
      ],
      [begins, ...proposals, ...['elements', 'themes', 'proposals'].map(prove), ends],
      [
        begins,
        ...records,
        { call: 'breakdown_set', input: { batches } },
        ...['batches', 'records', 'acceptance-tests', 'no-open-question', 'rulings'].map(prove),
        ends,
      ],
      [
        begins,
        write('deploy/server.conf', 'listen 443;\n'),
        write('deploy/variables.mjs', "console.log('12/12')\n"),
        write(
          'deploy/deploy.mjs',
          `import{appendFileSync}from'node:fs';appendFileSync(${JSON.stringify(server)},'deployed\\n')\n`,
        ),
        prove('variables'),
        ends,
      ],
      [
        begins,
        write('docs/showcase.md', card),
        write('CHANGELOG.md', '# Changelog\n\n## 1.0.0\n\nThe first one.\n'),
        write(
          'README.md',
          '# Clinic bookings\n\n![version](https://img.shields.io/badge/version-1.0.0-blue)\n',
        ),
        ...['showcase', 'showcase-images'].map(prove),
        ends,
      ],
    ],
    '/dummy-proof:planning': [begins, state, functions, ends],
    '/dummy-proof:mockups': [
      begins,
      state,
      ask(
        about('What do we draw?', ['logo, home page', 'home page'], { about: 'mockups' }),
        about('Which themes?', ['light', 'light, dark'], { field: 'themes' }),
      ),
      ends,
    ],
    'For "': [begins, state, ends],
    '/dummy-proof:breakdown': [
      begins,
      state,
      ask(
        about('Where do the acceptance tests go?', ['tests/acceptance/{batch}/', 'spec/{batch}/'], {
          field: 'acceptance',
        }),
        about('How long is a slot?', ['30 min', '15 min']),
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
        ...written('base', []),
        ...done('base'),
      ],
      [
        begins,
        state,
        prove('acceptance-red'),
        ...written('booking', [{ name: 'Home page', address: `${address}/`, steps: [] }]),
        ends,
      ],
      [begins, state, prove('batches'), prove('full-suite'), ends],
    ],
    'I looked at the screens': [begins, prove('screens'), prove('full-suite'), ...done('booking')],
    '/dummy-proof:go-live': [begins, state, deployment, ends],
    'I have done what waited for me': [
      [begins, prove('deployment'), ends],
      [begins, prove('deployment'), ends],
      [
        begins,
        commit('docs: the card of the project'),
        { use: 'Bash', input: { command: 'git tag v1.0.0' } },
        ...['changelog', 'readme', 'tag'].map(prove),
        ends,
      ],
    ],
    '/dummy-proof:showcase': [begins, state, ask(about('Which version is it?', ['1.0.0', '0.1.0'])), ends],
  };
}

/** What the person does, by what they see. */
class Person {
  readonly window: Page;
  readonly app: ElectronApplication;
  constructor(app: ElectronApplication, window: Page) {
    this.app = app;
    this.window = window;
  }
  get banner() {
    return this.window.locator('.banner');
  }
  press(name: string | RegExp, exact = false) {
    return this.window.getByRole('button', { name, exact }).first().click();
  }
  /** Goes to the session when something waits there: they may be on another tab, that says so. */
  async look(): Promise<void> {
    const session = this.window.getByRole('tab', { name: 'Session' });
    if ((await session.getAttribute('aria-selected')) === 'true') return;
    await expect(session).toContainText('waiting for you', { timeout: 15_000 });
    await session.click();
  }
  async picture(name: string): Promise<void> {
    await this.window.screenshot({ path: test.info().outputPath(`${name}.png`), scale: 'css' });
  }
  /** Reads all the questions, and takes what the agent recommends. */
  async answer(name: string): Promise<void> {
    await this.look();
    await expect(this.banner.getByRole('button', { name: 'Answer' })).toBeVisible({ timeout: 10_000 });
    await this.banner.getByRole('button', { name: 'Answer' }).click();
    const page = this.window.locator('dp-questions-page');
    await expect(page).toBeVisible();
    await this.picture(name);
    const usual = page.locator('.choice', { hasText: 'Recommended' }).getByRole('radio');
    await expect(usual.first()).toBeVisible();
    for (const one of await usual.all()) await one.check();
    await page.getByRole('button', { name: 'Record the rulings' }).click();
    await expect(page).toBeHidden();
  }
  async choose(option: string): Promise<void> {
    await this.look();
    await this.banner.getByRole('button', { name: new RegExp(`^${option}`) }).click();
  }
  async sign(stage: number): Promise<void> {
    await this.window.getByRole('tab', { name: 'Stages' }).click();
    const button = this.window.getByRole('button', { name: `Sign and move to stage ${stage}` });
    await expect(button).toBeEnabled({ timeout: 20_000 });
    await this.picture(`stage-${stage - 1}-signed`);
    await button.click();
  }
}

test('a project goes from an empty folder to its end, by the person and the agent alone', async () => {
  test.setTimeout(240_000);
  test.skip(process.platform === 'win32', 'The launcher of the plugin is a script of the other systems');
  // Out of this repository, which it would be a part of.
  const work = await realpath(await mkdtemp(join(tmpdir(), 'whole-')));
  left.push(work);
  const root = join(work, 'clinic-bookings');
  await mkdir(root);
  const server = join(work, 'server.log');
  const address = await product();
  const own = join(work, 'own.json');
  await writeFile(own, JSON.stringify(await lines(root, address, server)));
  const app = await launch(test.info().outputPath('data'), {
    settings: { theme: 'dark', language: 'en' },
    env: { DUMMY_PROOF_FAKE_AGENT_OWN: own },
    // The product is on this computer: it is the only thing that is reached.
    network: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
  });
  const window = await app.firstWindow();
  await window.setViewportSize({ width: 1440, height: 900 });
  // What does not come says so soon.
  window.setDefaultTimeout(10_000);
  const person = new Person(app, window);
  const stage = async () => (await readState(await openProject(root))).stage;
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8' });

  // 0. The idea, the answers, the kit and the first commit.
  await app.evaluate(({ dialog }, folder) => {
    Object.assign(dialog, { showOpenDialog: async () => ({ canceled: false, filePaths: [folder] }) });
  }, root);
  await window.getByRole('textbox', { name: 'Your idea' }).fill('Patients book a slot, without a phone.');
  await window.getByRole('textbox', { name: 'Your idea' }).press('Enter');
  await person.answer('kickoff-questions');
  const sheet = window.locator('dp-identity-panel');
  await sheet.getByRole('button', { name: 'Make it a repository' }).click();
  await expect.poll(() => existsSync(join(root, '.git'))).toBe(true);
  for (const [key = '', value = ''] of [
    ['user.name', 'Somebody'],
    ['user.email', 'somebody@example.com'],
    ['commit.gpgsign', 'false'],
    ['maintenance.auto', 'false'],
  ])
    git('config', key, value);
  await sheet.getByRole('button', { name: 'Take what is usual for the rest' }).click();
  await expect(sheet).toContainText('Every field is filled.');
  await sheet.getByRole('button', { name: 'Read the starter kit' }).click();
  const kit = window.locator('dp-kit-page');
  await kit.getByRole('textbox', { name: 'Who holds the rights' }).fill('The Clinic');
  await kit.getByRole('button', { name: 'Approve and commit' }).click();
  await expect(sheet).toContainText('The starter kit is in the repository.');
  await person.sign(1);
  await expect.poll(stage).toBe(1);

  // 1. What it does, what it is made with, and two signatures.
  // One question alone is answered where it is said.
  await person.choose('Yes');
  await person.answer('stack-questions');
  await person.look();
  await expect(person.banner).toContainText('2 signatures', { timeout: 20_000 });
  await person.banner.getByRole('button', { name: 'Read and sign' }).click();
  const signing = window.locator('dp-sign-page');
  const word = signing.getByRole('button', { name: 'I have read it, and I sign' });
  await person.picture('specs');
  await word.click();
  await expect(signing.locator('.signing-file')).toHaveCount(1);
  await word.click();
  await expect(signing).toBeHidden();
  await person.sign(2);
  await expect.poll(stage).toBe(2);

  // 2. What is drawn, one choice for each, and the images.
  await person.answer('mockups-questions');
  await person.look();
  await expect(person.banner).toContainText('2 choices of mockups', { timeout: 30_000 });
  await person.banner.getByRole('button', { name: 'See the proposals' }).click();
  const choosing = window.locator('dp-mockups-page');
  for (const title of ['Logo 2', 'The calendar first']) {
    await choosing.getByRole('checkbox', { name: new RegExp(title) }).check();
    await person.picture(`mockups-${title.slice(0, 4)}`);
    await choosing.getByRole('button', { name: 'Confirm the choice' }).click();
  }
  await expect(choosing).toBeHidden({ timeout: 20_000 });
  await signing.getByRole('button', { name: 'I have seen them, and I sign' }).click();
  await expect(signing).toBeHidden();
  await person.sign(3);
  await expect.poll(stage).toBe(3);

  // 3. The batches, their records, and nothing left to guess.
  await person.answer('breakdown-questions');
  await person.look();
  await expect(person.banner).toContainText('2 decision records to accept', { timeout: 30_000 });
  await person.banner.getByRole('button', { name: 'See the decision records' }).click();
  const board = window.locator('dp-records-page');
  for (const title of ['The foundation', 'Booking a slot'])
    await board.getByRole('checkbox', { name: `Tick ${title}` }).check();
  await person.picture('records');
  await board.getByRole('button', { name: 'Accept the 2 ticked' }).click();
  await person.sign(4);
  await expect.poll(stage).toBe(4);

  // 4. The two batches in one go: the person agrees to the command, and looks at the screens.
  await person.look();
  await person.banner.getByRole('button', { name: 'Choose the batches' }).click();
  for (const title of ['The foundation', 'Booking a slot'])
    await board.getByRole('checkbox', { name: new RegExp(title) }).click();
  await board.getByRole('button', { name: /^Run batches/ }).click();
  await expect(person.banner).toContainText('your eyes on', { timeout: 45_000 });
  await person.banner.getByRole('button', { name: 'See the screens' }).click();
  const looking = window.locator('dp-screens-page');
  await person.picture('screens');
  const right = looking.getByRole('button', { name: 'They are right' });
  while (!(await right.isVisible())) await looking.getByRole('button', { name: 'See the next one' }).click();
  await right.click();
  await person.sign(5);
  await expect.poll(stage).toBe(5);
  expect(git('log', '--format=%s').trim().split('\n').slice(0, 2)).toEqual([
    'feat: the batch booking',
    'feat: the batch base',
  ]);

  // 5. The delivery record, made by the app.
  await person.look();
  await person.banner.getByRole('button', { name: 'Open the delivery record' }).click();
  const delivery = window.locator('dp-delivery-page');
  await delivery.getByRole('button', { name: 'Make the record' }).click();
  await delivery.getByRole('button', { name: 'I have read it, and I sign' }).click({ timeout: 30_000 });
  await person.sign(6);
  await expect.poll(stage).toBe(6);

  // 6. Online, one step after the other.
  await person.answer('online-questions');
  await expect(person.banner).toContainText('2 signatures', { timeout: 20_000 });
  await person.banner.getByRole('button', { name: 'Read and sign' }).click();
  for (const text of ['workarounds', 'server']) {
    await expect(signing).toContainText(text);
    await person.picture(`signing-${text}`);
    await word.click();
  }
  // The agent is told, and asks before it starts.
  const launching = window.locator('dp-waiting-card');
  await launching.getByRole('button', { name: 'Put it online now' }).click();
  await expect.poll(() => readFile(server, 'utf8').catch(() => '')).toBe('deployed\n');
  await expect(person.banner).toContainText('2 signatures', { timeout: 20_000 });
  await person.picture('online');
  await person.banner.getByRole('button', { name: 'Read and sign' }).click();
  await expect(signing).toContainText('The domain answers');
  await word.click();
  await app.evaluate(
    ({ dialog }, image) => {
      Object.assign(dialog, { showOpenDialog: async () => ({ canceled: false, filePaths: [image] }) });
    },
    join(appFolder, '../../assets/brand/png/logo-1024.png'),
  );
  await signing.getByRole('button', { name: 'Join an image…' }).click();
  await signing.getByRole('button', { name: 'I have seen them, and I sign' }).click();
  await person.sign(7);
  await expect.poll(stage).toBe(7);

  // 7. The card, and the version.
  await person.choose('1.0.0');
  await expect(person.banner).toContainText('signature', { timeout: 20_000 });
  await person.banner.getByRole('button', { name: 'Read and sign' }).click();
  await expect(signing.locator('.signing-shown img')).toBeVisible();
  await person.picture('card');
  await word.click();
  await window.getByRole('tab', { name: 'Stages' }).click();
  await window.getByRole('button', { name: 'Sign and end the project' }).click({ timeout: 20_000 });
  await expect.poll(async () => (await readState(await openProject(root))).status).toBe('signed');
  await expect(window.locator('.project-line')).toContainText('Delivered');
  await person.picture('end');
  expect(git('tag').split('\n')).toContain('v1.0.0');
  expect(git('status', '--porcelain', '--', ':!.dummy-proof')).toBe('');
  await quit(app);
});
