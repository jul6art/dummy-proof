import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { openProject, readState } from '@dummy-proof/engine';
import { expect, type Page, test } from '@playwright/test';
import { launch, photograph, quit } from './app.ts';
import { patience } from './patience.ts';
import { begins, ends, folderOfItsOwn, neverBlocked, prove, state } from './whole.ts';

// A project whose code is there already, and that the person wants to work in at once: one page to sign, then what should
// change, one sentence after the other.

const soon = { timeout: 45_000 * patience };

/** A test is green once the page has the words that it asks for. Slow enough for the person to see that it runs. */
const runner = `import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
const at = 'tests/acceptance/';
const names = existsSync(at) ? readdirSync(at, { recursive: true }).filter((one) => one.endsWith('.js')) : [];
const page = readFileSync('src/page.html', 'utf8');
const cases = names.map((name) => {
  const isGreen = page.includes(readFileSync(at + name, 'utf8').trim());
  const where = at + name.replaceAll('\\\\', '/');
  return '<testcase name="opens" classname="' + where + '">' + (isGreen ? '' : '<failure/>') + '</testcase>';
});
writeFileSync('report.xml', '<testsuite>' + cases.join('') + '</testsuite>');
process.exitCode = cases.some((one) => one.includes('failure')) ? 1 : 0;
await new Promise((done) => setTimeout(done, 1000));
`;

