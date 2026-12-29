import {
  afterNextRender,
  Component,
  computed,
  type ElementRef,
  effect,
  Injector,
  inject,
  input,
  signal,
  untracked,
  viewChild,
  type WritableSignal,
} from '@angular/core';
import type {
  AwaySeen,
  Connections,
  DemoSeen,
  Meanwhile,
  Other,
  Place,
  Project,
  ReadingFor,
} from '../../electron/api';
import { Button } from '../kit/button';
import { Shut } from '../kit/shut';
import { railOf, StageRail, stages } from '../kit/stage-rail';
import { Card, Chip } from '../kit/surfaces';
import { type Tab, Tabs } from '../kit/tabs';
import { agentNames } from '../text/agents';
import { T, Translator } from '../text/translator';
import { drawn } from '../text/written';
import { AwayPage } from './away-page';
import { DefectPage } from './defect-page';
import { DeliveryPage } from './delivery-page';
import { DemoPage } from './demo-page';
import { FilesPage } from './files-page';
import { GaugesPage } from './gauges-page';
import { IdentityPanel } from './identity-panel';
import { KitPage } from './kit-page';
import { LogsPage } from './logs-page';
import { MessagePage } from './message-page';
import { MockupsPage } from './mockups-page';
import { BRIDGE } from './preferences';
import { PreviewPage } from './preview-page';
import { Previews } from './previews';
import { QuestionsPage } from './questions-page';
import { Readings } from './readings';
import { RecordsPage } from './records-page';
import { RememberPage } from './remember-page';
import { Requests } from './requests';
import { ScreensPage } from './screens-page';
import { SessionPanel } from './session-panel';
import { SignPage } from './sign-page';
import { Signature } from './signature';
import { SmallPage } from './small-page';
import { StagesPanel } from './stages-panel';
import { StrangersCard } from './strangers-card';
import { Terminals } from './terminals';
import { WaitingBanner } from './waiting-banner';
import { WaitingCard } from './waiting-card';
import { WherePanel } from './where-panel';
import { WithoutCard } from './without-card';
import { WithoutPage } from './without-page';
import { WorkaroundsPage } from './workarounds-page';
import { afterOf, Workbench } from './workbench';

