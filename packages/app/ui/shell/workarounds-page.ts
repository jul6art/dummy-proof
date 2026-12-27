import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import type { Standing } from '../../electron/api';
import { Button } from '../kit/button';
import { Chip } from '../kit/surfaces';
import type { PlainKey } from '../text/en';
import { T, Translator } from '../text/translator';
import { commandLine, drawn } from '../text/written';
import { BRIDGE } from './preferences';
import { refusalOf } from './requests';
import { Workbench } from './workbench';

/** Unknown: the app has not looked, or no program can. It is not said to be in place. */
type Rank = 'ready' | 'failed' | 'unknown' | 'in-place';
const ranks: Rank[] = ['ready', 'failed', 'unknown', 'in-place'];
const rankOf = ({ looked }: Standing): Rank => looked?.state ?? 'unknown';

const whys: Record<NonNullable<NonNullable<Standing['looked']>['why']>, PlainKey> = {
  'not-agreed': 'workarounds.why.not-agreed',
  'not-started': 'workarounds.why.not-started',
  'too-long': 'workarounds.why.too-long',
  'exit-code': 'workarounds.why.exit-code',
  unreadable: 'workarounds.why.unreadable',
  'no-lookup': 'workarounds.why.no-lookup',
};

/** The register of the workarounds: what stands in the project until something else follows, and what each one waits for. */
@Component({
  selector: 'dp-workarounds-page',
  imports: [Button, Chip, T],
  host: { class: 'workarounds' },
  template: `
    <div class="records-head">
      <h2>{{ 'workarounds.title' | t }}</h2>
      @if (all()) {
        <p class="workaround-counts" role="status">
          <dp-chip>{{ 'workarounds.count' | t: { count: counts().standing } }}</dp-chip>
          @if (counts().unknown; as count) {
            <dp-chip>{{ 'workarounds.count.unknown' | t: { count } }}</dp-chip>
          }
          @if (counts().ready; as count) {
            <dp-chip tone="accent">{{ 'workarounds.count.ready' | t: { count } }}</dp-chip>
          }
          @if (counts().failed; as count) {
            <dp-chip tone="bad">{{ 'workarounds.count.failed' | t: { count } }}</dp-chip>
          }
        </p>
      }
      @if (hasLookups()) {
        <button dpButton [disabled]="isLooking()" (click)="look()">
          {{ (isLooking() ? 'workarounds.looking' : 'workarounds.again') | t }}
        </button>
      }
    </div>
    <p class="hint">{{ 'workarounds.hint' | t }}</p>
    @if (refusal(); as refusal) {
      <p class="failed" role="alert">{{ refusal | t }}</p>
    }
    @if (all()) {
      <ul class="workarounds-list">
        @for (one of sorted(); track one.id) {
          <li class="card" [class.workaround-on]="one.status === 'to-check' || one.looked?.state === 'ready'">
            <p class="workaround-marks">
              <dp-chip [tone]="toneOf(one)">{{ stateOf(one) | t }}</dp-chip>
              <code>{{ one.id }}</code>
            </p>
            <h3>{{ drawn(one.what) }}</h3>
            <dl>
              <dt class="overline">{{ 'workarounds.where' | t }}</dt>
              <dd>
                @for (file of one.files; track file) {
                  <code class="workaround-file">{{ drawn(file) }}</code>
                }
              </dd>
              <dt class="overline">{{ 'workarounds.check' | t }}</dt>
              <dd>{{ drawn(one.check) }}</dd>
              <dt class="overline">{{ 'workarounds.last' | t }}</dt>
              <dd>{{ lastOf(one) }}</dd>
              @if (one.gone; as gone) {
                <dt class="overline">{{ 'workarounds.gone' | t }}</dt>
                <dd>
                  @for (file of gone; track file) {
                    <code class="workaround-file">{{ drawn(file) }}</code>
                  }
                </dd>
              }
              @if (opened().has(one.id)) {
                @if (one.looked?.command?.length) {
                  <dt class="overline">{{ 'workarounds.command' | t }}</dt>
                  <dd><code class="workaround-file">{{ commandLine(one.looked?.command ?? []) }}</code></dd>
                }
                <dt class="overline">{{ 'workarounds.why' | t }}</dt>
                <dd>{{ drawn(one.why) }}</dd>
                <dt class="overline">{{ 'workarounds.remove' | t }}</dt>
                <dd>{{ drawn(one.remove) }}</dd>
                <dt class="overline">{{ 'workarounds.since' | t }}</dt>
                <dd>
                  {{ one.at }}
                  @if (one.batch; as batch) {
                    · <code>{{ drawn(batch) }}</code>
                  }
                </dd>
              }
            </dl>
            <div class="workaround-foot">
              <button
                dpButton
                [attr.aria-expanded]="opened().has(one.id)"
                [attr.aria-label]="((opened().has(one.id) ? 'workarounds.less' : 'workarounds.view') | t) + ' ' + one.id"
                (click)="toggle(one.id)"
              >
                {{ (opened().has(one.id) ? 'workarounds.less' : 'workarounds.view') | t }}
              </button>
              @if (one.status === 'in-place') {
                <button
                  [dpButton]="one.looked?.state === 'ready' ? 'primary' : ''"
                  [disabled]="asking() !== undefined"
                  [attr.aria-label]="(askOf(one) | t) + ' ' + one.id"
                  (click)="ask(one.id, true)"
                >
                  {{ askOf(one) | t }}
                </button>
              } @else {
                <button
                  dpButton
                  [disabled]="asking() !== undefined"
                  [attr.aria-label]="('workarounds.looked' | t) + ' ' + one.id"
                  (click)="ask(one.id, false)"
                >
                  {{ 'workarounds.looked' | t }}
                </button>
              }
            </div>
          </li>
        } @empty {
          <li class="card">{{ 'workarounds.empty' | t }}</li>
        }
      </ul>
    } @else if (line(); as line) {
      <p class="failed" role="alert">{{ 'workarounds.wrong' | t: { line } }}</p>
    } @else if (failed()) {
      <p class="failed" role="alert">{{ 'workarounds.failed' | t }}</p>
    }
  `,
})
export class WorkaroundsPage {
  readonly path = input.required<string>();
  protected readonly drawn = drawn;
  protected readonly commandLine = commandLine;
  protected readonly all = signal<Standing[] | undefined>(undefined);
  /** The ones that can go come first, then the ones that nobody could look up. */
  protected readonly sorted = computed(() =>
    ranks.flatMap((rank) => (this.all() ?? []).filter((one) => rankOf(one) === rank)),
  );
  protected readonly counts = computed(() => {
    const count = (rank: Rank) => this.sorted().filter((one) => rankOf(one) === rank).length;
    return {
      standing: count('in-place'),
      unknown: count('unknown'),
      ready: count('ready'),
      failed: count('failed'),
    };
  });
  protected readonly hasLookups = computed(() => (this.all() ?? []).some(({ lookup }) => lookup));
  protected readonly isLooking = signal(false);
  protected readonly failed = signal(false);
  /** Where somebody wrote in it by hand. */
  protected readonly line = signal<number | undefined>(undefined);
  protected readonly opened = signal<ReadonlySet<string>>(new Set());
  protected readonly asking = signal<string | undefined>(undefined);
  protected readonly refusal = signal<PlainKey | undefined>(undefined);
  private reads = 0;
  private readonly bridge = inject(BRIDGE);
  private readonly workbench = inject(Workbench);
  private readonly translator = inject(Translator);

