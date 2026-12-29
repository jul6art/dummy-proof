import { signal } from '@angular/core';
import { type ITheme, Terminal } from '@xterm/xterm';
import type { Bridge, SessionEvent, Size, Start } from '../../electron/api';
import { addressesOn } from './addresses';
import { Conversation } from './conversation';
import { copy, textToCopy } from './copied';
import { find, type Place } from './find';
import { withItsStyles } from './inline-styles';
import { numbered } from './numbered';
import { rankOf, stepOf } from './quick-keys';
import { widths } from './widths';

/** Which of the places found to show: the last one while the person types, then from there. */
export type Step = 'here' | 'next' | 'previous';

/** `missing`: there is no agent on this machine. `failed`: it is there, and could not be started. */
export type SessionState = 'starting' | 'running' | 'ended' | 'missing' | 'failed';

const font = '13px "JetBrains Mono"';
/** For what goes on line after line. The frames that an agent draws all over the terminal would have gaps. */
const airy = 1.3;
/** Ends what an agent that was killed leaves on: the mouse, the marks around a paste, a hidden cursor. */
const rest = '\x1b[?1000;1002;1003;1006;2004l\x1b[?25h\x1b[0m';
const secondScreen = '\x1b[?1049l';
/** Longer than an agent takes to copy, and shorter than what a person does next. */
const justAfter = 1_000;
const betweenKeys = 150;

/** The colours of the theme on screen, for a component that wants values and not variables. */
function palette(): ITheme {
  const probe = document.body.appendChild(document.createElement('i'));
  const of = (name: string) => {
    probe.style.color = `var(--${name})`;
    return getComputedStyle(probe).color;
  };
  const colours = {
    background: of('terminal'),
    foreground: of('terminal-text'),
    cursor: of('terminal-text'),
    cursorAccent: of('terminal'),
    selectionBackground: of('terminal-selection'),
    scrollbarSliderBackground: of('line'),
    scrollbarSliderHoverBackground: of('text-faint'),
    scrollbarSliderActiveBackground: of('text-faint'),
    black: of('ground'),
    red: of('bad'),
    green: of('ok'),
    yellow: of('terminal-yellow'),
    blue: of('terminal-blue'),
    magenta: of('terminal-magenta'),
    cyan: of('terminal-cyan'),
    white: of('text-quiet'),
    brightBlack: of('text-faint'),
    brightRed: of('bad'),
    brightGreen: of('ok'),
    brightYellow: of('terminal-yellow'),
    brightBlue: of('terminal-blue'),
    brightMagenta: of('terminal-magenta'),
    brightCyan: of('terminal-cyan'),
    brightWhite: of('text'),
    // From the seventeenth. The ones that are not here stay as every terminal has them.
    extendedAnsi: Object.entries(numbered).reduce<string[]>((all, [number, name]) => {
      all[Number(number) - 16] = of(name);
      return all;
    }, []),
  };
  probe.remove();
  return colours;
}

/** The terminal of a project. It lives as long as the app, on screen or not: nothing of it is lost. */
export class SessionTerminal {
  readonly host = document.createElement('div');
  readonly state = signal<SessionState>('starting');
  /** The agent draws all over the terminal, and keeps the conversation itself: only what is on screen is here. */
  readonly isWhole = signal(false);
  /** What the agent keeps of it then, with the messages of the person. */
  readonly conversation = new Conversation(
    () => this.rows(),
    (key) => this.type(key),
  );
  /** Called when the person asks to leave the terminal, where Tab belongs to the agent: for what is after, or before. */
  leave = (_back: boolean) => {};
  /** Called with the address of a link that the person clicked. */
  follow = (_address: string) => {};
  /** Called when the person asks to search in it. */
  search = () => {};

  private readonly path: string;
  private readonly bridge: Bridge;
  private readonly terminal: Terminal;
  private opened = false;
  /** Whether it has what was printed before it was there. Until then, what the agent prints is in that. */
  private isFed = false;
  private readonly seen = new IntersectionObserver((entries) => {
    this.isSeen = entries.at(-1)?.isIntersecting ?? true;
    this.fit();
  });
  /** Whether it is drawn. Away from the screen, the terminal does not measure itself. */
  private isSeen = true;
  /** What was printed before is on its way, in the size that it was printed for. */
  private isPrinting = false;
  /** How wide a character is. */
  private column: number | undefined;
  private found: Place | undefined;
  /** When the person last let go of the mouse that they pressed here. */
  private released = Number.NEGATIVE_INFINITY;