/** A project on screen: its agent, where it is, and what its kickoff starts from. */
@Component({
  selector: 'dp-project-page',
  imports: [
    AwayPage,
    Button,
    Card,
    Chip,
    DefectPage,
    DeliveryPage,
    DemoPage,
    FilesPage,
    GaugesPage,
    IdentityPanel,
    KitPage,
    LogsPage,
    MessagePage,
    MockupsPage,
    PreviewPage,
    QuestionsPage,
    Readings,
    RecordsPage,
    RememberPage,
    ScreensPage,
    SessionPanel,
    Signature,
    Shut,
    SignPage,
    SmallPage,
    StageRail,
    StagesPanel,
    T,
    Tabs,
    StrangersCard,
    WaitingBanner,
    WaitingCard,
    WherePanel,
    WithoutCard,
    WithoutPage,
    WorkaroundsPage,
  ],
  host: { class: 'content' },
  template: `
    <header class="header project-head">
      <div class="project-line">
        <h1>{{ project().name }}</h1>
        @if (project().progress; as progress) {
          <dp-chip tone="text">{{ 'project.stage' | t: { n: progress.stage, stage: (stage() | t) } }}</dp-chip>
          @if (progress.isDelivered) {
            <dp-chip>{{ 'project.delivered' | t }}</dp-chip>
          }
          @if (progress.small; as small) {
            <dp-chip>{{ 'project.small' | t: { title: drawn(small.title) } }}</dp-chip>
          } @else if (progress.isIdle) {
            <dp-chip>{{ 'project.idle' | t }}</dp-chip>
          }
          @if (progress.batch; as batch) {
            <dp-chip>{{ 'project.batch' | t: { position: batch.position, count: batch.count } }}</dp-chip>
          }
          @if (demo()?.page; as page) {
            <button dpButton icon="screen" [title]="drawn(page)" (click)="show(page)">{{ 'local.see' | t }}</button>
          }
          <button
            dpButton
            class="where-button"
            [class.button-on]="isWhere()"
            icon="help"
            [attr.aria-expanded]="isWhere()"
            (click)="showWhere()"
          >
            {{ 'where.title' | t }}
          </button>
          <button
            dpButton
            class="button-icon"
            icon="away"
            [class.button-on]="!!away()?.since"
            [attr.aria-label]="(away()?.since ? 'away.back' : 'away.step') | t"
            [title]="(away()?.since ? 'away.back' : 'away.step') | t"
            (click)="away()?.since ? comeBack() : openOver(isLeaving)"
          ></button>
          @if (!workbench.own) {
            <button
              dpButton
              class="button-icon"
              icon="external"
              [attr.aria-label]="'project.detach' | t"
              [title]="'project.detach' | t"
              (click)="detach()"
            ></button>
          }
          @if (connections(); as count) {
            <details class="project-connections" (dpShut)="more.open = false" #more>
              <summary class="chip" [class.chip-ok]="count.answered === 2">
                {{ 'project.connections' | t: { count: count.answered } }}
              </summary>
              <div class="card">
                <p>{{ 'project.connections.hint' | t }}</p>
                @if (limits(); as limits) {
                  <p>{{ limits | t }}</p>
                }
              </div>
            </details>
          }
        }
      </div>
      @if (project().progress) {
        <dp-tabs [label]="'tabs.label' | t" [tabs]="tabs()" [(active)]="active" (picked)="goToTab($event)" #bar />
      }
    </header>
    <main class="main">
      @if (workbench.failure(); as failure) {
        <p class="failed" role="alert">{{ failure | t }}</p>
      }
      @if (project().progress; as progress) {
        @if (active() === 'preview') {
          <dp-preview-page
            role="tabpanel"
            [attr.aria-label]="'tabs.preview' | t"
            [path]="project().path"
            [canAnnotate]="progress.stage >= 4"
          />
        } @else if (demoNow(); as seen) {
          <dp-demo-page
            role="tabpanel"
            [attr.aria-label]="'tabs.demo' | t"
            [path]="project().path"
            [seen]="seen"
            (preview)="show($event)"
            (signedIn)="active.set('preview')"
          />
        } @else if (active() === 'files') {
          <dp-files-page
            role="tabpanel"
            [attr.aria-label]="'tabs.files' | t"
            [path]="project().path"
            (told)="goOnWriting()"
          />
        } @else if (active() === 'logs') {
          <dp-logs-page role="tabpanel" [attr.aria-label]="'tabs.logs' | t" [path]="project().path" />
        } @else if (active() === 'workarounds') {
          <dp-workarounds-page
            role="tabpanel"
            [attr.aria-label]="'tabs.workarounds' | t"
            [path]="project().path"
          />
        } @else if (isWithout()) {
          <dp-without-page
            role="tabpanel"
            [attr.aria-label]="'without.title' | t"
            [path]="project().path"
            (back)="leaveWithout()"
          />
        } @else if (isDefect()) {
          <dp-defect-page
            role="tabpanel"
            [attr.aria-label]="'tabs.session' | t"
            [path]="project().path"
            (over)="isDefect.set(false)"
          />
        } @else if (isLeaving() && away(); as seen) {
          <dp-away-page
            role="tabpanel"
            [attr.aria-label]="'away.title' | t"
            [path]="project().path"
            [name]="project().name"
            [seen]="seen"
            (over)="isLeaving.set(false)"
          />
        } @else if (workbench.isGauges()) {
          <dp-gauges-page
            role="tabpanel"
            [attr.aria-label]="'gauges.title' | t"
            [path]="project().path"
            [stage]="progress.stage"
            [answered]="connections()?.answered"
            (over)="workbench.isGauges.set(false)"
            (tune)="tune()"
          />
        } @else if (writingTo(); as other) {
          <dp-message-page
            role="tabpanel"
            [attr.aria-label]="'tabs.session' | t"
            [path]="project().path"
            [to]="other"
            (over)="leaveMessage()"
          />
        } @else if (toSign(); as one) {
          <dp-sign-page
            role="tabpanel"
            [attr.aria-label]="(active() === 'stages' ? 'tabs.stages' : 'tabs.session') | t"
            [path]="project().path"
            [place]="one.place"
            [box]="one.box"
            (back)="toSign.set(undefined)"
            (signed)="next()"
          />
        } @else if (isChoosing()) {
          <dp-mockups-page
            role="tabpanel"
            [attr.aria-label]="(active() === 'stages' ? 'tabs.stages' : 'tabs.session') | t"
            [path]="project().path"
            (back)="isChoosing.set(false)"
            (chosen)="afterChoice()"
          />
        } @else if (isReading()) {
          <dp-records-page
            role="tabpanel"
            [attr.aria-label]="(active() === 'stages' ? 'tabs.stages' : 'tabs.session') | t"
            [path]="project().path"
            (back)="isReading.set(false)"
            (over)="afterRecords()"
            (started)="watchAgent()"
          />
        } @else if (isSmall()) {
          <dp-small-page
            role="tabpanel"
            [attr.aria-label]="'tabs.session' | t"
            [path]="project().path"
            (over)="isSmall.set(false)"
            (started)="watchSmall()"
          />
        } @else if (isDelivering()) {
          <dp-delivery-page
            role="tabpanel"
            [attr.aria-label]="(active() === 'stages' ? 'tabs.stages' : 'tabs.session') | t"
            [path]="project().path"
            (back)="isDelivering.set(false)"
            (signed)="afterDelivery()"
          />
        } @else if (isLooking()) {
          <dp-screens-page
            role="tabpanel"
            [attr.aria-label]="(active() === 'stages' ? 'tabs.stages' : 'tabs.session') | t"
            [path]="project().path"
            (back)="isLooking.set(false)"
            (over)="afterLooking()"
          />
        } @else if (isRemembering()) {
          <dp-remember-page
            role="tabpanel"
            [attr.aria-label]="(active() === 'stages' ? 'tabs.stages' : 'tabs.session') | t"
            [path]="project().path"
            (over)="leaveRule()"
          />
        } @else if (active() === 'stages') {
          <dp-stages-panel
            role="tabpanel"
            [attr.aria-label]="'tabs.stages' | t"
            [path]="project().path"
            [stage]="progress.stage"
            [isDelivered]="progress.isDelivered === true"
            [isAsIs]="progress.isAsIs === true"
            [unsigned]="requests.asked().unsigned ?? []"
            (read)="toSign.set($event)"
            (look)="isChoosing.set(true)"
            (records)="isReading.set(true)"
            (screens)="isLooking.set(true)"
            (delivery)="isDelivering.set(true)"
          />
        } @else if (isAsking()) {
          <dp-questions-page
            role="tabpanel"
            [attr.aria-label]="'tabs.session' | t"
            [path]="project().path"
            (back)="isAsking.set(false)"
          />
        } @else if (isKit()) {
          <dp-kit-page
            role="tabpanel"
            [attr.aria-label]="'tabs.session' | t"
            [path]="project().path"
            (back)="leaveKit()"
          />
        } @else {
          <div class="work-page" role="tabpanel" [attr.aria-label]="'tabs.session' | t">
            @if (away()?.since; as since) {
              <dp-card class="banner">
                <span class="banner-text">
                  <strong role="status">{{ 'away.since' | t: { time: translator.time(since, now()) } }}</strong>
                </span>
                @if (away()?.hasFailed) {
                  <span class="failed" role="alert">{{ 'away.failed' | t }}</span>
                }
                <span class="banner-acts">
                  <button dpButton="primary" (click)="comeBack()">{{ 'away.back' | t }}</button>
                </span>
              </dp-card>
            }
            <!-- The panel has the same, and more. -->
            @if (!isWhere()) {
              <dp-waiting-banner [path]="project().path" (open)="isAsking.set(true)" (openChoice)="isChoosing.set(true)" (openRecords)="isReading.set(true)" (openScreens)="isLooking.set(true)" (openDelivery)="isDelivering.set(true)" (openSmall)="isSmall.set(true)" (openSigning)="toSign.set(requests.asked().toSign[0])" (openStages)="active.set('stages')" (openRule)="isRemembering.set(true)" (openAgreement)="showAgreement()" />
            }
            @if (requests.asked().closing; as closing) {
              <dp-card class="notice">
                <span class="banner-text">
                  <strong role="status">
                    {{ (closing.when === 'now' ? 'ask.closing' : 'ask.closing.later') | t: { name: drawn(closing.batch) } }}
                  </strong>
                </span>
              </dp-card>
            }
            @if (requests.asked().isLate) {
              <dp-card class="banner">
                <span class="banner-text">
                  <span class="banner-mark" aria-hidden="true"></span>
                  <strong role="status">{{ 'ask.late' | t }}</strong>
                </span>
              </dp-card>
            }
            @if (requests.asked().defect; as what) {
              <dp-card class="banner">
                <span class="banner-text">
                  <strong role="status">
                    {{ (what === 'correction' ? 'defect.waits.correction' : 'defect.waits') | t }}
                  </strong>
                </span>
                <span class="banner-acts">
                  <button dpButton (click)="isDefect.set(true)">{{ 'defect.open' | t }}</button>
                </span>
              </dp-card>
            }
            <div class="work">
              <dp-session-panel [path]="project().path" (back)="bar()?.focus()" (follow)="show($event)" [canRemember]="progress.stage > 0" [canWant]="requests.asked().canWant === true" (remember)="isRemembering.set(true)" (write)="writingTo.set($event)" />
              <aside #side class="work-side" [class.work-long]="isWhere() || progress.stage === 0">
                @if (meanwhile(); as one) {
                  <dp-card class="meanwhile">
                    <h2 class="overline">{{ 'away.meanwhile' | t }}</h2>
                    @if (one.done.length > 0) {
                      <p>{{ 'away.done' | t: { names: drawn(one.done.join(', ')) } }}</p>
                    }
                    @if (one.proven > 0) {
                      <p>{{ 'away.proven' | t: { count: one.proven } }}</p>
                    }
                    @if (one.done.length + one.proven === 0) {
                      <p>{{ 'away.nothing' | t }}</p>
                    }
                    @if (one.asked > 0) {
                      <p>{{ 'away.asked' | t: { count: one.asked } }}</p>
                    }
                  </dp-card>
                }
                @if (isWhere()) {
                  <dp-where-panel
                    [path]="project().path"
                    (openQuestions)="isAsking.set(true)"
                    (openStages)="active.set('stages')"
                    (openKit)="isKit.set(true)"
                    (openChoice)="isChoosing.set(true)"
                    (openRecords)="isReading.set(true)"
                    (openScreens)="isLooking.set(true)"
                    (openDelivery)="isDelivering.set(true)"
                    (openRule)="isRemembering.set(true)"
                    (openSmall)="isSmall.set(true)"
                  />
                }
                @if (asksFor(); as only) {
                  <dp-card>
                    @if (isOpened()) {
                      <h2 class="overline">{{ 'readings.title' | t }}</h2>
                    } @else {
                      <h2>{{ (only === 'model' ? 'readings.ask.model' : 'readings.ask.rules') | t }}</h2>
                    }
                    <p class="hint">{{ 'readings.hint' | t }}</p>
                    <dp-readings
                      [path]="project().path"
                      [only]="isOpened() ? undefined : only"
                      (opened)="isOpened.set($event)"
                    />
                  </dp-card>
                }
                <dp-strangers-card [path]="project().path" />
                <dp-waiting-card [path]="project().path" />
                @if (!isWhere() && !asksFor()) {
                  <dp-without-card [path]="project().path" (open)="isWithout.set(true)" />
                }
                @if (progress.stage === 0 && !isWhere()) {
                  <dp-identity-panel [path]="project().path" (openKit)="isKit.set(true)" />
                }
                @if (progress.stage === 1 && !isWhere()) {
                  <dp-identity-panel [path]="project().path" [isOfStack]="true" />
                }
                @if (!isWhere()) {
                  <dp-card class="eight">
                    <h2 class="overline">{{ 'project.stages' | t }}</h2>
                    <dp-stage-rail class="rail-down" [current]="railOf(progress)" [unsigned]="requests.asked().unsigned ?? []" [asIs]="progress.isAsIs === true" />
                  </dp-card>
                }
                @if (!isWhere() && !asksFor()) {
                  <dp-card>
                    <h2 class="overline">{{ 'readings.title' | t }}</h2>
                    <p class="hint">{{ 'readings.hint' | t }}</p>
                    <dp-readings [path]="project().path" />
                  </dp-card>
                }
                @if (workbench.start(); as start) {
                  <dp-card>
                    <h2>{{ 'project.brief' | t }}</h2>
                    @if (start.idea) {
                      <p class="said">{{ start.idea }}</p>
                    }
                    @if (start.brief) {
                      <p class="said">{{ start.brief }}</p>
                    }
                    @if (start.shortcut; as shortcut) {
                      <p>{{ shortcut | t }}</p>
                    }
                  </dp-card>
                }
              </aside>
            </div>
          </div>
        }
      } @else {
        <p>{{ 'projects.missing' | t }}</p>
      }
    </main>
    <footer class="footer">
      <span>{{ 'shell.promise' | t }}</span>
      <dp-signature />
    </footer>
  `,
})
export class ProjectPage {
  readonly project = input.required<Project>();
  protected readonly workbench = inject(Workbench);
  protected readonly stage = computed(() => stages[this.project().progress?.stage ?? 0] ?? 'stage.kickoff');
  protected readonly railOf = railOf;
  protected readonly active = signal('session');
  /** The person answers the agent, in the place of its terminal. */
  protected readonly isAsking = signal(false);
  /** They read what a box asks them to sign, in the place of either tab. */
  protected readonly toSign = signal<{ place: Place; box: string } | undefined>(undefined);
  /** They look at the proposals of the agent, and choose. */
  protected readonly isChoosing = signal(false);
  /** They read the decision records, and accept them. */
  protected readonly isReading = signal(false);
  /** They look at the screens of the batch, and say what is wrong. */
  protected readonly isLooking = signal(false);
  /** They read the small batch that the agent proposes, and start it. */
  protected readonly isSmall = signal(false);
  /** They have the delivery record made, and sign it. */
  protected readonly isDelivering = signal(false);
  /** They say what to keep as a rule, or read the one that the agent made of it. */
  protected readonly isRemembering = signal(false);
  /** They read what was decided without them. */
  protected readonly isWithout = signal(false);
  /** They read what the agent says of a defect of the app. */
  protected readonly isDefect = signal(false);
  /** They step away, and say how they are told. */
  protected readonly isLeaving = signal(false);
  /** Whether they are away. */
  protected readonly away = signal<AwaySeen | undefined>(undefined);
  /** What went on without them, as long as they look at where the project is. */
  protected readonly meanwhile = signal<Meanwhile | undefined>(undefined);
  /** They write to the agent of another project. */
  protected readonly writingTo = signal<Other | undefined>(undefined);
  /** They read the files the project starts with, in its place too. */
  protected readonly isKit = signal(false);
  /** The panel stays from one project to the next, until they close it. */
  protected readonly isWhere = signal(false);
  /** The pages that take the place of the tabs. */
  private readonly pages = [
    this.isAsking,
    this.isKit,
    this.isChoosing,
    this.isReading,
    this.isLooking,
    this.isSmall,
    this.isDelivering,
    this.isRemembering,
    this.isWithout,
    this.isDefect,
    this.isLeaving,
    this.workbench.isGauges,
  ];
  private readonly isElsewhere = computed(
    () => this.pages.some((is) => is()) || this.toSign() !== undefined || this.writingTo() !== undefined,
  );
  /** What they said on the launch screen that the agent takes after: it comes first, and stays there once it is chosen. */
  protected readonly asksFor = computed((): ReadingFor | undefined =>
    this.project().progress?.stage === 0 ? afterOf(this.workbench.start()) : undefined,
  );
  protected readonly isOpened = signal(false);
  private readonly requests = inject(Requests);
  private readonly injector = inject(Injector);
  protected readonly bar = viewChild<Tabs>('bar');
  private readonly side = viewChild<ElementRef<HTMLElement>>('side');
  protected readonly translator = inject(Translator);
  private readonly answered = signal<Connections | undefined>(undefined);
  /** A tab is there once it does something. */
  protected readonly tabs = computed<Tab[]>(() => [
    {
      id: 'session',
      label: this.translator.text('tabs.session'),
      icon: 'terminal',
      // It says what, and has the commands to agree to: from another tab, nobody sees it.
      ...(this.active() !== 'session' && !this.isElsewhere() && this.requests.isStopped()
        ? { mark: this.translator.text('mark.waits') }
        : {}),
    },
    { id: 'stages', label: this.translator.text('tabs.stages') },
    // Nothing runs before, and a page can be looked at all the same.
    ...((this.project().progress?.stage ?? 0) >= 4 ||
    this.preview().status !== 'empty' ||
    this.preview().wanted ||
    this.active() === 'preview'
      ? [
          {
            id: 'preview',
            label: this.translator.text('tabs.preview'),
            ...(this.preview().wanted && this.active() !== 'preview'
              ? { mark: this.translator.text('mark.page') }
              : {}),
          },
        ]
      : []),
    {
      id: 'files',
      label: this.translator.text('tabs.files'),
      ...(this.changedFiles() > 0 ? { mark: String(this.changedFiles()) } : {}),
    },
    // From the first thing that runs.
    ...(this.hasLogs() || this.active() === 'logs'
      ? [{ id: 'logs', label: this.translator.text('tabs.logs') }]
      : []),
    // There is no code to work around before.
    ...((this.project().progress?.stage ?? 0) >= 4
      ? [{ id: 'workarounds', label: this.translator.text('tabs.workarounds') }]
      : []),
    // Once the product answers. They stay on it when it stops.
    ...(this.demo()?.isUp || this.demoNow()
      ? [{ id: 'demo', label: this.translator.text('tabs.demo') }]
      : []),
  ]);
  /** How many files the batch at work has changed, or are in no commit. */
  private readonly changedFiles = signal(0);
  /** Something has run in this project. */
  private readonly hasLogs = signal(false);
  /** Where the product answers, and who goes in it, once the agent or the identity sheet has said it. */
  protected readonly demo = signal<DemoSeen | undefined>(undefined);
  protected readonly demoNow = computed(() => (this.active() === 'demo' ? this.demo() : undefined));
  private readonly previews = inject(Previews);
  private readonly preview = computed(() => this.previews.of(this.project().path));
  /** Of an agent that runs: the plugin of another one says nothing. */
  protected readonly connections = computed(() => {
    const parts = this.answered();
    if (!parts || this.terminals.of(this.project().path).state() !== 'running') return undefined;
    return { answered: Object.values(parts).filter(Boolean).length };
  });
  /** What its agent is only asked, when it is not the usual one. */
  protected readonly limits = computed(() => agentNames[this.project().agent ?? 'claude-code'].limits);
  private readonly terminals = inject(Terminals);

