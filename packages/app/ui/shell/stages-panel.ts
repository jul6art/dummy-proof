import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import type { Checklist, Expected, Outcome, Place } from '../../electron/api';
import { Box } from '../kit/box';
import { Button } from '../kit/button';
import { railOf, StageRail, stages } from '../kit/stage-rail';
import { Card, Chip } from '../kit/surfaces';
import type { PlainKey } from '../text/en';
import { summaryOf } from '../text/proofs';
import { T, Translator } from '../text/translator';
import { drawn } from '../text/written';
import { Gauges } from './gauges';
import { BRIDGE } from './preferences';
import { ProofSheet } from './proof-sheet';
import { refusalOf, signStage } from './requests';
import { ShowcaseCard } from './showcase-card';
import { SmallList } from './small-list';
import { Workbench } from './workbench';

/** The boxes of the delivery record have a page of their own: what they are about is not read as a list of files. */
const isOfRecord = (expects: Expected): boolean =>
  expects.type === 'delivery' ||
  (expects.type === 'signature' && expects.of?.length === 1 && expects.of[0] === '.dummy-proof/delivery');

/** The stage where the project goes online, for who wants it. */
const goLive = 6;

/** The eight stages, and the gate of one of them: each box with its proof, and the signature that goes on. */
@Component({
  selector: 'dp-stages-panel',
  imports: [Box, Button, Card, Chip, ProofSheet, ShowcaseCard, SmallList, StageRail, T],
  host: { class: 'gates' },
  template: `
    <dp-card class="eight gates-stages">
      <h2 class="overline">{{ 'project.stages' | t }}</h2>
      <dp-stage-rail class="rail-down" [current]="rail()" [shown]="picked() ?? stage()" [unsigned]="unsigned()" [asIs]="isAsIs()" (pick)="choose($event)" />
      <p class="stage-cost" [title]="'gauges.cost.about' | t">{{ cost(picked() ?? stage()) }}</p>
    </dp-card>
    <div class="gates-main">
    <dp-card class="gate">
      @if (failed()) {
        <p class="failed" role="alert">{{ 'checklist.failed' | t }}</p>
      } @else if (checklist(); as gate) {
        <div class="gate-head">
          <div class="gate-title">
            <span class="overline">{{ (gate.small ? 'small.batch' : gate.batch ? 'checklist.batch' : 'checklist.stage') | t }}</span>
            <h2>{{ title() }}</h2>
          </div>
          <div class="gate-chips">
            @if (gate.batch && isReviewed(gate) ? gate.batch : undefined; as batch) {
              <dp-chip class="gate-way">{{ (batch.work === 'in-series' ? 'checklist.way.in-series' : 'checklist.way.sub-agents') | t }}</dp-chip>
            }
            <dp-chip>
              @if (gate.boxes.length === 1) {
                {{ 'checklist.proven.one' | t: { proven: proven() } }}
              } @else {
                {{ 'checklist.proven' | t: { proven: proven(), count: gate.boxes.length } }}
              }
            </dp-chip>
          </div>
        </div>
        @if (sizeOf(gate); as size) {
          <p class="gate-size">{{ size }}</p>
        }
        @if (gate.isAtWork && gate.stage === goLive && !gate.batch && !gate.open) {
          <!-- Above the boxes: who does not want this stage finds it before they read what it asks. -->
          <div class="gate-skip">
            @if (isSkipping()) {
              <p>{{ 'online.skip.sure' | t }}</p>
              <div class="ask-acts">
                <button dpButton="primary" [disabled]="signing()" (click)="skipOnline()">{{ 'online.skip.confirm' | t }}</button>
                <button dpButton (click)="isSkipping.set(false)">{{ 'online.skip.keep' | t }}</button>
              </div>
            } @else {
              <p>{{ 'online.skip.about' | t }}</p>
              <div class="ask-acts">
                <button dpButton (click)="isSkipping.set(true)">{{ 'online.skip' | t }}</button>
              </div>
            }
          </div>
        }
        <ul class="gate-boxes">
          @for (box of boxes(); track box.id) {
            <li>
              <button
                type="button"
                class="gate-box"
                [attr.aria-expanded]="open() === box.id"
                (click)="open.set(open() === box.id ? undefined : box.id)"
              >
                <dp-box [state]="box.state" [title]="box.title" [proof]="box.text" />
              </button>
              @if (open() === box.id) {
                <dp-proof-sheet [path]="path()" [place]="gate.place" [box]="box.seen" />
                @if (isOfRecord(box.seen.expects)) {
                  <div class="ask-acts">
                    <button dpButton (click)="delivery.emit()">{{ 'delivery.open' | t }}</button>
                  </div>
                } @else if (box.seen.expects.type === 'signature') {
                  <div class="ask-acts">
                    <button dpButton (click)="read.emit({ place: gate.place, box: box.id })">
                      {{ (gate.isAtWork && box.seen.status === 'empty' ? 'sign.open' : 'sign.read') | t }}
                    </button>
                  </div>
                }
                @if (box.seen.expects.type === 'breakdown') {
                  <div class="ask-acts">
                    <button dpButton (click)="records.emit()">{{ 'records.open' | t }}</button>
                  </div>
                }
                @if (box.seen.expects.type === 'screens' && gate.isAtWork) {
                  <div class="ask-acts">
                    <button dpButton (click)="screens.emit()">{{ 'screens.open' | t }}</button>
                  </div>
                }
                @if (box.seen.expects.type === 'mockups' && box.seen.expects.holds === 'choices') {
                  <div class="ask-acts">
                    <button dpButton (click)="look.emit()">{{ 'choose.open' | t }}</button>
                  </div>
                }
              }
            </li>
          }
        </ul>
        @if (!gate.isAtWork) {
          <div class="gate-foot">
            <button dpButton (click)="choose(stage())">{{ 'checklist.back' | t }}</button>
            @if (unsigned().includes(gate.stage)) {
              <button dpButton="primary" [disabled]="signing()" (click)="signLate(gate)">
                {{ 'without.sign' | t }}
              </button>
            }
            @if (refused(); as why) {
              <p class="failed" role="alert">{{ why | t }}</p>
            }
          </div>
        } @else {
          <div class="gate-foot">
            @if (gate.isDaily && gate.stage === 4 && !gate.open) {
              <button
                dpButton="primary"
                aria-describedby="gate-why"
                [disabled]="isPreparing() || signing()"
                (click)="prepare()"
              >
                {{ 'daily.prepare' | t }}
              </button>
            } @else if (!gate.batch && !isOver() && (!gate.goesAlone || gate.isDaily)) {
              <button
                dpButton="primary"
                aria-describedby="gate-why"
                [disabled]="!gate.open || !!gate.beingRead || gate.batchesLeft > 0 || signing()"
                (click)="sign(gate)"
              >
                @if (gate.isDaily && gate.stage === 4) {
                  {{ 'daily.deliver' | t }}
                } @else if (gate.stage < 7) {
                  {{ 'stage.sign' | t: { n: gate.stage + 1 } }}
                } @else {
                  {{ 'stage.sign.last' | t }}
                }
              </button>
            }
            <div id="gate-why" class="gate-why">
              @if (refused(); as why) {
                <p class="failed" role="alert">{{ why | t }}</p>
              }
              @if (isOver()) {
                <p>{{ 'stage.over' | t }}</p>
              } @else if (isPreparing()) {
                <p role="status">{{ 'daily.preparing' | t }}</p>
              } @else if (gate.isDaily) {
                <p>{{ 'daily.none' | t }}</p>
              } @else if (gate.goesAlone && !gate.batch) {
                <p>{{ 'gate.alone' | t }}</p>
              }
              @if (gate.beingRead; as when) {
                <p role="status">{{ (gate.batch ? 'gate.read.batch' : when === 'now' ? 'gate.read' : 'gate.read.later') | t }}</p>
              }
              @if (gate.moved) {
                <p>{{ 'gate.moved' | t }}</p>
              }
              @if (gate.isDaily) {
                <!-- What is missing is for the app to run: nobody has to fill it. -->
              } @else if (missing().length === 1) {
                <p>{{ 'gate.missing.one' | t }} {{ missing()[0] }}</p>
              } @else if (missing().length > 1) {
                <p>{{ 'gate.missing' | t: { count: missing().length } }} {{ missing().join(' · ') }}</p>
              }
              @if (gate.batchesLeft === 1) {
                <p>{{ 'gate.batches.one' | t }}</p>
              } @else if (gate.batchesLeft > 1) {
                <p>{{ 'gate.batches' | t: { count: gate.batchesLeft } }}</p>
              }
              @if (gate.batchesLeft > 0 && !gate.goesAlone) {
                <div class="ask-acts">
                  <button dpButton="primary" (click)="records.emit()">{{ 'records.choose' | t }}</button>
                </div>
              }
              @if (gate.small && gate.batch; as batch) {
                @if (isDropping()) {
                  <p>{{ 'small.drop.sure' | t }}</p>
                  <div class="ask-acts">
                    <button dpButton="danger" [disabled]="signing()" (click)="drop(batch.id)">{{ 'small.drop.confirm' | t }}</button>
                    <button dpButton (click)="isDropping.set(false)">{{ 'small.drop.keep' | t }}</button>
                  </div>
                } @else {
                  <div class="ask-acts">
                    @if (!isReviewed(gate)) {
                      <button dpButton [disabled]="signing()" (click)="review(batch.id)">{{ 'small.review' | t }}</button>
                    }
                    <button dpButton (click)="isDropping.set(true)">{{ 'small.drop' | t }}</button>
                  </div>
                }
              }
              @if (gate.isDaily && isAsIs() && gate.stage === 4) {
                <p class="hint">{{ 'daily.catch-up.about' | t }}</p>
                <div class="ask-acts">
                  <button dpButton [disabled]="signing()" (click)="catchUp()">{{ 'daily.catch-up' | t }}</button>
                </div>
              }
              @if (gate.strays.length > 0) {
                <p>{{ 'gate.strays' | t }}</p>
                <ul class="gate-strays">
                  @for (file of gate.strays; track file) {
                    <li><code>{{ file }}</code></li>
                  }
                </ul>
              }
            </div>
          </div>
        }
      } @else if (checklist() === null) {
        <p>{{ 'checklist.none' | t }}</p>
      }
    </dp-card>
    <dp-small-list [path]="path()" />
    </div>
    @if ((picked() ?? stage()) > 5) {
      <dp-showcase-card [path]="path()" (read)="read.emit($event)" />
    }
  `,
})
export class StagesPanel {
  readonly path = input.required<string>();
  /** Where the project is. */
  readonly stage = input.required<number>();
  readonly isDelivered = input(false);
  /** Nobody led it through its first stages. */
  readonly isAsIs = input(false);
  /** The stages behind that nobody signed. */
  readonly unsigned = input<readonly number[]>([]);
  protected readonly rail = computed(() => railOf({ stage: this.stage(), isDelivered: this.isDelivered() }));
  /** The person wants to read what a box asks them to sign. */
  readonly read = output<{ place: Place; box: string }>();
  /** They want to see what the agent proposes. */
  readonly look = output<void>();
  /** They want the screens of the batch. */
  readonly screens = output<void>();
  /** They want the decision records. */
  readonly records = output<void>();
  /** They want the delivery record: they read it, and sign it, on its own page. */
  readonly delivery = output<void>();
  protected readonly isOfRecord = isOfRecord;
  /** Undefined while it is read, null when there is none. */
  protected readonly checklist = signal<Checklist | null | undefined>(undefined);
  protected readonly failed = signal(false);
  /** A stage behind, when the person looks at one. */
  protected readonly picked = signal<number | undefined>(undefined);
  protected readonly open = signal<string | undefined>(undefined);
  protected readonly signing = signal(false);
  /** They are about to give up the small batch at work. */
  protected readonly isDropping = signal(false);
  /** They are about to pass the go-live. */
  protected readonly isSkipping = signal(false);
  protected readonly goLive = goLive;
  protected readonly isPreparing = signal(false);
  /** Why their signature was not taken. */
  protected readonly refused = signal<PlainKey | undefined>(undefined);
  private readonly now = signal(Date.now());
  private reads = 0;
  private readonly gauges = inject(Gauges);
  private readonly translator = inject(Translator);
  private readonly bridge = inject(BRIDGE);
  private readonly workbench = inject(Workbench);

