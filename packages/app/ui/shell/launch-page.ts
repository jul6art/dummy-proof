import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  effect,
  Injector,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import type { AgentName, Chosen } from '../../electron/api';
import { Button } from '../kit/button';
import { Icon } from '../kit/icon';
import { Mark } from '../kit/mark';
import { stages } from '../kit/stage-rail';
import { agentNames } from '../text/agents';
import type { PlainKey } from '../text/en';
import { T } from '../text/translator';
import { Signature } from './signature';
import { codeReader, lasts } from './wall';
import { Workbench } from './workbench';

const ids = Object.keys(agentNames) as AgentName[];
/** As the style sheet draws it. */
const wallWidth = 18;

const nameOf = (path: string) => path.split(/[\\/]/).findLast(Boolean) ?? path;

/** One question, one large field. Everything starts from it. */
@Component({
  selector: 'dp-launch-page',
  imports: [Button, Icon, Mark, Signature, T],
  host: { class: 'content', '(keydown)': 'press($event)' },
  template: `
    <main class="launch" #page>
      <div class="launch-head">
        <dp-mark [size]="44" [class.mark-crash]="crash() === 'seen'" [style.--wall.px]="wall()" #mark />
        @if (crash() === 'seen') {
          <div class="launch-wall" aria-hidden="true"></div>
        }
        <span class="unseen" role="status">{{ crash() ? ('launch.wall' | t) : '' }}</span>
        <h1>{{ 'launch.question' | t }}</h1>
        <p>{{ (crash() === 'said' ? 'launch.wall' : 'launch.promise') | t }}</p>
      </div>
      <div class="agents">
        @for (one of agents(); track one.id) {
          @if (one.found; as agent) {
            <button
              type="button"
              class="agent"
              [class.agent-chosen]="one.id === chosen()"
              [attr.aria-pressed]="one.id === chosen()"
              (click)="picked.set(one.id)"
            >
              <dp-icon name="terminal" [size]="22" />
              <span class="agent-text">
                <strong>{{ one.name }}</strong>
                <span>{{ agent.version ? agent.version + ' · ' : '' }}{{ 'agent.sign-in' | t }}</span>
                @if (agent.tried; as tried) {
                  <span class="agent-other">{{ 'agent.other' | t: tried }}</span>
                }
              </span>
              @if (one.id === chosen()) {
                <span class="agent-check"><dp-icon name="check" [size]="12" [stroke]="4" /></span>
              }
            </button>
          } @else if (one.isOffered) {
            <div class="agent">
              <dp-icon name="terminal" [size]="22" />
              <span class="agent-text">
                <strong>{{ one.name }}</strong>
                @if (workbench.agent()) {
                  <span>{{ 'agent.missing' | t }}</span>
                  <a [href]="one.install" target="_blank" rel="noopener">{{ 'agent.install' | t }}</a>
                } @else {
                  <span>{{ 'agent.searching' | t }}</span>
                }
              </span>
            </div>
          } @else {
            <button type="button" class="agent" disabled>
              <dp-icon name="terminal" [size]="22" />
              <span class="agent-text">
                <strong>{{ one.name }}</strong>
                <span>{{ 'agent.later' | t }}</span>
              </span>
            </button>
          }
        }
      </div>
      <form class="idea ring" (submit)="$event.preventDefault(); begin()">
        <label class="unseen" for="idea">{{ 'launch.idea' | t }}</label>
        <textarea
          id="idea"
          rows="3"
          [placeholder]="'launch.idea.hint' | t"
          [value]="idea()"
          (input)="idea.set(field.value)"
          (keydown.enter)="enter($event)"
          #field
        ></textarea>
        <div class="idea-foot">
          <div class="row">
            @if (brief(); as path) {
              <button
                dpButton
                icon="cross"
                [attr.aria-label]="'launch.detach' | t: { name: nameOf(path) }"
                (click)="brief.set(undefined)"
              >
                <span class="cut">{{ nameOf(path) }}</span>
              </button>
            } @else {
              <button dpButton icon="plus" (click)="attach()">{{ 'launch.attach' | t }}</button>
            }
            <button dpButton icon="folder" [title]="folder() ?? ''" (click)="choose()">
              <span class="cut">{{ folder() ? nameOf(folder() ?? '') : ('launch.folder' | t) }}</span>
            </button>
          </div>
          <div class="idea-send">
            <span>{{ 'launch.enter' | t }}</span>
            <button type="submit" class="send" [attr.aria-label]="'launch.start' | t">
              <dp-icon name="arrow-up" [size]="20" [stroke]="2.5" />
            </button>
          </div>
        </div>
      </form>
      @if (isCopy()) {
        <p class="launch-copy" role="alert">{{ 'launch.copy' | t: { name: nameOf(folder() ?? '') } }}</p>
      }
      @if (files(); as files) {
        <section class="launch-copy" aria-labelledby="there">
          <div role="status">
            <h2 id="there">{{ 'launch.there' | t: { name: nameOf(folder() ?? ''), count: files } }}</h2>
            <p>{{ 'launch.there.what' | t }}</p>
          </div>
          <div class="row">
            <button dpButton="primary" #inside (click)="work()">{{ 'launch.work' | t }}</button>
            <button dpButton (click)="begin(undefined, true)">{{ 'launch.adopt' | t }}</button>
            <button dpButton (click)="choose()">{{ 'launch.elsewhere' | t }}</button>
          </div>
          @if (isMute()) {
            <p class="failed" role="alert">{{ 'launch.adopt.say' | t }}</p>
          }
        </section>
      }
      @if (workbench.failure(); as failure) {
        <p class="failed" role="alert">{{ failure | t }}</p>
      }
      <div class="shortcuts">
        @for (shortcut of shortcuts; track shortcut) {
          <button dpButton (click)="begin(shortcut)">{{ shortcut | t }}</button>
        }
      </div>
      @if (chosen(); as id) {
        <p class="launch-line">{{ (names[id].limits ?? 'launch.line') | t }}</p>
      }
    </main>
    <footer class="footer footer-launch">
      <ol class="steps">
        @for (stage of stages; track stage) {
          <li [class.step-current]="$first" [attr.aria-current]="$first ? 'step' : null">{{ $index }} · {{ stage | t }}</li>
        }
      </ol>
      <dp-signature />
    </footer>
  `,
})
export class LaunchPage {
  protected readonly workbench = inject(Workbench);
  protected readonly stages = stages;
  protected readonly shortcuts: readonly PlainKey[] = ['launch.model', 'launch.specs', 'launch.rules'];
  protected readonly nameOf = nameOf;
  protected readonly idea = signal(this.workbench.takeTyped());
  protected readonly folder = signal<string | undefined>(undefined);
  /** The folder is the copy of a project whose state is not there. */
  protected readonly isCopy = signal(false);
  /** How many files of code it has, when they have to say how they go in. */
  protected readonly files = signal<number | undefined>(undefined);
  /** They took it on without a word of what they want of it. */
  protected readonly isMute = signal(false);
  protected readonly brief = signal<string | undefined>(undefined);
  protected readonly agents = computed(() => {
    const seen = this.workbench.agent();
    return ids.map((id) => {
      const one = id === 'claude-code' ? seen : seen?.others?.[id];
      return {
        id,
        ...agentNames[id],
        isOffered: id === 'claude-code' || one !== undefined,
        found: one?.found ? one : undefined,
      };
    });
  });
  protected readonly names = agentNames;
  protected readonly picked = signal<AgentName | undefined>(undefined);
  /** The one that they picked, or the first that is on this computer. */
  protected readonly chosen = computed(() => this.picked() ?? this.agents().find(({ found }) => found)?.id);
  private readonly injector = inject(Injector);
  private readonly life = inject(DestroyRef);
  private readonly inside = viewChild<string, ElementRef<HTMLButtonElement>>('inside', { read: ElementRef });
  private readonly field = viewChild.required<ElementRef<HTMLTextAreaElement>>('field');