  /** They clicked an address in the terminal: the page opens here, when it is one. */
  protected async show(address: string): Promise<void> {
    const { path } = this.project();
    const isOne = await this.previews.open(path, address);
    if (isOne && this.project().path === path) this.active.set('preview');
  }

  /** The name of a file is in the line of the agent: the keyboard is there too. */
  protected goOnWriting(): void {
    const { path } = this.project();
    this.active.set('session');
    afterNextRender(() => this.terminals.of(path).focus(), { injector: this.injector });
  }

  /** From the head of the project, or from the column: whatever they were on, this page takes its place. */
  protected openOver(page: WritableSignal<boolean>): void {
    this.active.set('session');
    for (const one of this.pages) one.set(one === page);
    this.toSign.set(undefined);
    this.writingTo.set(undefined);
  }

  /**
   * A tab leads where it says, whatever page is over it. The questions and the starter kit are of the session: they are there
   * again when they come back to it, until they press it once more.
   */
  protected goToTab(id: string): void {
    const isSame = id === this.active();
    for (const page of this.pages)
      if (isSame || (page !== this.isAsking && page !== this.isKit)) page.set(false);
    this.toSign.set(undefined);
    this.writingTo.set(undefined);
  }

  protected tune(): void {
    this.workbench.isGauges.set(false);
    this.workbench.openSettings('costs');
  }