  protected readonly boxes = computed(() =>
    (this.checklist()?.boxes ?? []).map((seen) => ({
      id: seen.id,
      title: this.translator.own(seen.label),
      seen,
      ...summaryOf(seen, this.now(), this.translator),
    })),
  );
  protected readonly proven = computed(() => this.boxes().filter(({ state }) => state === 'ok').length);
  protected readonly missing = computed(() => {
    const ids = new Set(this.checklist()?.missing);
    return this.boxes().flatMap(({ id, title }) => (ids.has(id) ? [title] : []));
  });
  protected readonly isOver = computed(() => {
    const gate = this.checklist();
    return gate?.stage === 7 && gate.status === 'signed';
  });
  protected readonly title = computed(() => {
    const gate = this.checklist();
    if (!gate) return '';
    if (!gate.batch) {
      const stage = this.translator.text(stages[gate.stage] ?? 'stage.kickoff');
      return this.translator.text('project.stage', { n: gate.stage, stage });
    }
    if (gate.small) return drawn(gate.small.title);
    // Its number is said already: `0003-booking-an-appointment` is "Booking an appointment".
    const words = gate.batch.id.replace(/^\d+-/, '').replaceAll('-', ' ');
    const name = words.charAt(0).toLocaleUpperCase() + words.slice(1);
    return this.translator.text('checklist.batch.title', { position: gate.batch.position, name });
  });

