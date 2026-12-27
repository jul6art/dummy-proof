import { Injectable, inject, signal } from '@angular/core';
import type { PreviewSeen } from '../../electron/api';
import { BRIDGE } from './preferences';

const empty: PreviewSeen = {
  address: '',
  status: 'empty',
  sites: [],
  allowed: [],
  canGoBack: false,
  wanted: '',
};

/** The page that the person looks at in each project. The main process shows it, and says what becomes of it. */
@Injectable({ providedIn: 'root' })
export class Previews {
  private readonly bridge = inject(BRIDGE);
  private readonly all = signal<Readonly<Record<string, PreviewSeen>>>({});

  constructor() {
    this.bridge.onPreview((path, seen) => this.all.update((all) => ({ ...all, [path]: seen })));
  }

  of(path: string): PreviewSeen {
    return this.all()[path] ?? empty;
  }

  /** What was there before this page: afterwards, it is told of what changes. */
  async read(path: string): Promise<void> {
    try {
      const seen = await this.bridge.preview(path);
      this.all.update((all) => ({ [path]: seen, ...all }));
    } catch (error) {
      console.error(error);
    }
  }

  /** Whether it is the address of a page: it opens then. */
  open(path: string, address: string): Promise<boolean> {
    return this.bridge.openPreview(path, address).catch((error: unknown) => {
      console.error(error);
      return false;
    });
  }
}
