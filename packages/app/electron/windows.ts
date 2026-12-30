import type { BrowserWindow } from 'electron';

/** The window of the app, and the ones of the projects that the person took out of it. */
export class Windows {
  readonly main: BrowserWindow;
  /** Opens a window on a project. */
  private readonly make: (path: string) => BrowserWindow;
  private readonly apart = new Map<string, BrowserWindow>();

  constructor(main: BrowserWindow, make: (path: string) => BrowserWindow) {
    this.main = main;
    this.make = make;
    // They have nobody left to end their agents, nor a way back.
    main.on('closed', () => {
      for (const window of this.apart.values()) if (!window.isDestroyed()) window.destroy();
    });
  }

  get all(): BrowserWindow[] {
    return [this.main, ...this.apart.values()].filter((window) => !window.isDestroyed());
  }

  isApart(path: string): boolean {
    return this.of(path) !== this.main;
  }

  /** The one where a project is. */
  of(path: string): BrowserWindow {
    const window = this.apart.get(path);
    return window && !window.isDestroyed() ? window : this.main;
  }

  /** Says something of a project where it is. What everybody has to know goes to each window. */
  tell(to: 'all' | { where: string }, channel: string, ...message: unknown[]): void {
    for (const window of to === 'all' ? this.all : [this.of(to.where)])
      if (!window.isDestroyed()) window.webContents.send(channel, ...message);
  }

  /** Gives a project a window of its own. `moved`: it changed windows, on its way out and on its way back. */
  detach(path: string, moved: () => void): void {
    if (this.isApart(path)) {
      this.show(path);
      return;
    }
    const window = this.make(path);
    this.apart.set(path, window);
    window.on('closed', () => {
      if (this.apart.get(path) === window) this.apart.delete(path);
      moved();
    });
    moved();
  }

  show(path: string): void {
    this.bring(this.of(path));
  }

  /** The project is off the list: the window that it had goes with it. */
  close(path: string): void {
    if (this.isApart(path)) this.of(path).destroy();
  }

  /** The app was started once more: the one that is open comes forward. */
  front(): void {
    this.bring(this.main);
  }

  private bring(window: BrowserWindow): void {
    if (window.isDestroyed()) return;
    if (window.isMinimized()) window.restore();
    window.show();
    window.focus();
  }
}