for (const [theme, language] of [
  ['dark', 'en'],
  ['light', 'fr'],
] as const) {
  const said = (english: string, french: string) => (language === 'fr' ? french : english);

  /** What the agent does of each thing that it is told. */
  const lines = (root: string, id: string): Record<string, object[]> => {
    const write = (path: string, content: string) => ({
      use: 'Write',
      input: { file_path: join(root, path), content },
    });
    const small = {
      name: 'button',
      title: said('The button says “Book”', 'Le bouton dit « Réserver »'),
      changes: said('The button of the page says what it does.', 'Le bouton de la page dit ce qu’il fait.'),
      stays: said('The rest of the page.', 'Le reste de la page.'),
      tests: [said('Somebody opens the page, and reads “Book”', 'On ouvre la page, et on lit « Réserver »')],
      screens: false,
    };
    const other = {
      ...small,
      name: 'colour',
      title: said('The button is green', 'Le bouton est vert'),
      changes: said('The button is easier to see.', 'Le bouton se voit mieux.'),
      tests: [
        said('Somebody opens the page, and sees a green button', 'On ouvre la page, le bouton est vert'),
      ],
    };
    const proposes = (one: object) => [begins, { call: 'small_batch', input: one }, ends];
    return {
      start: [{ event: 'SessionStart', with: { source: 'startup' } }],
      [said('I want this changed: The button', 'Je veux que ceci change : Le bouton')]: proposes(small),
      [said('I want this changed: Green', 'Je veux que ceci change : Vert')]: proposes(other),
      [said('I accept the small batch', "J'accepte le petit lot")]: [
        begins,
        state,
        write(`tests/acceptance/${id}/says.js`, 'Book it'),
        prove('acceptance-red'),
        write('src/page.html', '<button>Book it</button>\n'),
        ...['acceptance-tests', 'full-suite', 'secrets'].map(prove),
        { use: 'Bash', input: { command: `git add -A && git commit -qm "fix: ${id}"` } },
        prove('commit'),
        ends,
      ],
      // Otherwise first, and then not at all.
      [said('I do not want the small batch', 'Je ne veux pas du petit lot')]: [
        proposes({ ...other, title: said('The button is blue', 'Le bouton est bleu') }),
        [begins, ends],
      ],
    };
  };

  test(`a project that has code is worked in at once, one change after the other: ${theme}`, async () => {
    test.setTimeout(180_000 * patience);
    const work = await folderOfItsOwn();
    const [root, own] = [join(work, 'Corner shop'), join(work, 'own.json')];
    const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8' });
    const put = async (path: string, text: string) => {
      await mkdir(dirname(join(root, path)), { recursive: true });
      await writeFile(join(root, path), text);
    };
    await put(
      'README.md',
      said(
        '# Corner shop\n\nThe shop at the corner, where the people of the street book what they want for the evening.\n',
        '# Corner shop\n\nLa boutique du coin, où les gens de la rue réservent ce qu’ils veulent pour le soir.\n',
      ),
    );
    await put('CLAUDE.md', 'Be kind to the people of the shop.\n');
    await put('.gitignore', 'report.xml\n');
    await put('src/page.html', '<button>Send</button>\n');
    await put('run-tests.mjs', runner);
    git('init', '-q', '-b', 'main');
    for (const [name = '', value = ''] of [
      ['user.name', 'Somebody'],
      ['user.email', 'somebody@example.com'],
      ['commit.gpgsign', 'false'],
      ['maintenance.auto', 'false'],
      ['core.autocrlf', 'false'],
    ])
      git('config', name, value);
    git('add', '-A');
    git('commit', '-qm', 'Sell');
    const id = `${new Date().toISOString().slice(0, 10)}-button`;
    await writeFile(own, JSON.stringify(lines(root, id)));

    const app = await launch(test.info().outputPath('data'), {
      settings: { theme, language },
      env: { DUMMY_PROOF_FAKE_AGENT_OWN: own },
    });
    const window: Page = await app.firstWindow();
    await window.setViewportSize({ width: 1440, height: 900 });
    window.setDefaultTimeout(10_000 * patience);
    await app.evaluate(({ dialog }, picked) => {
      Object.assign(dialog, { showOpenDialog: async () => ({ canceled: false, filePaths: [picked] }) });
    }, root);
    const now = async () => readState(await openProject(root));

    // What they typed first is what they want changed.
    const idea = window.getByRole('textbox', { name: said('Your idea', 'Votre idée') });
    await idea.fill(said('The button says nothing', 'Le bouton ne dit rien'));
    await idea.press('Enter');
    const there = window.getByRole('button', {
      name: said('Work in it now', 'Travailler dedans tout de suite'),
    });
    await expect(there).toBeFocused();
    await photograph(window, `there-${theme}.png`);
    await window.keyboard.press('Enter');

    // One page: what was read, what would run, and nothing written before their signature.
    const entry = window.locator('dp-entry-page');
    await expect(entry).toContainText(said('2 files of code · 1 commit', '2 fichiers de code · 1 commit'));
    await expect(entry).toContainText('CLAUDE.md');
    await entry
      .getByRole('button', { name: said('Say how they run', 'Dire comment ils se lancent') })
      .click();
    await entry.locator('.identity-form input').first().fill(`"${process.execPath}" run-tests.mjs`);
    await entry.locator('.identity-form input').nth(1).fill('report.xml');
    await photograph(window, `entry-${theme}.png`);
    await entry.getByRole('button', { name: said('Save', 'Enregistrer'), exact: true }).click();
    await expect(entry).toContainText('run-tests.mjs');
    await photograph(window, `entry-read-${theme}.png`);
    expect(existsSync(join(root, '.dummy-proof'))).toBe(false);
    await entry.getByRole('button', { name: said('Sign and enter', 'Signer et entrer') }).press('Enter');

    // The agent has heard it, and proposes one page.
    const banner = window.locator('dp-waiting-banner');
    const open = banner.getByRole('button', { name: said('Read and start', 'Lire et démarrer') });
    await expect(open).toBeVisible(soon);
    expect(await now()).toMatchObject({ stage: 4, batches: [] });
    // Nothing of the first four stages is said to be done.
    await expect(window.locator('.stage-as-is')).toHaveCount(4);
    await photograph(window, `proposed-${theme}.png`);
    await open.press('Enter');
    const page = window.locator('dp-small-page');
    await expect(page).toContainText(said('The rest of the page.', 'Le reste de la page.'));
    await photograph(window, `small-${theme}.png`);
    await page.getByRole('button', { name: said('Accept and start', 'Accepter et démarrer') }).press('Enter');

    // It is made, and the app closes it: they are told so where they look, and have nothing to do.
    const closing = window.getByText(said('closes by itself', 'se clôt tout seul')).first();
    await expect(closing).toBeVisible(soon);
    await photograph(window, `closing-${theme}.png`);
    await expect.poll(async () => (await now()).batches, soon).toEqual([{ id, status: 'done' }]);
    await expect(closing).toBeHidden(soon);
    expect(git('log', '--format=%s').trim().split('\n')).toEqual([`fix: ${id}`, 'Sell']);

    // The next one is one sentence away. They want it otherwise, then not at all.
    const want = window.getByRole('textbox', { name: said('What should change?', 'Que faut-il changer ?') });
    await expect(want).toBeVisible(soon);
    await expect(window.locator('.project-line')).toContainText(said('Nothing at work', 'Rien en cours'));
    await want.fill(said('Green would be better', 'Vert serait mieux'));
    await photograph(window, `want-${theme}.png`);
    await want.press('Enter');
    await open.click(soon);
    await expect(page).toContainText(said('The button is green', 'Le bouton est vert'));
    await page
      .getByRole('button', { name: said('Correct it in a sentence', "Corriger d'une phrase") })
      .click();
    await page.getByRole('textbox').fill(said('Blue', 'Bleu'));
    await photograph(window, `correct-${theme}.png`);
    await page.getByRole('button', { name: said('Send it to the agent', "Envoyer à l'agent") }).click();
    await open.click(soon);
    await expect(page).toContainText(said('The button is blue', 'Le bouton est bleu'));
    await page.getByRole('button', { name: said('Leave it', 'Laisser'), exact: true }).click();
    await expect(page).toBeHidden();
    await expect(want).toBeVisible(soon);
    expect((await now()).batches).toHaveLength(1);

    // What was done is a list with its proofs, and the way to the delivery is there.
    await window.getByRole('tab', { name: said('Stages', 'Étapes') }).click();
    const stages = window.locator('dp-stages-panel');
    await expect(stages).toContainText(said('Nothing is at work.', "Rien n'est en cours."));
    await expect(stages.locator('.small-list')).toContainText(
      said('The button says “Book”', 'Le bouton dit « Réserver »'),
    );
    await photograph(window, `stages-${theme}.png`);
    // The agent has heard that they want none of it: nothing is run as long as it speaks.
    const isAtRest = async () => {
      const all = (await readFile(join(root, '.dummy-proof/journal.jsonl'), 'utf8')).trim().split('\n');
      const left = all.flatMap((one, i) => (/"told","answers":\["leave /.test(one) ? [i] : []));
      return left.length === 2 && all.slice(left[1]).some((one) => one.includes('"session/Stop"'));
    };
    await expect.poll(isAtRest, soon).toBe(true);
    // Nobody leads this stage: the app runs what it asks for, and they sign what they see of it.
    await stages
      .getByRole('button', { name: said('Prepare the delivery', 'Préparer la livraison') })
      .press('Enter');
    const deliver = stages.getByRole('button', {
      name: said('Sign and deliver the project', 'Signer et livrer le projet'),
    });
    await expect(deliver).toBeEnabled(soon);
    await photograph(window, `deliver-${theme}.png`);
    await deliver.click();
    await expect.poll(async () => (await now()).stage, soon).toBe(5);
    await photograph(window, `delivery-${theme}.png`);
    // Nothing of theirs has moved, but what the change is about.
    expect(git('diff', '--name-only', 'HEAD~1', '--', 'README.md', 'CLAUDE.md', 'run-tests.mjs')).toBe('');
    expect(await readFile(join(root, 'CLAUDE.md'), 'utf8')).toBe('Be kind to the people of the shop.\n');
    await neverBlocked(root);
    await quit(app);
  });
}
