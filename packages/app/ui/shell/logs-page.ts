import {
  afterRenderEffect,
  Component,
  computed,
  type ElementRef,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import type { Log, Logs } from '../../electron/api';
import type { BoxState } from '../kit/box';
import { Icon } from '../kit/icon';
import { Card } from '../kit/surfaces';
import type { PlainKey } from '../text/en';
import { durationOf, summaryOf } from '../text/proofs';
import { T, Translator } from '../text/translator';
import { drawn } from '../text/written';
import { BRIDGE } from './preferences';

/** The agents that the plugin brings. The others have the name that somebody gave them. */
const ours: Record<string, PlainKey> = {
  'dummy-proof:quality': 'logs.agent.quality',
  'dummy-proof:drafter': 'logs.agent.drafter',
  'dummy-proof:planner': 'logs.agent.planner',
  'dummy-proof:builder': 'logs.agent.builder',
  'dummy-proof:tester': 'logs.agent.tester',
};

const marks: Record<Log['state'], BoxState> = {
  running: 'current',
  passed: 'ok',
  failed: 'failed',
  over: 'ok',
  lost: 'waived',
};

/** One of them on screen. */
interface Row {
  id: string;
  mark: BoxState;
  title: string;
  state: string;
  place?: string;
  lines: string[];
  command?: string;
  /** Said in the place of its words, when it has none. */
  nothing?: PlainKey;
  hint?: PlainKey;
}

/** As the terminal of the one who works: what it says comes as it is said. */
const every = 1_000;

/** What runs, and what ran: the proofs of the engine, the agents of the agent, and the programs it left at work. */
@Component({
  selector: 'dp-logs-page',
  imports: [Card, Icon, T],
  host: { class: 'logs' },
  template: `
    <dp-card class="logs-list">
      <h2 class="overline">{{ 'logs.title' | t }}</h2>
      @if (isFailed()) {
        <p class="failed" role="alert">{{ 'logs.failed' | t }}</p>
      }
      @if (rows(); as rows) {
        <ul>
          @for (one of rows; track one.id) {
            <li>
              <button
                type="button"
                class="log-one box"
                [attr.aria-current]="one.id === shown()?.id"
                (click)="picked.set(one.id)"
              >
                <span [class]="'box-mark box-mark-' + one.mark">
                  @switch (one.mark) {
                    @case ('ok') {
                      <dp-icon name="check" [size]="12" [stroke]="3.5" />
                    }
                    @case ('waived') {
                      <dp-icon name="minus" [size]="12" [stroke]="3.5" />
                    }
                    @case ('failed') {
                      <dp-icon name="cross" [size]="11" [stroke]="3.5" />
                    }
                  }
                </span>
                <span class="box-text">
                  <strong>{{ one.title }}</strong>
                  <span class="box-proof">{{ one.state }}</span>
                </span>
              </button>
            </li>
          } @empty {
            <li class="hint">{{ 'logs.none' | t }}</li>
          }
        </ul>
      }
    </dp-card>
    <section class="log" [attr.aria-label]="shown()?.title ?? ('logs.title' | t)">
      @if (shown(); as one) {
        <h3>{{ one.title }}@if (one.place) { · {{ one.place }}}</h3>
        @for (line of one.lines; track $index) {
          <p class="log-line">{{ line }}</p>
        }
        @if (one.command) {
          <p class="log-command"><code>{{ one.command }}</code></p>
        }
        @if (text(); as text) {
          <pre class="log-text" tabindex="0" [attr.aria-label]="'sheet.output' | t" #said (scroll)="follow()">{{ text }}</pre>
        } @else if (one.nothing; as nothing) {
          <p class="log-line">{{ nothing | t }}</p>
        }
        @if (one.hint; as hint) {
          <p class="log-hint">{{ hint | t }}</p>
        }
      } @else {
        <p class="log-line">{{ 'logs.none.hint' | t }}</p>
      }
    </section>
  `,
})
export class LogsPage {
  readonly path = input.required<string>();
  protected readonly picked = signal<string | undefined>(undefined);
  protected readonly isFailed = signal(false);
  private readonly logs = signal<Logs | undefined>(undefined);
  /** Whose words are the ones that came. */
  private readonly of = signal<string | undefined>(undefined);
  private readonly now = signal(Date.now());
  private readonly translator = inject(Translator);
  private readonly bridge = inject(BRIDGE);
  private readonly said = viewChild<ElementRef<HTMLElement>>('said');
  /** At its end, it follows what comes. They went up to read: it stays where they are. */
  private isAtEnd = true;
  protected readonly rows = computed(() => this.logs()?.all.map((one) => this.rowOf(one)));
  /** The one they chose, or the first one, which is what runs now. */
  protected readonly shown = computed(
    () => this.rows()?.find(({ id }) => id === this.picked()) ?? this.rows()?.[0],
  );
  protected readonly text = computed(() => {
    const text = this.of() === this.shown()?.id ? this.logs()?.text : undefined;
    return text === undefined ? undefined : drawn(text);
  });

  constructor() {
    effect(() => {
      this.path();
      this.picked.set(undefined);
      this.logs.set(undefined);
    });
    effect((clean) => {
      const [path, id] = [this.path(), this.shownId()];
      let isOver = false;
      let isAsking = false;
      this.isAtEnd = true;
      const look = async () => {
        // A long one can take more than the time between two looks.
        if (isAsking || document.hidden) return;
        isAsking = true;
        const logs = await this.bridge.logs(path, id).catch(() => undefined);
        isAsking = false;
        if (isOver) return;
        this.isFailed.set(!logs);
        if (!logs) return;
        this.now.set(Date.now());
        this.logs.set(logs);
        this.of.set(id);
      };
      void look();
      const clock = setInterval(look, every);
      clean(() => {
        isOver = true;
        clearInterval(clock);
      });
    });
    afterRenderEffect(() => {
      this.text();
      const said = this.said()?.nativeElement;
      if (said && this.isAtEnd) said.scrollTop = said.scrollHeight;
    });
  }

  private readonly shownId = computed(() => this.shown()?.id);

  protected follow(): void {
    const said = this.said()?.nativeElement;
    if (said) this.isAtEnd = said.scrollHeight - said.scrollTop - said.clientHeight < 24;
  }

  private rowOf(one: Log): Row {
    const t = this.translator;
    const { id, kind, state, at, ended, box, command } = one;
    const lasted = durationOf((Date.parse(ended ?? '') || this.now()) - Date.parse(at), t);
    const row = { id, mark: marks[state], ...(command ? { command: drawn(command) } : {}) };
    if (kind === 'proof' && box) {
      const isRunning = state === 'running';
      return {
        ...row,
        title: drawn(t.own(box.label)),
        ...this.placeOf(one),
        state: isRunning ? t.text('logs.running', { time: lasted }) : summaryOf(box, this.now(), t).text,
        lines: [],
        nothing: isRunning ? 'logs.quiet' : 'sheet.output.empty',
      };
    }
    const began = t.text('logs.began', { time: t.time(at) });
    if (kind === 'agent') {
      const name = ours[one.name ?? ''];
      const said = { running: 'logs.agent.running', over: 'logs.agent.over' } as const;
      return {
        ...row,
        title: name ? t.text(name) : drawn(one.name || t.text('logs.agent')),
        state:
          state === 'running' || state === 'over'
            ? t.text(said[state], { time: lasted })
            : t.text('logs.lost'),
        lines: [began, ...(ended ? [t.text('logs.ended', { time: t.time(ended), lasted })] : [])],
        nothing: state === 'over' ? 'logs.agent.silent' : 'logs.agent.quiet',
        // Its steps come as it takes them. All that it said is in a file, that the agent names when it ends.
        ...(state === 'running' ? { hint: 'logs.agent.hint' } : {}),
        ...(state === 'over' && !one.isWhole ? { hint: 'logs.agent.partly' } : {}),
      };
    }
    return {
      ...row,
      // Still at work, it does what is asked of it.
      mark: state === 'running' ? 'ok' : 'waived',
      title: drawn(one.name || t.text('logs.program')),
      state: t.text(state === 'running' ? 'logs.program.running' : 'logs.program.over'),
      lines: [began, ...(ended ? [t.text('logs.ended', { time: t.time(ended), lasted })] : [])],
      hint: 'logs.program.hint',
    };
  }

  private placeOf({ place }: Log): { place?: string } {
    if (!place) return {};
    const t = this.translator;
    return {
      place:
        'batch' in place
          ? t.text('logs.batch', { batch: drawn(place.batch) })
          : t.text('logs.stage', { n: place.stage }),
    };
  }
}
