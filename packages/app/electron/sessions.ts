import { randomUUID } from 'node:crypto';
import { around, startOf } from '@dummy-proof/engine';
import { type IPty, spawn } from 'node-pty';
import { type Adapter, type Beginning, type Files, isConversation, type Lead } from './adapters.ts';
import type { Installed } from './agent.ts';
import type { NamedChoice, Printed, SessionEvent, Size, Start } from './api.ts';
import { isTypedIn, typedWith } from './typed.ts';

/** What a terminal sends for a paste: the lines of a text are one message, until Enter. */
export function asPaste(text: string): string {
  // Not the other control characters: one of them could end the paste, and press keys with the rest.
  const plain = text.replace(/\r\n?/g, '\n').replace(/[^\P{Cc}\n\t]/gu, '');
  return `\x1b[200~${plain.replaceAll('\n', '\r')}\x1b[201~`;
}

/** Longer than a pause in a text. A key that answered a question of the agent holds nothing after that. */
const pauseInText = 30_000;
/** What the terminal says by itself, and the keys that write nothing, without the control character that begins them. */
const notText = /^(?:\][^\p{Cc}]*(?:\p{Cc}\\?)?|\[[0-?]*[ -/]*[@-~]|O?.)/su;

/** Whether a text is left without its end, after these keys. */
function isLeftOpen(before: boolean, keys: string): boolean {
  const [typed = '', ...sequences] = keys.split('\x1b');
  let isOpen = before;
  let isPasted = false;
  for (const [i, part] of [typed, ...sequences].entries()) {
    if (part.startsWith('[200~')) isPasted = true;
    if (part.startsWith('[201~')) isPasted = false;
    // After a backslash, Enter is a new line.
    const text = (i === 0 ? part : part.replace(notText, '')).replaceAll('\\\r', '\n');
    // The ends of the lines of a paste do not send it.
    const end = isPasted ? -1 : Math.max(text.lastIndexOf('\r'), text.lastIndexOf('\x03'));
    if (end >= 0) isOpen = false;
    if (end < text.length - 1) isOpen = true;
  }
  return isOpen;
}

/** Far more than anybody types or pastes. */
const longest = 8 * 1024 * 1024;

export function checkKeys(message: unknown): string {
  if (typeof message !== 'string' || message.length > longest) throw new Error('Not keys');
  return message;
}

export function checkText(message: unknown): string {
  if (typeof message !== 'string' || !message.trim() || message.length > longest) {
    throw new Error('Not a text');
  }
  return message;
}

export function checkSize(message: unknown): Size {
  const { columns, rows } = Object(message) as Record<string, unknown>;
  const fits = (value: unknown): value is number =>
    Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 1_000;
  if (!fits(columns) || !fits(rows)) throw new Error('Not a size');
  return { columns, rows };
}

export function checkStart(message: unknown): Start {
  if (message !== 'open' && message !== 'resume' && message !== 'new') throw new Error('Not a start');
  return message;
}

/** What other terminals leave to the programs they run: the agent would use what only they can do. */
const ofOthers =
  /^(TMUX|STY$|ITERM_|TERM_SESSION_ID$|LC_TERMINAL|__CFBundleIdentifier$|TERMINAL_EMULATOR$|WT_|KITTY_|WEZTERM_|ALACRITTY_|KONSOLE_|VTE_VERSION$|VSCODE_)/;

function environmentOf(env: NodeJS.ProcessEnv, told: Record<string, string>): NodeJS.ProcessEnv {
  const own = Object.entries(env).filter(([name]) => !ofOthers.test(name));
  return {
    ...Object.fromEntries(own),
    ...around,
    COLORTERM: 'truecolor',
    ...told,
    TERM_PROGRAM: 'Dummy-Proof',
    TERM_PROGRAM_VERSION: '',
  };
}

// biome-ignore lint/suspicious/noControlCharactersInRegex: it is how a sequence begins
const modeSet = /\x1b\[\?([\d;]+)([hl])/g;

// biome-ignore lint/suspicious/noControlCharactersInRegex: it is how a terminal is given its title
const titleSet = /\x1b\]0;([^\x07\x1b]*)(?:\x07|\x1b\\)/g;

/** Whether the agent is asking for its pastes to be marked, after what it has just printed. */
function marksPastes(printed: string, before: boolean): boolean {
  return printed.split('\x1b[?').reduce((marked, sequence, i) => {
    const [, modes, set] = (i > 0 && sequence.match(/^([\d;]*)([hl])/)) || [];
    return modes?.split(';').includes('2004') ? set === 'h' : marked;
  }, before);
}

/** Longer than a shell takes to start an agent, on a computer that has a lot to do. */
const arrival = 5_000;
/** Between two terminals that are closed: longer than the system takes to end the first one. */
const apart = 50;