  constructor() {
    const clock = setInterval(() => this.now.set(Date.now()), 30_000);
    inject(DestroyRef).onDestroy(() => clearInterval(clock));
    effect(() => {
      // Another project: what was open was of the one before.
      this.path();
      this.picked.set(undefined);
      this.open.set(undefined);
      this.isDropping.set(false);
      this.isSkipping.set(false);
      this.checklist.set(undefined);
    });
    effect(() => {
      const [path, picked] = [this.path(), this.picked()];
      this.workbench.changesOf(path);
      untracked(() => this.load(path, picked));
    });
  }

  /** Somebody else reads what it changes. Of a small one, only when it has grown, or when they asked for it. */
  protected isReviewed({ small }: Checklist): boolean {
    return !small || !!small.grown || small.isToReview;
  }

  /** Which gate is there, and why: the one of a small batch is shorter. */
  protected sizeOf({ small, isAtWork }: Checklist): string {
    if (!small || !isAtWork) return '';
    const { grown, size, past, isToReview } = small;
    const t = this.translator;
    if (grown?.dependencies.length)
      return t.text('small.grown.dependencies', { files: drawn(grown.dependencies.join(', ')) });
    if (grown) return t.text('small.grown', { files: grown.files, lines: grown.lines });
    const limits = { most: past.files, far: past.lines };
    const short = size?.files
      ? t.text('small.gate', { files: size.files, lines: size.lines, ...limits })
      : t.text('small.gate.none', limits);
    return isToReview ? `${short} ${t.text('small.to-review')}` : short;
  }

