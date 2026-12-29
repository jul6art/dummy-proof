import { Injectable } from '@angular/core';
import type { Run } from '../text/colors';

/** Past it, a text is read without colors. */
const longest = 512 * 1024;
/** The first one has all the languages to load. Past it, the text stays as it is. */
const patience = 5_000;

type Lines = Run[][] | undefined;

/** The colors of a code, found beside the interface. One that takes too long is left there, and the text has none. */
@Injectable({ providedIn: 'root' })
export class Colors {
  private worker: Worker | undefined;
  private last = 0;
  private readonly asked = new Map<number, (lines: Lines) => void>();

  of(text: string, language: string | undefined): Promise<Lines> {
    if (!language || text.length > longest || typeof Worker === 'undefined')
      return Promise.resolve(undefined);
    this.worker ??= this.start();
    const id = ++this.last;
    this.worker.postMessage({ id, text, language });
    return new Promise((done) => {
      const clock = setTimeout(() => this.leave(), patience);
      this.asked.set(id, (lines) => {
        clearTimeout(clock);
        this.asked.delete(id);
        done(lines);
      });
    });
  }

  private start(): Worker {
    const worker = new Worker(new URL('../text/colors.worker', import.meta.url), { type: 'module' });
    worker.addEventListener('message', ({ data }: MessageEvent<{ id: number; lines: Lines }>) =>
      this.asked.get(data.id)?.(data.lines),
    );
    worker.addEventListener('error', () => this.leave());
    return worker;
  }

  /** Who waits for it reads the text without colors, and the next one has another. */
  private leave(): void {
    this.worker?.terminate();
    this.worker = undefined;
    for (const done of [...this.asked.values()]) done(undefined);
  }
}
