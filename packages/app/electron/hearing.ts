/** What of Dummy-Proof has answered since the agent was started. */
interface Answered {
  hooks: boolean;
  server: boolean;
}

/** How often it is looked at, and how long nothing is heard before it is said that the hooks do not run. */
export const hearing = { every: 5_000, afterServer: 10_000, atAll: 60_000 };

/**
 * Listens for the hooks of an agent that says nothing to the app when they do not run: it would work without anything that
 * holds it. One that is slow to start is waited for: the time counts from the answer of the server of the state, that it
 * starts before it works.
 */
export class Hearing {
  private readonly timers = new Map<string, NodeJS.Timeout>();
  private readonly answered: (path: string) => Promise<Answered>;
  private readonly unheard: (path: string) => void;

  constructor(answered: (path: string) => Promise<Answered>, unheard: (path: string) => void) {
    this.answered = answered;
    this.unheard = unheard;
  }

  /** The agent of a project was given something to do: its hooks have to be heard from now on. */
  listen(path: string): void {
    this.forget(path);
    const since = performance.now();
    let from: number | undefined;
    const look = async () => {
      const { hooks, server } = await this.answered(path);
      // Another agent may have started meanwhile, or the person given it something else to do.
      if (this.timers.get(path) !== timer) return;
      const now = performance.now();
      if (server) from ??= now;
      const isLate = now - (from ?? now) >= hearing.afterServer || now - since >= hearing.atAll;
      if (!hooks && !isLate) return;
      this.forget(path);
      if (!hooks) this.unheard(path);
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
