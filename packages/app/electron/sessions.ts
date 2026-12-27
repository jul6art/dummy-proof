import { randomUUID } from 'node:crypto';
import type { ModelChoice } from '@dummy-proof/engine';
import { type IPty, spawn } from 'node-pty';
import type { Installed } from './agent.ts';
import type { Printed, SessionEvent, Size, Start } from './api.ts';

interface Files {
  /** The plugin the agent loads for the session, and only for it. */
  plugin: string;
  /** The settings of the session, in the data of the app. */
  settings: string;
  /** What the app tells the plugin. It is in the settings too, above the ones of the project. */
  env: Record<string, string>;
}

/** What a session starts with, beside how it starts. */
export interface Beginning {
  /** The message of a new conversation. */
  prompt?: string | undefined;
  /** What the person chose for this project. */
  chosen?: ModelChoice;
  /** The conversation to go on with, as the agent said it last: it can have begun another one by itself. */
  current?: string | undefined;
}

/**
 * Three options, and the message that a new conversation starts with. The model and the effort come after them when the
 * person chose some for this project: otherwise they are the ones of the person, as the permissions always are. What they
 * opened out of the project is not here: an option for it would load the skills and the agents of that folder, when the
 * plugin lets the agent read it, and no more.
 */
export function argumentsOf(
  { plugin, settings }: Pick<Files, 'plugin' | 'settings'>,
  id: string,
  resumed: boolean,
  { prompt, chosen: { model, effort } = {} }: Beginning = {},
): string[] {
  const chosen = [...(model ? ['--model', model] : []), ...(effort ? ['--effort', effort] : [])];
  const start = [resumed ? '--resume' : '--session-id', id];
  const own = ['--plugin-dir', plugin, '--settings', settings, ...chosen, ...start];
  return prompt ? [...own, prompt] : own;
}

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
    COLORTERM: 'truecolor',
    ...told,
    TERM_PROGRAM: 'Dummy-Proof',
    TERM_PROGRAM_VERSION: '',
  };
}

// biome-ignore lint/suspicious/noControlCharactersInRegex: it is how a sequence begins
const modeSet = /\x1b\[\?([\d;]+)([hl])/g;

/** Whether the agent is asking for its pastes to be marked, after what it has just printed. */
function marksPastes(printed: string, before: boolean): boolean {
  return printed.split('\x1b[?').reduce((marked, sequence, i) => {
    const [, modes, set] = (i > 0 && sequence.match(/^([\d;]*)([hl])/)) || [];
    return modes?.split(';').includes('2004') ? set === 'h' : marked;
  }, before);
}

const pause = (time: number) => new Promise((later) => setTimeout(later, time));

interface Session {
  /** The conversation, which outlives the process. */
  id: string;
  /** Gone once the agent has left. */
  terminal?: IPty;
  /** The agent asked for its pastes to be marked: it is reading a message. */
  marked: boolean;
  /** The end of what it printed last, where a sequence can be cut in two. */
  end: string;
  /** What it printed, for another window. In memory, and nowhere else. */
  printed: string;
  size: Size;
  /** When the person last wrote in it, as long as they did not send their text. */
  writing?: number;
  /** Their last key was a backslash. */
  isEscaped?: boolean;
  /** When it was last interrupted. */
  stopped: number;
  /** What it was started with, of what the person chose. */
  chosen: ModelChoice;
  /** It leaves for another one, that goes on with its conversation: that is no end. */
  isReplaced?: true;
}

/** A terminal as if nothing had been printed in it: the conversation is printed again by the one that goes on with it. */
const blank = '\x1bc';
/** The name of a conversation, as the app makes them and as the agent says them. */
const isConversation = (value: unknown): value is string =>
  typeof value === 'string' && /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/.test(value);

/** A terminal keeps ten thousand lines. */
const mostKept = 2_000_000;

/** The end of what was printed. What is dropped still counts for the modes that it turned on, or off. */
export function endOf(printed: string, most: number = mostKept): string {
  if (printed.length <= 2 * most) return printed;
  const from = printed.length - most;
  // Not in the middle of a sequence.
  const cut = printed.indexOf('\n', from) + 1 || from;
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

  /** What the running agent of a project was started with. Nothing when none runs. */
  chosenFor(path: string): ModelChoice | undefined {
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
    terminal.kill();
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
    const session: Session = {
      id: resumed ? (isConversation(beginning.current) ? beginning.current : before.id) : randomUUID(),
      marked: false,
      end: '',
      // The person goes on in the same terminal.
      printed: resumed ? before.printed : '',
      size,
      stopped: Number.NEGATIVE_INFINITY,
      chosen: { ...beginning.chosen },
    };
    const terminal = spawn(agent.file, argumentsOf(this.files, session.id, resumed, beginning), {
      name: 'xterm-256color',
      cwd: path,
      cols: size.columns,
      rows: size.rows,
      env: environmentOf(agent.env, this.files.env),
    });
    session.terminal = terminal;
    this.sessions.set(path, session);
    terminal.onData((data) => {
      const printed = session.end + data;
      session.marked = marksPastes(printed, session.marked);
      session.end = printed.slice(-32);
      session.printed = endOf(session.printed + data);
      this.say({ path, data });
    });
    terminal.onExit(() => {
      delete session.terminal;
      if (!session.isReplaced) this.say({ path, ended: true });
    });
  }

  /** The keys of the person, as they press them. */
  type(path: string, keys: string): void {
    const session = this.running(path);
    session.terminal.write(keys);
    const all = session.isEscaped ? `\\${keys}` : keys;
    session.isEscaped = keys.endsWith('\\');
    if (isLeftOpen(false, all)) session.writing = performance.now();
    else if (!isLeftOpen(true, all)) delete session.writing;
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
    session.terminal.write(asPaste(text));
    session.terminal.write('\r');
    // What the person had begun went with it.
    delete session.writing;
    return true;
  }

  /** Interrupts the turn of the agent with its own key. A signal would end the session. */
  stop(path: string): void {
    const session = this.running(path);
    // Pressed twice in a row, this key means something else to it: go back in time, or erase a draft.
    if (performance.now() - session.stopped < 1_000) return;
    session.stopped = performance.now();
    session.terminal.write('\x1b');
  }

  resize(path: string, { columns, rows }: Size): void {
    const session = this.running(path);
    session.terminal.resize(columns, rows);
    session.size = { columns, rows };
  }

  /** Ends every agent. The ones that do not leave when their terminal closes are stopped. */
  async end(grace = 2_000): Promise<void> {
    this.leaving = true;
    const running = [...this.sessions.values()].flatMap(({ terminal }) => terminal ?? []);
    for (const terminal of running) terminal.kill();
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

function stopNow(terminal: IPty): void {
  try {
    // With what it runs: the agent leads the group of its terminal. On Windows, closing the terminal ended it all.
    if (process.platform !== 'win32') process.kill(-terminal.pid, 'SIGKILL');
  } catch {
    // It has just left.
  }
}
