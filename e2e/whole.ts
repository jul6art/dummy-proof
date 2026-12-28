import { cp, mkdtemp, readFile, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isSigning, openProject, strangersOf } from '@dummy-proof/engine';
import { expect, type Locator, type Page, test } from '@playwright/test';
import { appFolder, photograph } from './app.ts';
import { patience } from './patience.ts';

// What the projects that go from an empty folder to their end have in common: the steps of the agent, and the person.

export const begins = { event: 'UserPromptSubmit', with: { prompt: 'Go on' } };
export const ends = { stop: true };
export const state = { call: 'state' };
export const prove = (box: string) => ({ call: 'prove', input: { box } });
export const ask = (...questions: object[]) => ({ call: 'ask', input: { questions } });
export const about = (text: string, options: string[], more: object = {}) => ({
  text,
  options,
  recommended: options[0],
  why: 'It is what the brief leads to',
  ...more,
});

const left: string[] = [];
test.afterEach(async () => {
  for (const folder of left.splice(0)) {
    // What is left of it says why.
    if (test.info().status !== 'passed')
      await cp(folder, test.info().outputPath('left'), { recursive: true, verbatimSymlinks: true });
    await rm(folder, { recursive: true, force: true, maxRetries: 10 });
  }
});

/** Out of this repository, which the project would be a part of. */
export async function folderOfItsOwn(): Promise<string> {
  const work = await realpath(await mkdtemp(join(tmpdir(), 'whole-')));
  left.push(work);
  return work;
}

/** The agent was sent back again and again, and the person was left with a gate that nothing opens. */
export async function neverBlocked(root: string): Promise<void> {
  const journal = await readFile(join(root, '.dummy-proof/journal.jsonl'), 'utf8');
  expect(journal.split('\n').filter((line) => line.includes('"event":"blocked"'))).toEqual([]);
}

/** Nothing was shown to the person as coming from elsewhere: all that opened a gate was signed by the app as it was done. */
export async function allFromHere(root: string): Promise<void> {
  expect(isSigning()).toBe(true);
  expect(await strangersOf(await openProject(root))).toBeUndefined();
  const said = await readFile(join(root, '.dummy-proof/person.jsonl'), 'utf8');
  expect(said.split('\n').filter((line) => /"act":"(own|leave)"/.test(line))).toEqual([]);
}

/** Looked at now, and again later. */
const soon = { timeout: 1_000 };

/** What the person does, by what they see. */
export class Person {
  window: Page;
  /** Closes the app and opens it again, when they work on the project over several days. */
  night: (() => Promise<Page>) | undefined;
  private readonly texts: Record<string, string>;
  private constructor(window: Page, texts: Record<string, string>) {
    this.window = window;
    this.texts = texts;
  }
  /** Opens the delivery record as their client will: they can sign it after that. */
  async readRecord(): Promise<void> {
    const button = this.window
      .locator('dp-delivery-page')
      .getByRole('button', { name: this.said('delivery.preview') });
    // Once it is made: the window that prints it is one too.
    await button.waitFor({ timeout: 30_000 * patience });
    const [record] = await Promise.all([this.window.context().waitForEvent('page'), button.click()]);
    await expect(record.locator('h1')).toBeVisible();
    await record.close();
  }
  static async at(window: Page, language: 'en' | 'fr'): Promise<Person> {
    const file = pathToFileURL(join(appFolder, `ui/text/${language}.ts`)).href;
    return new Person(window, (await import(file))[language]);
  }
  /** The words of the app, in the language of the person. */
  said(key: string, values: Record<string, string | number> = {}): string {
    const text = this.texts[key];
    if (text === undefined) throw new Error(`The app has no text "${key}"`);
    return text.replace(/\{(\w+)\}/g, (_, name: string) => String(values[name]));
  }
  get banner() {
    return this.window.locator('.banner');
  }
  tab(name: 'session' | 'stages') {
    return this.window.getByRole('tab', { name: this.said(`tabs.${name}`) });
  }
  /** Until it is so, on the window that is there then: the app may be closed and opened again meanwhile. */
  async until(isSo: () => Promise<boolean>): Promise<void> {
    await expect.poll(() => isSo().catch(() => false), { timeout: 45_000 * patience }).toBe(true);
  }
  async sees(text: string): Promise<void> {
    await this.until(async () => ((await this.banner.textContent(soon)) ?? '').includes(text));
  }
  /** What waits for them is there. They may come back to it another day. */
  private async wait(on: 'session' | 'stages', button: () => Locator): Promise<Locator> {
    const isThere = async () => (await this.isOn(on)) && button().isEnabled(soon);
    await this.until(isThere);
    if (!this.night) return button();
    this.window = await this.night();
    await this.until(isThere);
    return button();
  }
  /** Opens what waits for them, from the banner. */
  async open(key: string): Promise<void> {
    const name = this.said(key);
    const button = await this.wait('session', () => this.banner.getByRole('button', { name }));
    await button.click({ timeout: 20_000 * patience });
  }
  /** Goes to a tab. To the session when something waits there: they may be on another one, that says so. */
  private async isOn(name: 'session' | 'stages'): Promise<boolean> {
    const tab = this.tab(name);
    if ((await tab.getAttribute('aria-selected', soon)) === 'true') return true;
    if (name === 'session' && !(await tab.textContent(soon))?.includes(this.said('mark.waits'))) return false;
    await tab.click(soon);
    return true;
  }
  look(): Promise<void> {
    return this.until(() => this.isOn('session'));
  }
  async picture(name: string): Promise<void> {
    await photograph(this.window, `${name}.png`);
  }
  /** Reads all the questions, and always takes what the agent recommends: another answer is for the tests of the questions. */
  async answer(name: string): Promise<void> {
    await this.open('ask.answer');
    const page = this.window.locator('dp-questions-page');
    await expect(page).toBeVisible();
    await this.picture(name);
    const usual = page.locator('.choice', { hasText: this.said('choices.recommended') }).getByRole('radio');
    await this.until(async () => {
      const all = await usual.all();
      for (const one of all) await one.check(soon);
      const count = { given: all.length, count: all.length };
      return (await page.locator('.round-count').textContent(soon))?.trim() === this.said('ask.count', count);
    });
    await page.getByRole('button', { name: this.said('ask.record') }).click();
    // The app can be closed as soon as the agent works with them.
    await this.until(async () => !(await this.window.locator('dp-questions-page').isVisible()));
  }
  async choose(option: string): Promise<void> {
    const name = new RegExp(`^${option}`);
    await (await this.wait('session', () => this.banner.getByRole('button', { name }))).click({
      timeout: 20_000 * patience,
    });
  }
  async sign(stage: number): Promise<void> {
    const name = stage > 7 ? this.said('stage.sign.last') : this.said('stage.sign', { n: stage });
    const button = await this.wait('stages', () => this.window.getByRole('button', { name }));
    await this.picture(`stage-${stage - 1}-signed`);
    await button.click();
  }
}