  /** From another page, it is the panel they want: it opens, or stays. */
  protected showWhere(): void {
    const isHere = this.active() === 'session' && !this.isElsewhere();
    this.isWhere.update((is) => !(is && isHere));
    if (!this.isWhere()) this.meanwhile.set(undefined);
    this.active.set('session');
    for (const page of this.pages) page.set(false);
    this.toSign.set(undefined);
    this.writingTo.set(undefined);
  }

  /**
   * What waits for their signature, one after the other. Once all is signed, the gate itself is left to sign, or the agent
   * goes on with what waited for them.
   */
  protected async next(): Promise<void> {
    const { path } = this.project();
    const from = this.toSign();
    await this.requests.settle(path);
    // They went elsewhere meanwhile.
    if (this.project().path !== path || this.toSign() !== from) return;
    const [one] = this.requests.asked().toSign;
    const gate = one ? undefined : await this.bridge.checklist(path).catch(() => undefined);
    if (this.project().path !== path || this.toSign() !== from) return;
    this.toSign.set(one);
    if (gate?.open) this.active.set('stages');
  }

  /** All is chosen: the images of it wait for their signature, or the agent goes on. */
  protected async afterChoice(): Promise<void> {
    const { path } = this.project();
    await this.requests.settle(path);
    if (this.project().path !== path || !this.isChoosing()) return;
    this.isChoosing.set(false);
    this.toSign.set(this.requests.asked().toSign[0]);
  }

