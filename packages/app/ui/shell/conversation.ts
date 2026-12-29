import { signal } from '@angular/core';

/** The keys of an agent that keeps the conversation itself, and shows it on another page of its own. */
export interface ConversationKeys {
  /** Opens it, and closes it again. */
  open: string;
  /** Go from a message of the person to another one there. Anywhere else, they are characters like the others. */
  previous: string;
  next: string;
  /** Words that are on the screen when it is open. */
  shows: RegExp;
  /** As its documentation writes the first one. */
  names: string;
}

const between = 150;
/** Longer than an agent takes to draw it, on a computer that has a lot to do. */
const longest = 1_500;
const exits = ['\x1b', 'q', '\x03'];

const pause = (time: number) => new Promise((later) => setTimeout(later, time));

/**
 * Goes from a message of the person to another one, with the keys of the agent. Nothing of the conversation is kept, nor
 * read: only whether it is open. Its keys could be written in the message of the person otherwise, so nothing is pressed
 * until the screen has shown that it is.
 */
export class Conversation {
  /** Missing: this agent has none. */
  keys: ConversationKeys | undefined;
  readonly isOpen = signal(false);
  private readonly rows: () => string[];
  private readonly press: (key: string) => void;
  /** What the screen had before the key that opens it: words that were there already are the ones of a message. */
  private before: Set<string> | undefined;
  private isSearching = false;
  private last: Promise<unknown> = Promise.resolve();

  constructor(rows: () => string[], press: (key: string) => void) {
    this.rows = rows;
    this.press = press;
  }

  /** Every key goes by here, the ones of the person too: they open it and leave it as they want. */
  typed(key: string): void {
    if (!this.keys) return;
    if (key === this.keys.open) {
      this.forget();
      this.before = new Set(this.rows());
    } else if (this.isOpen() && this.isSearching) {
      if (key === '\r') this.isSearching = false;
      // It ends the search, or the conversation: what comes next finds out.
      else if (key === '\x1b' || key === '\x03') this.forget();
    } else if (exits.includes(key)) this.forget();
    else if (key === '/') this.isSearching = this.isOpen();
  }

  /** The agent has drawn something. */
  printed(): void {
    const { before, keys } = this;
    if (before && keys) this.isOpen.set(this.rows().some((row) => keys.shows.test(row) && !before.has(row)));
  }

  forget(): void {
    this.before = undefined;
    this.isSearching = false;
    this.isOpen.set(false);
  }

  /** Says whether it went there. It opens the conversation for the one before: nothing is after the last one. */
  go(step: 'previous' | 'next'): Promise<boolean> {
    const gone = this.last.then(() => this.goNow(step));
    // Two keys that reach it at once are one text for an agent, and none of them.
    this.last = gone.then(() => pause(between)).catch(() => {});
    return gone;
  }

  private async goNow(step: 'previous' | 'next'): Promise<boolean> {
    const { keys } = this;
    if (!keys || (step === 'next' && !this.isOpen())) return false;
    // It was open, and nobody here knew: the key has closed it.
    const wasThere = this.rows().some((row) => keys.shows.test(row));
    if (!(await this.open(keys)) && !(wasThere && (await this.open(keys)))) return false;
    if (this.isSearching) {
      this.press('\r');
      await pause(between);
    }
    // The person has left it in the meantime.
    if (!this.isOpen()) return false;
    this.press(keys[step]);
    return true;
  }

  private async open(keys: ConversationKeys): Promise<boolean> {
    if (this.isOpen()) return true;
    this.press(keys.open);
    for (let waited = 0; waited < longest && !this.isOpen(); waited += 50) await pause(50);
    if (this.isOpen()) await pause(between);
    return this.isOpen();
  }
}