  constructor(path: string, bridge: Bridge) {
    this.path = path;
    this.bridge = bridge;
    this.host.className = 'terminal-host';
    this.terminal = new Terminal({
      theme: palette(),
      // The others are there for the signs that ours lacks, at its width: see fonts.css.
      fontFamily: '"JetBrains Mono", "Signs Menlo", "Signs Cascadia", "Signs Consolas", monospace',
      fontSize: 13,
      lineHeight: airy,
      scrollback: 10_000,
      // The agent chooses its colours without knowing the ground they land on.
      minimumContrastRatio: 4.5,
      disableStdin: true,
      // The agent can have the mouse: with this key, the person selects as in any terminal. Elsewhere it is Shift.
      macOptionClickForcesSelection: true,
      // The widths below, which the terminal still calls a proposal.
      allowProposedApi: true,
      linkHandler: {
        // The main process shows the pages, and nothing else.
        activate: (_event, address) => this.follow(address),
        // A link can be written over any text: its address is shown first.
        hover: (_event, address) => {
          this.host.title = address;
        },
        leave: () => {
          this.host.title = '';
        },
      },
    });
    this.terminal.registerLinkProvider({
      provideLinks: (line, give) =>
        give(
          addressesOn(this.terminal.buffer.active, line - 1).map((one) => ({
            ...one,
            activate: () => this.follow(one.text),
          })),
        ),
    });
    this.terminal.unicode.register(widths);
    this.terminal.unicode.activeVersion = widths.version;
    this.terminal.onData((keys) => this.type(keys));
    this.terminal.onWriteParsed(() => this.conversation.printed());
    this.terminal.onResize(({ cols, rows }) => {
      if (this.state() === 'running')
        this.bridge.resizeSession(path, { columns: cols, rows }).catch(console.error);
    });
    this.terminal.attachCustomKeyEventHandler((event) => this.takes(event));
    this.terminal.buffer.onBufferChange(({ type }) => {
      this.isWhole.set(type === 'alternate');
      this.conversation.forget();
      this.terminal.options.lineHeight = type === 'alternate' ? 1 : airy;
      this.fit();
    });
    this.host.addEventListener('pointerdown', () =>
      addEventListener('pointerup', () => (this.released = performance.now()), { once: true, capture: true }),
    );
    this.terminal.parser.registerOscHandler(52, (asked) => this.copyFor(asked));
  }

  /**
   * An agent that has the mouse copies what the person selects with it, and asks the terminal when the system has no other
   * way. Only then: what a program prints does not take the place of what they copied.
   */
  private copyFor(asked: string): true {
    const text = textToCopy(asked);
    if (text && this.isWhole() && performance.now() - this.released < justAfter) copy(text);
    return true;
  }

  /** Presses keys for the person, one after the other as they would: each one can open what the next one is for. */
  async press(keys: readonly string[]): Promise<void> {
    for (const [i, key] of keys.entries()) {
      if (i > 0) await new Promise((later) => setTimeout(later, betweenKeys));
      this.type(key);
    }
  }

  /** Puts it on screen, and starts the agent the first time. */
  async show(frame: HTMLElement): Promise<void> {
    frame.replaceChildren(this.host);
    // It takes its size once it is on screen again.
    if (this.opened) return;
    this.opened = true;
    // Measured before its font is there, the terminal would keep the width of another one.
    await Promise.all([document.fonts.load(font), document.fonts.load(`bold ${font}`)]);
    withItsStyles(() => this.terminal.open(this.host));
    // After the one of the terminal, that begins to draw again then.
    this.seen.observe(this.host);
    if (await this.feed()) await this.start('open');
  }

  /** Prints what the agent said in another window. Says whether there is an agent to start, or to go on with. */
  private async feed(): Promise<boolean> {
    const before = await this.bridge.printedInSession(this.path).catch(() => undefined);
    // What comes from now on is not in it.
    this.isFed = true;
    if (!before) return true;
    this.isPrinting = true;
    this.terminal.resize(before.size.columns, before.size.rows);
    // An old question of the agent has its answer: nothing is typed until all of it is there.
    await new Promise<void>((done) => this.terminal.write(before.data, done));
    this.isPrinting = false;
    if (!before.isOver) return true;
    this.fit();
    this.end();
    return false;
  }

  /** It goes to another window: nothing of it stays here. */
  close(): void {
    this.seen.disconnect();
    this.terminal.dispose();
    this.host.remove();
  }

  async start(how: Start): Promise<void> {
    if (how === 'new') this.terminal.reset();
    this.fit();
    this.state.set('starting');
    try {
      const started = await this.bridge.startSession(this.path, how, this.size());
      this.state.set(started ? 'running' : 'missing');
      this.terminal.options.disableStdin = !started;
    } catch (error) {
      console.error(error);
      this.state.set('failed');
    }
  }