/** Interrupts a turn, and begins every sequence: the agent, or its terminal, reads it with what comes right after. */
const interrupt = '\x1b';
/** How long nothing follows it: nobody sees that, and a slow computer has read it. */
const alone = 100;

const pause = (time: number) => new Promise((later) => setTimeout(later, time));

interface Session {
  /** The conversation, which outlives the process. */
  id: string;
  adapter: Adapter;
  /** Gone once the agent has left. */
  terminal?: IPty;
  /** The agent asked for its pastes to be marked: it is reading a message. */
  marked: boolean;
  /** It has asked for that once: it has come to its terminal. */
  isThere?: true;
  /** When it was started. */
  since: number;
  /** Its terminal was closed, and the agent has not left yet. */
  isClosed?: true;
  /** The end of what it printed last, where a sequence can be cut in two. */
  end: string;
  /** Whether it works, and whether it has since it was started, by its own words. Missing as long as it has not said. */
  isAtWork?: boolean;
  hasWorked?: boolean;
  /** What the person typed since something was asked there. In memory, and nowhere else. */
  typed?: string;
  /** What it printed, for another window. In memory, and nowhere else. */
  printed: string;
  size: Size;
  /** When the person last wrote in it, as long as they did not send their text. */
  writing?: number;
  /** Their last key was a backslash. */
  isEscaped?: boolean;
  /** When it was last interrupted. */
  stopped: number;
  /** What waits for the key that arrives alone, in its order. */
  held?: string[];
  /** The conversation that it was started to go on with, by its name. */
  current?: string;
  /** What it was started with, of what the person chose. */
  chosen: NamedChoice;
  /** It leaves for another one, that goes on with its conversation: that is no end. */
  isReplaced?: true;
}

/** A terminal as if nothing had been printed in it: the conversation is printed again by the one that goes on with it. */
const blank = '\x1bc';

/** A terminal keeps ten thousand lines. */
const mostKept = 2_000_000;
/** With its colours. */
const longestLine = 4_096;

/** The end of what was printed. What is dropped still counts for the modes that it turned on, or off. */
export function endOf(printed: string, most: number = mostKept): string {
  if (printed.length <= 2 * most) return printed;
  const from = printed.length - most;
  // Not in the middle of a sequence. An agent that draws all over the screen ends no line: a sequence begins soon there.
  const line = printed.slice(from, from + longestLine).indexOf('\n') + 1;
  const cut = from + (line || Math.max(0, printed.slice(from, from + longestLine).indexOf('\x1b')));
  const modes = new Map<string, string>();
  for (const [, names = '', set = ''] of printed.slice(0, cut).matchAll(modeSet))
    for (const name of names.split(';')) modes.set(name, set);
  return [...modes].map(([name, set]) => `\x1b[?${name}${set}`).join('') + printed.slice(cut);
}

/** One agent for each open project, each in a terminal of its own. */
export class Sessions {
  private readonly files: Files;
  private readonly say: (event: SessionEvent) => void;
  private readonly sessions = new Map<string, Session>();
  private leaving = false;
  /** The last terminal that was closed, on Windows, and the time after it. */
  private closed: Promise<unknown> = Promise.resolve();

  constructor(files: Files, say: (event: SessionEvent) => void) {
    this.files = files;
    this.say = say;
  }

  /** The projects whose agent is running. */
  get open(): string[] {
    return [...this.sessions].filter(([, { terminal }]) => terminal).map(([path]) => path);
  }

  /** What the agent of a project printed so far. Nothing when none was started. */
  printed(path: string): Printed | undefined {
    const session = this.sessions.get(path);
    return session && { data: session.printed, size: session.size, isOver: !session.terminal };
  }

  /** Whether the agent of a project was started to go on with a conversation that has a name. */
  goesOn(path: string): boolean {
    return this.sessions.get(path)?.current !== undefined;
  }

  /** What the running agent of a project was started with. Nothing when none runs. */
  chosenFor(path: string): NamedChoice | undefined {
    const session = this.sessions.get(path);
    return session?.terminal && session.chosen;
  }

  /**
   * Ends the agent of a project, and starts another one in the same terminal, that goes on with its conversation. `ready`:
   * once the first one has left, what the other one starts with.
   */
  async replace(
    path: string,
    how: Exclude<Start, 'open'>,
    agent: Installed,
    ready: () => Promise<Beginning>,
    grace = 2_000,
  ): Promise<void> {
    const session = this.running(path);
    const { terminal } = session;
    const size = { columns: terminal.cols, rows: terminal.rows };
    session.isReplaced = true;
    await this.close(session);
    await this.left(session, grace);
    if (session.terminal) stopNow(terminal);
    await this.left(session, grace);
    try {
      const beginning = await ready();
      this.say({ path, data: blank });
      session.printed = '';
      this.start(path, how, size, agent, beginning);
    } finally {
      // The one that has not left yet is still theirs, and its end is one.
      delete session.isReplaced;
      // It could not start, or the app is leaving: the person sees that there is none.
      if (!this.sessions.get(path)?.terminal) this.say({ path, ended: true });
    }
  }