  protected review(batch: string): Promise<void> {
    return this.act((path) => this.bridge.reviewSmall(path, batch));
  }

  protected async drop(batch: string): Promise<void> {
    await this.act((path) => this.bridge.dropSmall(path, batch));
    this.isDropping.set(false);
  }

  protected async skipOnline(): Promise<void> {
    await this.act((path) => this.bridge.skipOnline(path));
    this.isSkipping.set(false);
  }

  /** The app runs the whole suite: it can take as long as the tests do. */
  protected async prepare(): Promise<void> {
    if (this.isPreparing()) return;
    this.isPreparing.set(true);
    await this.act((path) => this.bridge.prepareDelivery(path));
    this.isPreparing.set(false);
  }

  protected catchUp(): Promise<void> {
    return this.act((path) => this.bridge.catchUp(path));
  }

  private async act(act: (path: string) => Promise<Outcome>): Promise<void> {
    if (this.signing()) return;
    const path = this.path();
    this.signing.set(true);
    this.refused.set(undefined);
    const why = await act(path).then(refusalOf, (): PlainKey => 'ask.broken');
    this.signing.set(false);
    if (path !== this.path()) return;
    this.refused.set(why);
    await this.load(path, this.picked());
  }

  /** Never a zero for what the agent did not say. */
  protected cost(stage: number): string {
    const cost = this.gauges.of(this.path())?.stages[stage];
    const amount = cost === undefined ? '—' : this.translator.dollars(cost);
    return this.translator.text('gauges.cost', { n: stage, amount });
  }

  protected choose(stage: number): void {
    this.picked.set(stage === this.stage() ? undefined : stage);
    this.open.set(undefined);
    this.refused.set(undefined);
  }

  protected async sign({ print }: Checklist): Promise<void> {
    // Pressed twice at once, it is not drawn yet as a button that waits.
    if (this.signing()) return;
    const path = this.path();
    this.signing.set(true);
    this.refused.set(undefined);
    // It goes on by itself: what is written is told to the interface.
    const why = await signStage(this.bridge, path, print);
    this.signing.set(false);
    this.refused.set(why);
    await this.load(path, this.picked());
  }

  /** A stage that went on without them, as they have it in front of them. */
  protected async signLate({ stage, print }: Checklist): Promise<void> {
    if (this.signing()) return;
    const path = this.path();
    this.signing.set(true);
    const why = await this.bridge
      .signLate(path, [{ stage, print }])
      .then(refusalOf, (): PlainKey => 'stage.sign.lost');
    this.signing.set(false);
    this.refused.set(why);
    await this.load(path, this.picked());
  }

  private async load(path: string, picked: number | undefined): Promise<void> {
    const read = ++this.reads;
    const found = await this.bridge.checklist(path, picked).then(
      (checklist) => ({ checklist: checklist ?? null, failed: false }),
      () => ({ checklist: null, failed: true }),
    );
    // Asked again since, the last answer is the one to show.
    if (read !== this.reads) return;
    this.now.set(Date.now());
    this.checklist.set(found.checklist);
    this.failed.set(found.failed);
  }
}
