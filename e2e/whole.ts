import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, type Page, test } from '@playwright/test';
import { appFolder } from './app.ts';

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

/** What the person does, by what they see. */
export class Person {
  readonly window: Page;
  private readonly texts: Record<string, string>;
  private constructor(window: Page, texts: Record<string, string>) {
    this.window = window;
    this.texts = texts;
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
  /** Opens what waits for them, from the banner. */
  async open(key: string): Promise<void> {
    await this.look();
    await this.banner.getByRole('button', { name: this.said(key) }).click({ timeout: 20_000 });
  }
  /** Goes to the session when something waits there: they may be on another tab, that says so. */
  async look(): Promise<void> {
    const session = this.tab('session');
    if ((await session.getAttribute('aria-selected')) === 'true') return;
    await expect(session).toContainText(this.said('mark.waits'), { timeout: 15_000 });
    await session.click();
  }
  async picture(name: string): Promise<void> {
    await this.window.screenshot({ path: test.info().outputPath(`${name}.png`), scale: 'css' });
  }
  /** Reads all the questions, and takes what the agent recommends. */
  async answer(name: string): Promise<void> {
    await this.open('ask.answer');
    const page = this.window.locator('dp-questions-page');
    await expect(page).toBeVisible();
    await this.picture(name);
    const usual = page.locator('.choice', { hasText: this.said('choices.recommended') }).getByRole('radio');
    await expect(usual.first()).toBeVisible();
    for (const one of await usual.all()) await one.check();
    await page.getByRole('button', { name: this.said('ask.record') }).click();
    await expect(page).toBeHidden();
  }
  async choose(option: string): Promise<void> {
    await this.look();
    await this.banner.getByRole('button', { name: new RegExp(`^${option}`) }).click();
  }
  async sign(stage: number): Promise<void> {
    await this.tab('stages').click();
    const button = this.window.getByRole('button', { name: this.said('stage.sign', { n: stage }) });
    await expect(button).toBeEnabled({ timeout: 20_000 });
    await this.picture(`stage-${stage - 1}-signed`);
    await button.click();
  }
}