  /**
   * Closes the terminal of an agent, which tells it to leave. On Windows, a shell starts it, and who comes to a terminal that
   * is closed is told of nothing, and stays for ever: the one that is on its way is waited for. And the library of the
   * terminals falls there, with the whole app, when two of them end at the same instant, or when one is closed twice.
   */
  private async close(session: Session): Promise<void> {
    const isComing = () =>
      session.terminal && !session.isThere && performance.now() - session.since < arrival;
    if (process.platform === 'win32') {
      while (isComing()) await pause(20);
      const before = this.closed;
      this.closed = before.then(() => pause(apart));
      await before;
    }
    if (session.isClosed) return;
    session.isClosed = true;
    session.terminal?.kill();
  }

  private async left(session: Session, grace: number): Promise<void> {
    const limit = performance.now() + grace;
    while (session.terminal && performance.now() < limit) await pause(20);
  }

  start(path: string, how: Start, size: Size, agent: Installed, beginning: Beginning = {}): void {
    // Asked for before the app left, and ready after: nobody would end this one.
    if (this.leaving) return;
    const before = this.sessions.get(path);
    if (before?.terminal) {
      this.resize(path, size);
      return;
    }
    const resumed = how === 'resume' && before !== undefined;
    // It may have left before it said anything of itself: what it went on with is still its conversation.
    const said = isConversation(beginning.current) ? beginning.current : before?.current;
    const current = resumed ? said : undefined;
    const session: Session = {
      id: resumed ? (current ?? before.id) : randomUUID(),
      ...(current ? { current } : {}),
      adapter: agent.adapter,
      marked: false,
      since: performance.now(),
      end: '',
      // The person goes on in the same terminal.
      printed: resumed ? before.printed : '',
      size,
      stopped: Number.NEGATIVE_INFINITY,
      chosen: { ...beginning.chosen },
    };
    const words = agent.adapter.argumentsOf(this.files, session.id, resumed, { ...beginning, current });
    const begun = startOf([agent.file, ...words], { env: agent.env });
    if (!begun) throw new Error('The agent is not there any more');
    const terminal = spawn(
      begun.file,
      // A line that is written for the shell of Windows goes as it is.
      begun.windowsVerbatimArguments ? begun.args.join(' ') : begun.args,
      {
        name: 'xterm-256color',
        cwd: path,
        cols: size.columns,
        rows: size.rows,
        env: environmentOf(agent.env, { ...this.files.env, ...agent.adapter.env }),
        // The one of Windows itself keeps the mouse, and draws again what the agent prints. This one comes with its library.
        useConptyDll: true,
      },
    );
    session.terminal = terminal;
    this.sessions.set(path, session);
    let isAsked = process.platform === 'win32';
    terminal.onData((all) => {
      const data = isAsked ? all.replace(question, '') : all;
      if (data !== all) {
        isAsked = false;
        this.write(session, answer);
      }
      if (!data) return;
      const printed = session.end + data;
      this.readTitles(path, session, printed);
      session.marked = marksPastes(printed, session.marked);
      if (session.marked) session.isThere = true;
      session.end = printed.slice(-32);
      session.printed = endOf(session.printed + data);
      this.say({ path, data });
    });
    terminal.onExit(() => {
      delete session.terminal;
      if (!session.isReplaced) this.say({ path, ended: true });
    });
  }

  /** What the agent says of its work in the titles that it gives its terminal. `printed` begins with the end of before. */
  private readTitles(path: string, session: Session, printed: string): void {
    const { adapter, end } = session;
    if (!adapter.isAtWork) return;
    for (const { 0: set, 1: title = '', index } of printed.matchAll(titleSet)) {
      // It was whole before, and read then.
      if (index + set.length <= end.length) continue;
      const isAtWork = adapter.isAtWork(title);
      if (isAtWork === undefined) continue;
      const begins = isAtWork && !session.isAtWork;
      session.isAtWork = isAtWork;
      session.hasWorked = session.hasWorked || isAtWork;
      if (begins) this.begins(path);
    }
  }

  /** An agent begins to work, by its own words. */
  begins: (path: string) => void = () => {};

  /** Whether the agent of a project has worked since it was started. Nothing when it has not said. */
  hasWorked(path: string): boolean | undefined {
    return this.sessions.get(path)?.hasWorked;
  }