  /** The target is on its way to the wall, or a sentence says so to who wants fewer things that move. */
  protected readonly crash = signal<'seen' | 'said' | undefined>(undefined);
  /** How far the wall is from it. */
  protected readonly wall = signal(0);
  private readonly isCode = codeReader();
  private isStarting = false;
  private readonly mark = viewChild.required<string, ElementRef<HTMLElement>>('mark', { read: ElementRef });
  private readonly page = viewChild.required<ElementRef<HTMLElement>>('page');
  private back: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    this.life.onDestroy(() => clearTimeout(this.back));
    // One of the list, that they have pressed: it is chosen already.
    effect(() => {
      const folder = this.workbench.folder();
      if (!folder) return;
      this.workbench.folder.set(undefined);
      untracked(() => this.take(folder));
    });
    afterNextRender(() => {
      // Not under the fingers of a person who is already typing in the search.
      if (!(document.activeElement instanceof HTMLInputElement)) this.field().nativeElement.focus();
    });
  }

  /** The keys go where they go. Nothing happens over an idea: only the two letters of the code are taken back from the field. */
  protected press(event: KeyboardEvent): void {
    const isCode = this.isCode(event);
    if (!isCode || this.crash() || !/^b?$/i.test(this.idea())) return;
    event.preventDefault();
    this.idea.set('');
    // Pressed fast, the first letter is in the field and was not drawn from the idea yet.
    this.field().nativeElement.value = '';
    const isCalm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const [mark, page] = [this.mark(), this.page()].map((one) => one.nativeElement.getBoundingClientRect());
    this.wall.set(Math.max(0, (page?.right ?? 0) - (mark?.right ?? 0) - wallWidth));
    this.crash.set(isCalm ? 'said' : 'seen');
    this.back = setTimeout(() => this.crash.set(undefined), isCalm ? lasts.sentence : lasts.crash);
  }

  protected async choose(): Promise<void> {
    const chosen = await this.workbench.chooseFolder();
    if (!chosen) return;
    // It is there already: there is nothing to start. What they have typed goes there with them.
    if (chosen.holds === 'project' && !this.idea().trim() && !this.brief())
      return this.workbench.open(chosen.path, undefined, this.chosen());
    this.take(chosen);
  }

  private take(chosen: Chosen): void {
    this.folder.set(chosen.path);
    this.isCopy.set(chosen.holds === 'copy');
    this.files.set(chosen.holds === 'code' ? chosen.files : undefined);
    this.isMute.set(false);
  }

  protected async attach(): Promise<void> {
    this.brief.set((await this.workbench.chooseBrief()) ?? this.brief());
  }

  protected enter(event: Event): void {
    // Shift and Enter is a new line, and Enter ends a word being composed.
    if (event instanceof KeyboardEvent && (event.shiftKey || event.isComposing)) return;
    event.preventDefault();
    this.begin();
  }

  /** One page and one signature, then they are in it. Nothing is written before they sign. */
  protected work(): void {
    const [path, agent, brief] = [this.folder(), this.chosen(), this.brief()];
    if (!path || this.isStarting) return;
    this.workbench.enter({
      path,
      ...(agent && { agent }),
      ...(this.idea().trim() && { words: this.idea().trim() }),
      ...(brief && { brief: nameOf(brief) }),
    });
  }

  /** Once: pressed again while the folder is chosen or the project is made, it would start another one there. */
  protected async begin(shortcut?: PlainKey, adopts = false): Promise<void> {
    if (this.isStarting) return;
    this.isStarting = true;
    await this.start(shortcut, adopts).finally(() => {
      this.isStarting = false;
    });
  }

  private async start(shortcut: PlainKey | undefined, adopts: boolean): Promise<void> {
    const idea = this.idea();
    const brief = this.brief();
    if (!idea.trim() && !brief && !shortcut) {
      this.isMute.set(adopts);
      this.field().nativeElement.focus();
      return;
    }
    if (!this.folder()) {
      await this.choose();
      // To start again is another decision than the one they had taken.
      if (this.isCopy()) return;
    }
    const folder = this.folder();
    if (!folder || this.life.destroyed) return;
    // The code that is there is theirs: they say what becomes of it before anything is written beside it.
    if (this.files() && !adopts) {
      afterNextRender(() => this.inside()?.nativeElement.focus(), { injector: this.injector });
      return;
    }
    const start = {
      idea,
      ...(brief && { brief }),
      ...(shortcut && { shortcut }),
      ...(adopts && { adopts }),
    };
    await this.workbench.open(folder, start, this.chosen());
  }
}