  /** Each record is accepted: what is left of the gate is to sign. */
  protected async afterRecords(): Promise<void> {
    const { path } = this.project();
    await this.requests.settle(path);
    if (this.project().path !== path || !this.isReading()) return;
    this.isReading.set(false);
    this.active.set('stages');
  }

  /** The record is signed: what is left of the gate is to sign. */
  protected async afterDelivery(): Promise<void> {
    const { path } = this.project();
    await this.requests.settle(path);
    if (this.project().path !== path || !this.isDelivering()) return;
    this.isDelivering.set(false);
    this.active.set('stages');
  }

  /** A batch has started, or its files went back: the agent is told, and goes on. */
  protected watchAgent(): void {
    this.isReading.set(false);
    this.active.set('session');
    this.terminals.resume(this.project().path);
  }

  /** It has started: they are back where the agent makes it. */
  protected watchSmall(): void {
    this.isSmall.set(false);
    this.active.set('session');
    this.terminals.resume(this.project().path);
  }

  /** They said what they had to say of the screens: the agent is told, and goes on. */
  protected async afterLooking(): Promise<void> {
    const { path } = this.project();
    await this.requests.settle(path);
    if (this.project().path === path) this.isLooking.set(false);
  }

  /** Back to the agent, that is told what they said. */
  protected leaveRule(): void {
    this.isRemembering.set(false);
    void this.requests.read(this.project().path);
  }