  constructor() {
    const path = computed(() => this.path());
    effect(() => {
      // Another project: nothing of the one before stays on screen.
      path();
      this.all.set(undefined);
      this.opened.set(new Set());
      this.refusal.set(undefined);
      this.asking.set(undefined);
      this.isLooking.set(false);
    });
    effect(() => {
      const asked = path();
      this.workbench.changesOf(asked);
      untracked(() => void this.read(asked));
    });
  }

  protected toggle(id: string): void {
    this.opened.update((opened) => {
      const next = new Set(opened);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  protected stateOf(one: Standing): PlainKey {
    const rank = rankOf(one);
    if (rank === 'ready') return 'workarounds.ready';
    if (one.status === 'to-check') return 'workarounds.to-check';
    if (rank === 'failed') return 'workarounds.no-answer';
    if (rank === 'in-place') return 'workarounds.in-place';
    return one.lookup ? 'workarounds.unchecked' : 'workarounds.registered';
  }

  protected toneOf(one: Standing): 'accent' | 'bad' | 'quiet' {
    const state = this.stateOf(one);
    if (state === 'workarounds.no-answer') return 'bad';
    return state === 'workarounds.ready' || state === 'workarounds.to-check' ? 'accent' : 'quiet';
  }

  protected askOf({ looked }: Standing): PlainKey {
    return looked?.state === 'ready' ? 'workarounds.propose' : 'workarounds.ask';
  }

  /** When it was looked up last, and what was seen: never that it is in place when nobody knows. */
  protected lastOf({ lookup, looked }: Standing): string {
    const t = this.translator;
    if (!lookup) return t.text('workarounds.by-hand');
    if (!looked) return t.text('workarounds.never');
    const said = looked.why ? t.text(whys[looked.why]) : drawn(looked.said ?? '');
    return t.text('workarounds.last.said', { at: t.date(looked.at), said });
  }

  /** Looks every one of them up again. */
  protected async look(): Promise<void> {
    const path = this.path();
    this.isLooking.set(true);
    this.refusal.set(undefined);
    const why = await this.bridge
      .lookUp(path)
      .then(refusalOf)
      .catch((): PlainKey => 'ask.broken');
    if (this.path() !== path) return;
    this.isLooking.set(false);
    if (why) this.refusal.set(why);
    await this.read(path);
  }

  /** Has the agent look whether its check holds. The mark stays until somebody has, the person too. */
  protected async ask(id: string, isToCheck: boolean): Promise<void> {
    const path = this.path();
    this.asking.set(id);
    this.refusal.set(undefined);
    const why = await this.bridge
      .checkWorkaround(path, id, isToCheck)
      .then(refusalOf)
      .catch((): PlainKey => 'ask.broken');
    if (this.path() !== path) return;
    this.asking.set(undefined);
    if (why) this.refusal.set(why);
    await this.read(path);
  }

  private async read(path: string): Promise<void> {
    const read = ++this.reads;
    const found = await this.bridge.workarounds(path).catch(() => undefined);
    if (read !== this.reads) return;
    this.all.set(Array.isArray(found) ? found : undefined);
    this.line.set(found && !Array.isArray(found) ? found.line : undefined);
    this.failed.set(!found);
  }
}
