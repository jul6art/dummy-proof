import { Injectable, inject, signal } from '@angular/core';
import type { Outcome, PageTaken, Pin } from '../../electron/api';
import { BRIDGE } from './preferences';

/** What the person pinned, before it is in a report: their words can still be missing. */
export interface PinDraft extends Pin {
  id: number;
}

export interface Annotated {
  pages: readonly PageTaken[];
  pins: readonly PinDraft[];
  /** The page they look at. */
  shown: number;
  /** Whether they are on the pages they took, and not on the product. */
  isOpen: boolean;
}

const none: Annotated = { pages: [], pins: [], shown: 0, isOpen: false };
/** The app keeps no more of them. */
export const mostPages = 10;

/** The pages that the person took in each project to pin what is wrong, kept while they look elsewhere. */
@Injectable({ providedIn: 'root' })
export class Annotations {
  private readonly bridge = inject(BRIDGE);
  private readonly all = signal<Readonly<Record<string, Annotated>>>({});
  private last = 0;

  of(path: string): Annotated {
    return this.all()[path] ?? none;
  }

  change(path: string, some: Partial<Annotated>): void {
    this.all.update((all) => ({ ...all, [path]: { ...(all[path] ?? none), ...some } }));
  }

  /** Takes the page that is on screen. Says whether it could. */
  async take(path: string): Promise<boolean> {
    const pages = await this.bridge.takePage(path).catch((error: unknown) => {
      console.error(error);
      return undefined;
    });
    if (!pages) return false;
    this.change(path, { pages, shown: pages.length - 1, isOpen: true });
    return true;
  }

  add(path: string, where: Pick<Pin, 'picture' | 'device' | 'x' | 'y'>): number {
    const id = ++this.last;
    this.change(path, { pins: [...this.of(path).pins, { id, ...where, text: '' }] });
    return id;
  }

  write(path: string, id: number, some: Partial<Pick<Pin, 'x' | 'y' | 'text'>>): void {
    const pins = this.of(path).pins.map((one) => (one.id === id ? { ...one, ...some } : one));
    this.change(path, { pins });
  }

  remove(path: string, id: number): void {
    this.change(path, { pins: this.of(path).pins.filter((one) => one.id !== id) });
  }

  async drop(path: string): Promise<void> {
    this.change(path, none);
    await this.bridge.dropPages(path);
  }

  async send(path: string): Promise<Outcome> {
    const pins = this.of(path).pins.map(({ id: _, ...pin }) => pin);
    const outcome = await this.bridge.sendCorrections(path, pins);
    if (outcome === 'kept') this.change(path, none);
    return outcome;
  }
}