  /** The project goes on in a window of its own, with its agent. */
  protected async detach(): Promise<void> {
    const { path } = this.project();
    if (await this.workbench.detach(path)) this.terminals.close(path);
  }

  /** They are back: what went on without them, and what waits for their answer. */
  protected async comeBack(): Promise<void> {
    const { path } = this.project();
    const meanwhile = await this.bridge.comeBack(path).catch(() => undefined);
    if (this.project().path !== path) return;
    this.away.update((seen) => {
      const { since: _, hasFailed, ...there } = seen ?? { channels: [], sample: { en: '', fr: '' } };
      return there;
    });
    if (!this.isWhere() || this.active() !== 'session' || this.isElsewhere()) {
      this.isWhere.set(false);
      this.showWhere();
    }
    this.meanwhile.set(meanwhile);
    this.isAsking.set((meanwhile?.asked ?? 0) > 0);
  }

  protected readonly drawn = drawn;
  protected readonly now = () => new Date().toISOString();

  /** Sent or not, they are back where the agent is. */
  protected leaveMessage(): void {
    this.writingTo.set(undefined);
    this.terminals.resume(this.project().path);
  }

  /** What a command does is beside the agent: it can be far down, or behind what else is there. */
  protected showAgreement(): void {
    this.isWhere.set(false);
    afterNextRender(
      () => {
        const cards = this.side()?.nativeElement.querySelectorAll<HTMLElement>(
          'dp-strangers-card, dp-waiting-card',
        );
        const act = [...(cards ?? [])].map((card) => card.querySelector('button')).find((button) => button);
        act?.scrollIntoView({ block: 'center' });
        act?.focus();
      },
      { injector: this.injector },
    );
  }