  /**
   * All that is typed goes by here. An Escape arrives alone: with the focus that comes back to the terminal right behind it,
   * Windows drops it, and the agent goes on.
   */
  private write(session: Session, keys: string): void {
    if (session.held) {
      session.held.push(keys);
      return;
    }
    if (session.isClosed) return;
    session.terminal?.write(keys);
    if (keys !== interrupt) return;
    session.held = [];
    setTimeout(() => {
      const held = session.held ?? [];
      delete session.held;
      // Another one among these holds the rest in its turn.
      for (const one of held) this.write(session, one);
    }, alone);
  }

  /** The keys of the person, as they press them. */
  type(path: string, keys: string): void {
    const session = this.running(path);
    this.write(session, keys);
    if (this.isToHear(path)) session.typed = typedWith(session.typed ?? '', keys);
    else delete session.typed;
    const all = session.isEscaped ? `\\${keys}` : keys;
    session.isEscaped = keys.endsWith('\\');
    if (isLeftOpen(false, all)) session.writing = performance.now();
    else if (!isLeftOpen(true, all)) delete session.writing;
  }

  /** Whether a sentence of the person in this terminal can be an answer. Nothing of what they type is looked at otherwise. */
  isToHear: (path: string) => boolean = () => false;

  /** Whether the person typed these words since something was asked there. */
  hasTyped(path: string, words: string): boolean {
    return isTypedIn(this.sessions.get(path)?.typed ?? '', words);
  }

  /** Whether the person is in the middle of a text: a message typed now would be mixed with it, and send it. */
  isWriting(path: string): boolean {
    const writing = this.sessions.get(path)?.writing;
    return writing !== undefined && performance.now() - writing < pauseInText;
  }

  /**
   * Types a text for the person, in front of them, and validates it. Only when the agent marks its pastes: elsewhere,
   * the marks and the end of a line would be keys, and could answer a question in the place of the person.
   */
  send(path: string, text: string): boolean {
    const session = this.running(path);
    if (!session.marked) return false;
    this.write(session, asPaste(text));
    this.write(session, '\r');
    // What the person had begun went with it.
    delete session.writing;
    return true;
  }

  /** Has the agent lead something, in the words that it knows. */
  lead(path: string, lead: Lead): boolean {
    return this.send(path, this.running(path).adapter.wordsOf(lead, this.files.plugin));
  }

  /** Interrupts the turn of the agent with its own key. A signal would end the session. */
  stop(path: string): void {
    const session = this.running(path);
    // Pressed twice in a row, this key means something else to it: go back in time, or erase a draft.
    if (performance.now() - session.stopped < 1_000) return;
    session.stopped = performance.now();
    this.write(session, interrupt);
  }

  resize(path: string, { columns, rows }: Size): void {
    const session = this.running(path);
    if (session.isClosed) return;
    try {
      session.terminal.resize(columns, rows);
    } catch {
      // It has just left, and nobody has been told yet.
      return;
    }
    session.size = { columns, rows };
  }

  /** Ends the agent of a project that the person takes off their list. Its conversation is of the agent, and stays there. */
  async leave(path: string, grace = 2_000): Promise<void> {
    const session = this.sessions.get(path);
    if (!session) return;
    const { terminal } = session;
    if (terminal) {
      await this.close(session);
      await this.left(session, grace);
      if (session.terminal) stopNow(terminal);
      await this.left(session, grace);
    }
    // Another one may have started there since: that one is not forgotten.
    if (!session.terminal && this.sessions.get(path) === session) this.sessions.delete(path);
  }

  /** Ends every agent. The ones that do not leave when their terminal closes are stopped. */
  async end(grace = 2_000): Promise<void> {
    this.leaving = true;
    await Promise.all([...this.sessions.values()].map((session) => this.close(session)));
    const limit = performance.now() + grace;
    while (this.open.length > 0 && performance.now() < limit) await pause(20);
    for (const { terminal } of this.sessions.values()) if (terminal) stopNow(terminal);
  }

  private running(path: string): Session & { terminal: IPty } {
    const session = this.sessions.get(path);
    if (!session?.terminal) throw new Error('No session');
    return session as Session & { terminal: IPty };
  }
}

/**
 * What the terminal of Windows asks before it starts anything: which one shows it. The app answers, in the words of the
 * terminal of its page, that is not always open yet: without an answer, the agent would start seconds later.
 */
// biome-ignore lint/suspicious/noControlCharactersInRegex: this is how a terminal is asked something.
const question = /(\x1b\[1t)?\x1b\[c/;
const answer = '\x1b[?1;2c';

function stopNow(terminal: IPty): void {
  // Windows does it by itself, five seconds after the terminal is closed.
  if (process.platform === 'win32') return;
  try {
    // With what it runs: the agent leads the group of its terminal.
    process.kill(-terminal.pid, 'SIGKILL');
  } catch {
    // It has just left.
  }
}