  receive(event: SessionEvent): void {
    if (!this.isFed) return;
    if ('data' in event) {
      this.terminal.write(event.data);
      return;
    }
    this.end();
  }

  private end(): void {
    this.terminal.write(this.terminal.buffer.active.type === 'alternate' ? secondScreen + rest : rest);
    this.terminal.options.disableStdin = true;
    this.conversation.forget();
    this.state.set('ended');
  }

  stop(): void {
    this.bridge.stopSession(this.path).catch(console.error);
  }

  focus(): void {
    this.terminal.focus();
  }

  /** Puts words in the line where the person writes. They go on, and only they send it. */
  put(words: string): void {
    if (this.state() === 'running') this.terminal.paste(words);
  }

  /** Names the terminal for a screen reader. */
  name(text: string): void {
    this.terminal.textarea?.setAttribute('aria-label', text);
  }

  /** Shows a place where the words are, and says which one it is among how many. */
  find(words: string, step: Step): { position: number; count: number } {
    const places = find(this.terminal.buffer.active, words);
    const { found } = this;
    const before = places.findIndex(({ row, column }) => row === found?.row && column === found.column);
    // The last one first: what the person looks for is more often recent.
    let index = before < 0 ? places.length - 1 : before;
    if (before >= 0 && step === 'next') index = (before + 1) % places.length;
    if (before >= 0 && step === 'previous') index = (before + places.length - 1) % places.length;
    this.found = places[index];
    if (!this.found) {
      this.terminal.clearSelection();
      return { position: 0, count: 0 };
    }
    const { row, column, length } = this.found;
    this.terminal.select(column, row, length);
    this.terminal.scrollToLine(Math.max(0, row - Math.floor(this.terminal.rows / 2)));
    return { position: index + 1, count: places.length };
  }

  /** Ends a search: back to what the agent says now. */
  clear(): void {
    this.found = undefined;
    this.terminal.clearSelection();
    this.terminal.scrollToBottom();
  }

  recolour(): void {
    this.terminal.options.theme = palette();
  }

  /**
   * Fills the frame with as many whole characters as it can hold. Not before it is drawn: its height would be the one of
   * before, and what the agent prints then would pass for the person going up. It would not follow the agent any more.
   */
  fit(): void {
    if (!this.isSeen || this.isPrinting) return;
    const { width = 0, height = 0 } =
      this.host.querySelector('.xterm-rows > div')?.getBoundingClientRect() ?? {};
    if (!width || !height || !this.host.clientWidth) return;
    // Once: a terminal that comes back takes a size and draws it later, and its rows would be of another one.
    this.column ??= width / this.terminal.cols;
    // The scroll bar lies over the last column otherwise.
    const columns = Math.max(20, Math.floor((this.host.clientWidth - 14) / this.column));
    this.terminal.resize(columns, Math.max(4, Math.floor(this.host.clientHeight / height)));
  }

  private size(): Size {
    return { columns: this.terminal.cols, rows: this.terminal.rows };
  }

  /** What is on screen now. */
  private rows(): string[] {
    const { active } = this.terminal.buffer;
    return Array.from(
      { length: this.terminal.rows },
      (_, i) => active.getLine(active.baseY + i)?.translateToString(true) ?? '',
    );
  }

  private type(keys: string): void {
    if (this.state() !== 'running') return;
    this.conversation.typed(keys);
    this.bridge.typeInSession(this.path, keys).catch(console.error);
  }

  /** Whether the terminal takes a key. The few it leaves have a meaning for the person first. */
  private takes(event: KeyboardEvent): boolean {
    const pressed = event.type === 'keydown';
    if (event.key === 'F6') {
      if (pressed) this.leave(event.shiftKey);
      return false;
    }
    // The bar under it takes these: on some systems, one of them is a character to type.
    if (rankOf(event) || stepOf(event)) return false;
    // Ctrl and F alone is a key of the agent.
    if (event.code === 'KeyF' && (event.metaKey || (event.ctrlKey && event.shiftKey))) {
      event.preventDefault();
      if (pressed) this.search();
      return false;
    }
    if (event.key === 'Enter' && event.shiftKey) {
      // A new line, as in the field of the launch screen: the agent reads it as Option and Enter.
      event.preventDefault();
      if (pressed) this.type('\x1b\r');
      return false;
    }
    // On macOS the menu copies. Elsewhere Ctrl and C belongs to the agent.
    if (event.ctrlKey && event.shiftKey && event.code === 'KeyC') {
      event.preventDefault();
      if (pressed) document.execCommand('copy');
      return false;
    }
    return true;
  }
}