  /** Back to the agent, that is told what they changed. */
  protected leaveWithout(): void {
    this.isWithout.set(false);
    this.terminals.resume(this.project().path);
  }

  /** Back to the agent, that goes on. */
  protected leaveKit(): void {
    this.isKit.set(false);
    this.terminals.resume(this.project().path);
  }

  private readonly bridge = inject(BRIDGE);

  constructor() {
    const { bridge } = this;
    const path = computed(() => this.project().path);
    effect(() => {
      // A project opens on its agent.
      path();
      this.active.set('session');
      this.isAsking.set(false);
      this.isKit.set(false);
      this.isChoosing.set(false);
      this.isReading.set(false);
      this.isLooking.set(false);
      this.isSmall.set(false);
      this.isDelivering.set(false);
      this.isRemembering.set(false);
      this.isWithout.set(false);
      this.isLeaving.set(false);
      this.workbench.isGauges.set(false);
      this.away.set(undefined);
      this.meanwhile.set(undefined);
      this.toSign.set(undefined);
      this.writingTo.set(undefined);
      this.isOpened.set(false);
      this.requests.clear();
    });
    effect(() => {
      const asked = path();
      this.workbench.changesOf(asked);
      void this.requests.read(asked);
    });
    effect(() => {
      if (this.workbench.isGauges()) untracked(() => this.openOver(this.workbench.isGauges));
    });
    effect(() => {
      const asked = path();
      this.workbench.changesOf(asked);
      bridge.away(asked).then((seen) => asked === path() && this.away.set(seen), console.error);
    });
    effect(() => {
      path();
      this.hasLogs.set(false);
    });
    effect(() => {
      const asked = path();
      this.workbench.changesOf(asked);
      if (untracked(this.hasLogs)) return;
      bridge
        .logs(asked)
        .catch(() => undefined)
        .then((logs) => {
          if (asked === path() && logs?.all.length) this.hasLogs.set(true);
        });
    });
    effect(() => {
      path();
      this.changedFiles.set(0);
    });
    effect((clean) => {
      const asked = path();
      this.workbench.changesOf(asked);
      this.active();
      // An agent at work changes the project many times in a row: it is counted once it stops for an instant.
      const clock = setTimeout(() => {
        if (document.hidden) return;
        bridge
          .filesChanged(asked)
          .then((count) => asked === path() && this.changedFiles.set(count), console.error);
      }, 1_000);
      clean(() => clearTimeout(clock));
    });
    effect((clean) => {
      const asked = path();
      this.demo.set(undefined);
      let isOver = false;
      const look = () =>
        bridge
          .demo(asked)
          .catch(() => undefined)
          .then((seen) => {
            if (isOver) return;
            this.demo.set(seen);
            // The file is gone, or nobody can read it.
            if (!seen && this.active() === 'demo') this.active.set('session');
          });
      void look();
      // Nobody says when a product starts or stops.
      const clock = setInterval(() => document.hidden || void look(), 5_000);
      clean(() => {
        isOver = true;
        clearInterval(clock);
      });
    });
    // All is answered: back to the agent, who goes on.
    effect(() => {
      const { waiting, taken = [] } = this.requests.asked();
      if (waiting.length + taken.length === 0) this.isAsking.set(false);
    });
    effect(() => {
      const asked = path();
      this.workbench.changesOf(asked);
      bridge
        .connections(asked)
        .catch(() => undefined)
        .then((parts) => {
          if (asked === path()) this.answered.set(parts);
        });
    });
  }
}
