/** What of Dummy-Proof has answered since the agent was started. */
interface Answered {
  hooks: boolean;
  server: boolean;
}

/** How often it is looked at, and how long nothing is heard before it is said that the hooks do not run. */
export const hearing = { every: 5_000, afterServer: 10_000, atAll: 5 * 60_000 };

/**
 * Listens for the hooks of an agent that says nothing to the app when they do not run: it would work without anything that
 * holds it. One that is slow to start, or that asks something first, is waited for: the time counts from the answer of the
 * server of the state, that it starts before it works.
 */
export class Hearing {
  private readonly timers = new Map<string, NodeJS.Timeout>();
  private readonly answered: (path: string, since?: string) => Promise<Answered | undefined>;
  private readonly unheard: (path: string) => void;
  private readonly hasWorked: (path: string) => boolean | undefined;

  /**
   * `answered`: what is heard since the agent was started, or since a time. Nothing when it cannot be known. `hasWorked`:
   * whether it has worked since it was started, by its own words. Nothing when it does not say.
   */
  constructor(
    answered: (path: string, since?: string) => Promise<Answered | undefined>,
    unheard: (path: string) => void,
    hasWorked: (path: string) => boolean | undefined = () => undefined,
  ) {
    this.answered = answered;
    this.unheard = unheard;
    this.hasWorked = hasWorked;
  }

  /** The agent of a project may have something to do: its hooks have to be heard since it was started. */
  listen(path: string): void {
    if (!this.timers.has(path)) this.wait(path);
  }

  /** The app has just typed a message that it reads: they have to be heard of this one. */
  listenAfter(path: string): void {
    this.wait(path, new Date().toISOString());
  }

  private wait(path: string, message?: string): void {
    this.forget(path);
    const since = performance.now();
    let from: number | undefined;
    const look = async () => {
      const heard = await this.answered(path, message);
      // Another agent may have started meanwhile, or been told something else.
      if (!heard || this.timers.get(path) !== timer) return;
      const { hooks, server } = heard;
      const now = performance.now();
      if (server) from ??= now;
      const isLate = now - (from ?? now) >= hearing.afterServer || now - since >= hearing.atAll;
      if (!hooks && !isLate) return;
      this.forget(path);
      // Its hooks run with its first turn: before that, it is only silent. It is listened to again once it works.
      if (!hooks && this.hasWorked(path) !== false) this.unheard(path);
    };
    const timer = setInterval(() => void look().catch(console.error), hearing.every).unref();
    this.timers.set(path, timer);
  }

  /** Another agent starts there: what was waited for of the one before is not waited for any more. */
  forget(path: string): void {
    clearInterval(this.timers.get(path));
    this.timers.delete(path);
  }
}
