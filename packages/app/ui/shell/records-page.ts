import {
  Component,
  computed,
  type ElementRef,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import type { Board, Change, DecisionRecord, Outcome } from '../../electron/api';
import { Button } from '../kit/button';
import { DocumentText } from '../kit/document';
import { Writing } from '../kit/inputs';
import { Card, Chip } from '../kit/surfaces';
import type { PlainKey } from '../text/en';
import { T, Translator } from '../text/translator';
import { drawn } from '../text/written';
import { BRIDGE } from './preferences';
import { refusalOf } from './requests';
import { Workbench } from './workbench';

const words: Record<DecisionRecord['status'], PlainKey> = {
  proposed: 'records.proposed',
  accepted: 'records.accepted',
  done: 'records.done',
  superseded: 'records.superseded',
  refused: 'records.refused',
};

/** What stops a change of decision, for the person: the agent puts it right. */
const problems = {
  unsaid: 'change.problem.unsaid',
  number: 'change.problem.number',
  'no-record': 'change.problem.no-record',
  'no-batch': 'change.problem.no-batch',
  taken: 'change.problem.taken',
  unplaced: 'change.problem.unplaced',
  'same-record': 'change.problem.same-record',
  circle: 'change.problem.circle',
  foundation: 'change.problem.foundation',
} as const satisfies Record<Change['problems'][number]['why'], string>;

/** Longer, it is another decision. */
const longestReason = 400;

/** Every decision record of the project: the person reads them, ticks some, and accepts them. */
@Component({
  selector: 'dp-records-page',
  imports: [Button, Card, Chip, DocumentText, T, Writing],
  host: { class: 'records' },
  template: `
    <h2 class="unseen" tabindex="-1" #heading>{{ 'records.page' | t }}</h2>
    @if (board(); as board) {
      @if (opened(); as one) {
        <div class="signing">
          <section class="card signing-file" tabindex="0" [attr.aria-label]="drawn(one.title)">
            <p class="signing-name"><code>{{ drawn(one.path) }}</code></p>
            <dp-document [text]="one.text" />
          </section>
          <div class="signing-side">
            <dp-card>
              <h3>{{ 'records.name' | t: { number: one.number } }}</h3>
              <p class="records-marks">
                <dp-chip [class.chip-ok]="isOk(one)">{{ wordOf(one) | t }}</dp-chip>
                @if (one.batch) {
                  <span>{{ 'records.batch' | t: { n: placeOf(one.batch) } }}</span>
                }
              </p>
              @if (one.needs.length > 0) {
                <p>{{ 'records.after' | t: { batches: placesOf(one.needs) } }}</p>
              }
              @if (one.reason; as reason) {
                <p>{{ 'records.refused.why' | t: { reason: drawn(reason) } }}</p>
              }
              @if (one.replacedBy; as others) {
                @for (path of others; track path) {
                  <p>
                    {{ (one.status === 'superseded' ? 'records.replaced' : 'records.replaced.part') | t: { number: numberOf(path) } }}
                  </p>
                  <button dpButton (click)="open(path)">{{ 'records.see' | t: { number: numberOf(path) } }}</button>
                }
              }
              @if (change(); as change) {
                <h4>{{ 'change.does' | t }}</h4>
                <ul class="change-does">
                  @for (line of does(change); track $index) {
                    <li>{{ line }}</li>
                  }
                </ul>
                @for (path of change.brings; track path) {
                  <button dpButton (click)="open(path)">{{ 'records.see' | t: { number: numberOf(path) } }}</button>
                }
                @if (change.unnamed.length > 0) {
                  <p class="change-unnamed">{{ 'change.unnamed' | t: { batches: placesOf(change.unnamed) } }}</p>
                }
                @if (change.problems.length > 0) {
                  <p>{{ 'change.problems' | t }}</p>
                  <ul class="change-does">
                    @for (problem of change.problems; track $index) {
                      <li>{{ problemText(problem) }}</li>
                    }
                  </ul>
                } @else if (!isRefusing()) {
                  <p class="hint">{{ 'change.hint' | t }}</p>
                  <button dpButton="primary" [disabled]="accepting()" (click)="acceptChange(one, change)">
                    {{ 'records.accept.one' | t }}
                  </button>
                }
                @if (canRefuse(change)) {
                  @if (isRefusing()) {
                    <dp-writing [label]="'change.refuse.why' | t" [(value)]="reason" />
                    <p class="hint">
                      {{ (isTooLong() ? 'change.refuse.long' : 'change.refuse.hint') | t: { most: longestReason } }}
                    </p>
                    <div class="ask-acts">
                      <button
                        dpButton="primary"
                        [disabled]="accepting() || !reason().trim() || isTooLong()"
                        (click)="refuse(one, change)"
                      >
                        {{ 'change.refuse.confirm' | t }}
                      </button>
                      <button dpButton (click)="isRefusing.set(false)">{{ 'identity.cancel' | t }}</button>
                    </div>
                  } @else {
                    <button dpButton (click)="isRefusing.set(true)">{{ 'change.refuse' | t }}</button>
                  }
                }
              } @else if (board.isAtWork && one.status === 'proposed') {
                <p class="hint">{{ 'records.hint' | t }}</p>
                <button dpButton="primary" [disabled]="accepting()" (click)="accept([one])">{{ 'records.accept.one' | t }}</button>
              }
              @if (undoes(); as undone) {
                @if (isReturning()) {
                  <p>{{ 'records.return.undoes' | t: { batch: placeOf(undone.to), batches: spanOf(undone.batches) } }}</p>
                  <div class="ask-acts">
                    <button dpButton="primary" [disabled]="accepting()" (click)="returnTo(undone.to, undone.batches)">
                      {{ 'records.return.confirm' | t: { batch: placeOf(undone.to) } }}
                    </button>
                    <button dpButton (click)="isReturning.set(false)">{{ 'identity.cancel' | t }}</button>
                  </div>
                } @else {
                  <button dpButton (click)="isReturning.set(true)">{{ 'records.return' | t }}</button>
                }
              }
              @if (refusal(); as refusal) {
                <p class="failed" role="alert">{{ refusal | t }}</p>
              }
            </dp-card>
            <button dpButton (click)="open(undefined)">{{ 'records.list' | t }}</button>
          </div>
        </div>
      } @else {
        <dp-card class="records-board">
          <div class="records-head">
            <h3>{{ 'records.page' | t }}</h3>
            <dp-chip role="status">{{ 'records.count' | t: { accepted: accepted(), proposed: proposed().length } }}</dp-chip>
          </div>
          @if (board.isAtWork && toTick().length > 1) {
            <label class="records-all">
              <input type="checkbox" [checked]="isAll()" [indeterminate]="!isAll() && ticked().length > 0" (change)="tickAll()" />
              {{ 'records.tick.all' | t }}
            </label>
          }
          <ul class="records-list">
            @for (one of board.records; track one.path) {
              <li>
                @if (isToTick(one)) {
                  <input
                    type="checkbox"
                    [attr.aria-label]="'records.tick' | t: { title: drawn(one.title) }"
                    [checked]="picked().has(one.path)"
                    (click)="tick(one.path, $event)"
                  />
                } @else {
                  <span></span>
                }
                <button type="button" class="records-open" (click)="open(one.path)">
                  <code>{{ 'records.name' | t: { number: one.number } }}</code>
                  <strong [class.records-over]="one.status === 'superseded' || one.status === 'refused'">{{ drawn(one.title) }}</strong>
                </button>
                <span class="records-marks">
                  @if (one.tests === 1) {
                    <span>{{ 'records.tests.one' | t }}</span>
                  } @else if (one.tests > 1) {
                    <span>{{ 'records.tests' | t: { count: one.tests } }}</span>
                  }
                  @if (one.needs.length > 0) {
                    <span>{{ 'records.after' | t: { batches: placesOf(one.needs) } }}</span>
                  }
                  @if (one.batch) {
                    <span>{{ 'records.batch' | t: { n: placeOf(one.batch) } }}</span>
                  }
                  @if (one.replacedBy && one.status === 'superseded') {
                    <span>{{ 'records.replaced' | t: { number: numberOf(one.replacedBy[0]) } }}</span>
                  }
                  <dp-chip [class.chip-ok]="isOk(one)">{{ wordOf(one) | t }}</dp-chip>
                </span>
                @if (one.reason; as reason) {
                  <span class="hint records-reason">{{ drawn(reason) }}</span>
                }
              </li>
            } @empty {
              <li>{{ 'records.empty' | t }}</li>
            }
          </ul>
          <div class="records-foot">
            <div class="gate-why" aria-live="polite">
              @if (refusal(); as refusal) {
                <p class="failed" role="alert">{{ refusal | t }}</p>
              }
              @if (running(); as text) {
                <p>{{ text }}</p>
              } @else if (picked().size > 0) {
                <p>{{ range() }}</p>
              } @else if (canRun()) {
                <p class="hint">{{ 'records.run.hint' | t }}</p>
              } @else if (board.isAtWork && proposed().length > 0) {
                <p class="hint">{{ 'records.hint' | t }}</p>
              }
            </div>
            <button dpButton (click)="back.emit()">{{ 'sign.back' | t }}</button>
            @if (board.isAtWork && toTick().length > 0) {
              <button dpButton="primary" [disabled]="accepting() || ticked().length === 0" (click)="accept(ticked())">
                {{ acceptText() | t: { count: ticked().length } }}
              </button>
            }
            @if (board.course; as course) {
              @if (course.next.length > 0) {
                <button dpButton [disabled]="accepting()" (click)="stop()">
                  {{ (course.working ? 'records.stop' : 'records.stop.now') | t }}
                </button>
              } @else if (canRun()) {
                <button dpButton="primary" [disabled]="accepting() || isLate() || toRun().length === 0" (click)="run()">{{ runText() }}</button>
              }
            }
          </div>
        </dp-card>
      }
    } @else if (failed()) {
      <p class="failed" role="alert">{{ 'records.failed' | t }}</p>
      <div><button dpButton (click)="back.emit()">{{ 'sign.back' | t }}</button></div>
    }
  `,
})
export class RecordsPage {
  readonly path = input.required<string>();
  readonly back = output<void>();
  /** Every record is accepted: the gate may be ready. */
  readonly over = output<void>();
  /** Batches have started, or the files went back: the agent has something to do. */
  readonly started = output<void>();
  protected readonly drawn = drawn;
  protected readonly board = signal<Board | undefined>(undefined);
  protected readonly failed = signal(false);
  protected readonly accepting = signal(false);
  protected readonly refusal = signal<PlainKey | undefined>(undefined);
  protected readonly picked = signal<ReadonlySet<string>>(new Set());
  /** The ones that were ticked when the board was read. */
  private readonly readFor = signal<ReadonlySet<string> | undefined>(undefined);
  protected readonly isReturning = signal(false);
  protected readonly longestReason = longestReason;
  protected readonly isRefusing = signal(false);
  protected readonly reason = signal('');
  protected readonly isTooLong = computed(() => this.reason().trim().length > longestReason);
  private readonly shown = signal<string | undefined>(undefined);
  private lastTicked: string | undefined;
  private reads = 0;
  private lastRead: Promise<void> = Promise.resolve();
  private readonly bridge = inject(BRIDGE);
  private readonly translator = inject(Translator);
  private readonly workbench = inject(Workbench);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');

  protected readonly proposed = computed(() => this.withStatus('proposed'));
  /** The ones they can accept together. One that changes a decision is read, with what it does, and accepted alone. */
  protected readonly toTick = computed(() => {
    const changes = this.board()?.changes ?? [];
    const others = changes.flatMap(({ path, brings }) => [path, ...brings]);
    return this.proposed().filter(({ path }) => !others.includes(path));
  });
  /** What the record on screen changes. */
  protected readonly change = computed(() => this.board()?.changes.find(({ path }) => path === this.shown()));
  protected readonly accepted = computed(
    () => this.withStatus('accepted').length + this.withStatus('done').length,
  );
  /** What is ticked and that they can accept. The others are ticked to see in which order they go. */
  protected readonly ticked = computed(() => this.toTick().filter(({ path }) => this.picked().has(path)));
  protected readonly isAll = computed(() => this.ticked().length === this.toTick().length);
  protected readonly opened = computed(() => this.board()?.records.find(({ path }) => path === this.shown()));
  protected readonly acceptText = computed(() => {
    const { length } = this.ticked();
    if (length === 0) return 'records.accept.none';
    return length === 1 ? 'records.accept.ticked.one' : 'records.accept.ticked';
  });
  /** Some batches are left, and none is at work. */
  protected readonly canRun = computed(() => {
    const { course } = this.board() ?? {};
    return course !== undefined && !course.working && this.withStatus('accepted').length > 0;
  });
  /** The ones that are ticked have changed, and what the button runs has not yet. */
  protected readonly isLate = computed(() => this.readFor() !== this.picked());
  protected readonly toRun = computed(() => {
    const { range } = this.board() ?? {};
    return range && 'order' in range ? range.order : [];
  });
  protected readonly runText = computed(() => {
    const [batch, other] = this.toRun();
    if (!batch) return this.translator.text('records.run.none');
    return other
      ? this.translator.text('records.run', { batches: this.spanOf(this.toRun()) })
      : this.translator.text('records.run.one', { batch: this.placeOf(batch) });
  });
  /** What the batches do. */
  protected readonly running = computed(() => {
    const { working, next = [] } = this.board()?.course ?? {};
    const batches = this.spanOf(next);
    if (!working) return batches ? this.translator.text('records.next', { batches }) : '';
    const batch = this.placeOf(working);
    return batches
      ? this.translator.text('records.running.next', { batch, batches })
      : this.translator.text('records.running', { batch });
  });
  /** What a return to the batch on screen undoes, when they can return to it. */
  protected readonly undoes = computed(() => {
    const to = this.opened()?.batch ?? '';
    const batches = this.board()?.course?.returns[to];
    return batches && { to, batches };
  });
  /** In which order the batches they ticked go, or what they skipped. */
  protected readonly range = computed(() => {
    const { range } = this.board() ?? {};
    if (!range) return '';
    if ('order' in range) {
      if (range.order.length === 0) return '';
      return this.translator.text('records.order', { batches: this.placesOf(range.order) });
    }
    const waits = range.waits.map(({ batch, needs }) =>
      this.translator.text('records.waits', { batch: this.placeOf(batch), needs: this.placesOf(needs) }),
    );
    return waits.join(' ');
  });

  constructor() {
    effect(() => {
      // Another project: nothing of the one before stays on screen.
      this.path();
      this.board.set(undefined);
      this.picked.set(new Set());
      this.shown.set(undefined);
      this.refusal.set(undefined);
    });
    effect(() => {
      const path = this.path();
      const picked = this.picked();
      this.workbench.changesOf(path);
      untracked(() => void this.read(path, picked));
    });
    // Each view starts at its top, for the keyboard too.
    effect(() => {
      this.shown();
      this.heading().nativeElement.focus();
    });
  }

  private withStatus(status: DecisionRecord['status']): DecisionRecord[] {
    return this.board()?.records.filter((one) => one.status === status) ?? [];
  }

  protected placeOf(batch: string): number {
    return (this.board()?.batches.indexOf(batch) ?? -1) + 1;
  }

  protected placesOf(batches: string[]): string {
    return batches.map((one) => this.placeOf(one)).join(', ');
  }

  /** Batches that follow each other are said by the first one and the last one. */
  protected spanOf(batches: string[]): string {
    const places = batches.map((one) => this.placeOf(one));
    const [first = 0, last = 0] = [places[0], places.at(-1)];
    const isSpan = places.length > 2 && places.every((place, i) => place === first + i);
    return isSpan ? this.translator.text('records.to', { first, last }) : places.join(', ');
  }

  protected wordOf({ batch, status }: DecisionRecord): PlainKey {
    const { working, again = [] } = this.board()?.course ?? {};
    if (working && batch === working) return 'records.at-work';
    return batch && status === 'accepted' && again.includes(batch) ? 'records.again' : words[status];
  }

  protected isOk(one: DecisionRecord): boolean {
    return (one.status === 'accepted' || one.status === 'done') && this.wordOf(one) !== 'records.again';
  }

  protected numberOf(path = ''): string {
    return this.board()?.records.find((one) => one.path === path)?.number ?? path;
  }

  /** What a record does when they accept it, one line for each thing. The names are the ones of the agent. */
  protected does({ replaces, reopens, adds, drops, specs, brings, goesBack }: Change): string[] {
    const t = this.translator;
    const batches = (names: string[]) =>
      names.map((id) => t.text('change.batch', { n: String(this.placeOf(id)), name: id })).join(', ');
    const lines = [
      ...replaces.map(({ path, part }) =>
        part
          ? t.text('change.replaces.part', { number: this.numberOf(path), words: drawn(part) })
          : t.text('change.replaces', { number: this.numberOf(path) }),
      ),
      ...(reopens.length > 0 ? [t.text('change.reopens', { batches: batches(reopens) })] : []),
      ...(adds.length > 0 ? [t.text('change.adds', { batches: drawn(adds.join(', ')) })] : []),
      ...(drops.length > 0 ? [t.text('change.drops', { batches: batches(drops) })] : []),
      ...(specs.length > 0 ? [t.text('change.specs', { sections: drawn(specs.join(', ')) })] : []),
      ...(brings.length > 0
        ? [t.text('change.brings', { numbers: brings.map((path) => this.numberOf(path)).join(', ') })]
        : []),
      ...(goesBack ? [t.text('change.back')] : []),
    ];
    return lines.length > 0 ? lines : [t.text('change.nothing')];
  }

  protected problemText({ why, about }: Change['problems'][number]): string {
    return this.translator.text(problems[why], { about: drawn(about) });
  }

  /** A change as they read it, with the records of the batches it adds. */
  private marksOf(record: DecisionRecord, { brings }: Change): Record<string, string> {
    const others = this.board()?.records.filter(({ path }) => brings.includes(path)) ?? [];
    return Object.fromEntries([record, ...others].map(({ path, print }) => [path, print]));
  }

  /** Then the agent has something to do. */
  protected acceptChange(record: DecisionRecord, change: Change): Promise<void> {
    const marks = this.marksOf(record, change);
    return this.act((path) => this.bridge.acceptRecords(path, marks), true);
  }

  /** The status is where the refusal is written: without it, the agent has to write the record again first. */
  protected canRefuse({ problems }: Change): boolean {
    return !problems.some(({ why, about }) => why === 'unsaid' && /^statu/i.test(about));
  }

  /** The agent goes on with the decision before it. */
  protected refuse(record: DecisionRecord, change: Change): Promise<void> {
    const [marks, reason] = [this.marksOf(record, change), this.reason()];
    return this.act((path) => this.bridge.refuseChange(path, marks, reason), true);
  }

  /** To accept it, to run its batch, or to see in which order it would go. */
  protected isToTick({ path, batch, status }: DecisionRecord): boolean {
    if (this.board()?.course) return this.canRun() && Boolean(batch) && status === 'accepted';
    return Boolean(batch) || (status === 'proposed' && this.toTick().some((one) => one.path === path));
  }

  /** What the person asked of the batches. Then there is an agent to watch. */
  private async act(act: (path: string) => Promise<Outcome>, isStarted: boolean): Promise<void> {
    const path = this.path();
    this.accepting.set(true);
    this.refusal.set(undefined);
    const why = await act(path)
      .then((outcome): PlainKey | undefined =>
        outcome === 'changed' ? 'records.changed' : refusalOf(outcome),
      )
      .catch((): PlainKey => 'ask.broken');
    this.accepting.set(false);
    if (this.path() !== path) return;
    if (!why) this.picked.set(new Set());
    await this.settle(path);
    if (this.path() !== path) return;
    if (why) this.refusal.set(why);
    else if (isStarted) this.started.emit();
  }

  protected run(): Promise<void> {
    const batches = this.toRun();
    return this.act((path) => this.bridge.runBatches(path, batches), true);
  }

  protected stop(): Promise<void> {
    return this.act((path) => this.bridge.stopAfter(path), false);
  }

  /** What they confirm is what was on screen, or it is refused. */
  protected returnTo(batch: string, undone: string[]): Promise<void> {
    return this.act((path) => this.bridge.returnTo(path, batch, undone), true);
  }

  protected open(path: string | undefined): void {
    this.refusal.set(undefined);
    this.isReturning.set(false);
    this.isRefusing.set(false);
    this.reason.set('');
    this.shown.set(path);
  }

  /** With the shift key, all that is between the last one and this one goes with it. */
  protected tick(path: string, event: MouseEvent): void {
    const paths = this.board()?.records.map((one) => one.path) ?? [];
    const isTicked = !this.picked().has(path);
    const [from, to] = [paths.indexOf(this.lastTicked ?? path), paths.indexOf(path)].sort((a, b) => a - b);
    const some = event.shiftKey && from !== -1 ? paths.slice(from, (to ?? 0) + 1) : [path];
    this.lastTicked = path;
    this.picked.update((picked) => {
      const next = new Set(picked);
      for (const one of some) isTicked ? next.add(one) : next.delete(one);
      return next;
    });
  }

  protected tickAll(): void {
    const isAll = this.isAll();
    this.picked.set(new Set(isAll ? [] : this.toTick().map(({ path }) => path)));
  }

  /** What they accept is what is on screen, or it is refused. Read one by one, the next one follows. */
  protected async accept(records: DecisionRecord[]): Promise<void> {
    const path = this.path();
    this.accepting.set(true);
    this.refusal.set(undefined);
    const why = await this.bridge
      .acceptRecords(path, Object.fromEntries(records.map((one) => [one.path, one.print])))
      .then((outcome): PlainKey | undefined =>
        outcome === 'changed' ? 'records.changed' : refusalOf(outcome),
      )
      .catch((): PlainKey => 'ask.broken');
    this.accepting.set(false);
    if (this.path() !== path) return;
    const isReading = this.shown() !== undefined;
    if (!why) {
      const accepted = new Set(records.map((one) => one.path));
      this.picked.update((picked) => new Set([...picked].filter((one) => !accepted.has(one))));
    }
    await this.settle(path);
    if (this.path() !== path) return;
    if (why) this.refusal.set(why);
    else if (this.proposed().length === 0) this.over.emit();
    else if (isReading) this.open(this.proposed()[0]?.path);
  }

  /** Reads again, until nothing newer is on its way: the project says too that it has changed. */
  private async settle(path: string): Promise<void> {
    void this.read(path, this.picked());
    let last: Promise<void>;
    do {
      last = this.lastRead;
      await last;
    } while (last !== this.lastRead);
  }

  private read(path: string, picked: ReadonlySet<string>): Promise<void> {
    this.lastRead = this.readNow(path, picked);
    return this.lastRead;
  }

  private async readNow(path: string, picked: ReadonlySet<string>): Promise<void> {
    const read = ++this.reads;
    const found = await this.bridge.records(path, [...picked]).catch(() => undefined);
    if (read !== this.reads) return;
    this.board.set(found);
    this.readFor.set(picked);
    this.failed.set(!found);
  }
}
