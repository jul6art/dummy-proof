// How many things wait for the person, on the icon of the app: in the Dock of macOS, or in the task bar.
import type { Language } from './api.ts';

const texts: Record<Language, { one: string; many: (count: number) => string }> = {
  en: { one: '1 thing waits for you', many: (count) => `${count} things wait for you` },
  fr: { one: '1 chose vous attend', many: (count) => `${count} choses vous attendent` },
};

/** What a screen reader says of the number, where the system asks for words. */
export const badgeText = (language: Language, count: number): string =>
  count === 1 ? texts[language].one : texts[language].many(count);

/** Where its image is in the strip of the numbers: past nine, it is the last one. */
export const placeOf = (count: number): { x: number; y: number; width: number; height: number } => ({
  x: (Math.min(count, 10) - 1) * 32,
  y: 0,
  width: 32,
  height: 32,
});

/** Adds up what waits in each project, and shows it when it is another number. */
export class Badge {
  private readonly counts = new Map<string, number>();
  /** The projects that are being read, and whether they have changed since. */
  private readonly read = new Map<string, boolean>();
  private readonly count: (path: string) => Promise<number>;
  private readonly show: (count: number) => void;
  private shown = 0;

  constructor(count: (path: string) => Promise<number>, show: (count: number) => void) {
    this.count = count;
    this.show = show;
  }

  /** Something changed in a project. One reading at a time for each: what comes in between is read once, after it. */
  async look(path: string): Promise<void> {
    if (this.read.has(path)) {
      this.read.set(path, true);
      return;
    }
    do {
      this.read.set(path, false);
      // What cannot be read is said by the ones that show it: nothing is waited for there.
      const count = await this.count(path).catch(() => 0);
      if (count > 0) this.counts.set(path, count);
      else this.counts.delete(path);
      this.tell();
    } while (this.read.get(path));
    this.read.delete(path);
  }

  private tell(): void {
    const count = [...this.counts.values()].reduce((sum, one) => sum + one, 0);
    if (count === this.shown) return;
    this.shown = count;
    this.show(count);
  }
}
