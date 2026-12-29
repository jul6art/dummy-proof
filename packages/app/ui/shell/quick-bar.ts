import {
  Component,
  computed,
  ElementRef,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import type { Buttons, Other, Quick } from '../../electron/api';
import { Button } from '../kit/button';
import type { PlainKey } from '../text/en';
import { T, Translator } from '../text/translator';
import { drawn } from '../text/written';
import { BRIDGE } from './preferences';
import { isMac, rankOf } from './quick-keys';
import { Terminals } from './terminals';
import { Workbench } from './workbench';

/** In their order: it is the one of their keys. */
const all: { id: Quick | 'stop'; name: PlainKey }[] = [
  { id: 'ok', name: 'quick.ok' },
  { id: 'continue', name: 'quick.continue' },
  { id: 'commit', name: 'quick.commit' },
  { id: 'push', name: 'quick.push' },
  { id: 'stop', name: 'session.stop' },
  { id: 'stuck', name: 'quick.stuck' },
];

const waits: Record<Buttons['doing'], PlainKey | undefined> = {
  reading: undefined,
  working: 'quick.why.working',
  asking: 'quick.why.asking',
  unknown: 'quick.why.unknown',
};

/** What the person says all day, in one press. It is typed in the terminal, in front of them: the agent does the rest. */
@Component({
  selector: 'dp-quick-bar',
  imports: [Button, T],
  host: { class: 'quick-bar', '(window:keydown)': 'type($event)' },
  template: `
    <h2 class="overline">{{ 'quick.title' | t }}</h2>
    <div class="quick-buttons">
      @for (one of buttons(); track one.id) {
        <span class="quick">
          <!-- Not disabled for the browser: the keyboard has to come to it, to be told why. -->
          <button
            [dpButton]="one.id === 'stop' ? 'danger' : ''"
            [icon]="one.id === 'stop' ? 'stop' : undefined"
            [attr.aria-disabled]="one.why ? true : null"
            [attr.aria-describedby]="one.why ? 'why-' + one.id : null"
            [attr.aria-keyshortcuts]="one.shortcut"
            (click)="press(one.id)"
            #button
          >
            {{ one.name | t }}
            <kbd aria-hidden="true">{{ one.keys }}</kbd>
          </button>
          @if (one.why; as why) {
            <span class="quick-why" role="tooltip" [id]="'why-' + one.id">{{ why | t }}</span>
          }
        </span>
      }
      @if (canRemember()) {
        <button dpButton icon="pin" (click)="remember.emit()">{{ 'remember.this' | t }}</button>
      }
      @for (one of others(); track one.path) {
        <button dpButton icon="message" class="quick-other" (click)="write.emit(one)">
          {{ 'message.to' | t: { name: drawn(one.name) } }}
        </button>
      }
    </div>
    @if (isMissed()) {
      <p class="failed" role="alert">{{ 'quick.missed' | t }}</p>
    }
  `,
})
export class QuickBar {
  readonly path = input.required<string>();
  /** Before the starter kit, there is no file to write a rule in. */
  readonly canRemember = input(false);
  /** They want something kept as a rule. */
  readonly remember = output<void>();
  /** They want to write to the agent of another project. */
  readonly write = output<Other>();
  protected readonly drawn = drawn;
  protected readonly others = computed(() => this.now().others ?? []);
  protected readonly isMissed = signal(false);
  private readonly now = signal<Buttons>({ doing: 'unknown' });
  private readonly bridge = inject(BRIDGE);
  private readonly terminals = inject(Terminals);
  private readonly translator = inject(Translator);
  private readonly first = viewChild<string, ElementRef<HTMLElement>>('button', { read: ElementRef });
  private reads = 0;
  private isSending = false;

  protected readonly buttons = computed(() =>
    all.map((one, i) => ({
      ...one,
      why: this.whyNot(one.id),
      keys: this.translator.text(isMac ? 'quick.keys.mac' : 'quick.keys', { n: i + 1 }),
      shortcut: `${isMac ? 'Meta' : 'Control+Shift'}+${i + 1}`,
    })),
  );

  constructor() {
    const workbench = inject(Workbench);
    let shown = '';
    effect(() => {
      const path = this.path();
      workbench.changesOf(path);
      // What is known of another project says nothing of this one.
      if (path !== shown) this.now.set({ doing: 'unknown' });
      shown = path;
      this.isMissed.set(false);
      this.read(path);
    });
  }

  focus(): void {
    this.first()?.nativeElement.focus();
  }

  protected type(event: KeyboardEvent): void {
    const one = all[(rankOf(event) ?? 0) - 1];
    if (!one) return;
    event.preventDefault();
    if (!event.repeat) this.press(one.id);
  }

  protected press(id: Quick | 'stop'): void {
    if (this.whyNot(id) || this.isSending) return;
    const path = this.path();
    const session = this.terminals.of(path);
    if (id === 'stop') session.stop();
    else {
      this.isSending = true;
      const sent = this.bridge.pressInSession(path, id).finally(() => {
        this.isSending = false;
      });
      sent.then(
        (isTaken) => {
          this.isMissed.set(!isTaken);
          // Not yet written by its plugin: a second press would be a second message.
          if (isTaken && path === this.path()) this.now.update((now) => ({ ...now, doing: 'working' }));
        },
        () => this.isMissed.set(true),
      );
    }
    session.focus();
  }

  private read(path: string): void {
    const read = ++this.reads;
    this.bridge
      .buttons(path)
      .catch((): Buttons => ({ doing: 'unknown' }))
      .then((now) => {
        if (read === this.reads) this.now.set(now);
      });
  }

  /** Why a button does nothing now, or nothing when it does something. */
  private whyNot(id: Quick | 'stop'): PlainKey | undefined {
    const { doing, noPush } = this.now();
    // As long as nobody knows, the person can still stop it.
    if (id === 'stop') return doing === 'reading' ? 'quick.why.idle' : undefined;
    if (id === 'push' && noPush) return noPush === 'never' ? 'quick.why.never' : 'quick.why.remote';
    return waits[doing];
  }
}
