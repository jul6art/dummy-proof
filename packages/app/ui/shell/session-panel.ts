import {
  Component,
  computed,
  DestroyRef,
  ElementRef,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import type { Other } from '../../electron/api';
import { Button } from '../kit/button';
import { Icon } from '../kit/icon';
import { agentNames } from '../text/agents';
import { T, Translator } from '../text/translator';
import { MessageCards } from './message-cards';
import { MessageSteps } from './message-steps';
import { BRIDGE } from './preferences';
import { QuickBar } from './quick-bar';
import type { Step } from './session-terminal';
import { Terminals } from './terminals';
import { WantBar } from './want-bar';
import { Workbench } from './workbench';

/** The real agent, in its terminal, for the project on screen. */
@Component({
  selector: 'dp-session-panel',
  imports: [Button, Icon, MessageCards, MessageSteps, QuickBar, T, WantBar],
  host: { class: 'session' },
  template: `
    @if (canWant()) {
      <dp-want-bar [path]="path()" />
    }
    <dp-message-cards [path]="path()" (reply)="write.emit($event)" />
    @if (project()?.isToApprove && session().state() === 'running') {
      <section class="card session-hooks" role="status">
        <h2>{{ 'hooks.title' | t: agent() }}</h2>
        <p>{{ 'hooks.why' | t: agent() }}</p>
        <p>{{ 'hooks.how' | t }}</p>
        <button dpButton="primary" [disabled]="isStarting()" (click)="approve()">{{ 'hooks.done' | t }}</button>
      </section>
    }
    <div class="session-screen ring" #frame></div>
    @if (session().state() === 'running') {
      <dp-quick-bar [path]="path()" [canRemember]="canRemember()" (remember)="remember.emit()" (write)="write.emit($event)" />
    }
    <div class="session-foot">
      @switch (session().state()) {
        @case ('running') {
          <span class="session-hint">
            {{ (session().conversation.isOpen() ? 'session.message.back' : 'session.leave') | t }}
          </span>
          <dp-message-steps [session]="session()" [agent]="agent()" />
        }
        @case ('ended') {
          <span role="status">{{ 'session.ended' | t }}</span>
          <button dpButton="primary" (click)="start('resume')" #first>{{ 'session.resume' | t }}</button>
          <button dpButton (click)="start('new')">{{ 'session.new' | t }}</button>
        }
        @case ('missing') {
          <span role="status">{{ agent().name }} · {{ 'agent.missing' | t }}</span>
          <a [href]="agent().install" target="_blank" rel="noopener">{{ 'agent.install' | t }}</a>
          <button dpButton (click)="start('open')" #first>{{ 'session.retry' | t }}</button>
        }
        @case ('failed') {
          <span class="failed" role="alert">{{ 'session.failed' | t }}</span>
          <button dpButton (click)="start('open')" #first>{{ 'session.retry' | t }}</button>
        }
        @default {
          <span role="status">{{ 'session.starting' | t }}</span>
        }
      }
      @if (session().state() === 'running' || session().state() === 'ended') {
        @if (searching()) {
          <label class="search ring session-search">
            <dp-icon name="search" />
            <span class="unseen">{{ 'session.search.field' | t }}</span>
            <input
              type="search"
              [placeholder]="'session.search.field' | t"
              (input)="find('here')"
              (keydown.enter)="find('next')"
              (keydown.shift.enter)="find('previous')"
              (keydown.escape)="close()"
              #words
            />
            <span role="status">
              @if (result(); as result) {
                {{ 'session.search.place' | t: { position: result.position, count: result.count } }}
              }
            </span>
          </label>
        } @else {
          <button
            dpButton
            icon="search"
            class="session-search"
            [attr.title]="
              session().isWhole() ? ('session.search.own' | t: { name: agent().name, keys: agent().search.names }) : null
            "
            (click)="search()"
          >
            {{ 'session.search' | t }}
          </button>
        }
      }
    </div>
  `,
})
export class SessionPanel {
  readonly path = input.required<string>();
  /** The person leaves the terminal for what is before it. */
  readonly back = output<void>();
  /** Nothing is at work: they are asked what should change. */
  readonly canWant = input(false);
  readonly canRemember = input(false);
  /** They want something kept as a rule. */
  readonly remember = output<void>();
  readonly write = output<Other>();
  /** They clicked the address of a page. */
  readonly follow = output<string>();
  private readonly bridge = inject(BRIDGE);
  private readonly workbench = inject(Workbench);
  protected readonly project = computed(() =>
    this.workbench.projects()?.find(({ path }) => path === this.path()),
  );
  /** The one that works on this project. */
  protected readonly agent = computed(() => {
    const { name, install, search, messages } = agentNames[this.project()?.agent ?? 'claude-code'];
    return { agent: name, name, install, search, ...(messages ? { messages } : {}) };
  });
  protected readonly session = computed(() => this.terminals.of(this.path()));
  protected readonly isStarting = signal(false);
  protected readonly searching = signal(false);
  protected readonly result = signal<{ position: number; count: number } | undefined>(undefined);
  private readonly words = viewChild<ElementRef<HTMLInputElement>>('words');
  private readonly terminals = inject(Terminals);
  private readonly translator = inject(Translator);
  private readonly frame = viewChild.required<ElementRef<HTMLElement>>('frame');
  private readonly bar = viewChild(QuickBar);
  private readonly first = viewChild<string, ElementRef<HTMLElement>>('first', { read: ElementRef });

  constructor() {
    const watcher = new ResizeObserver(() => this.session().fit());
    inject(DestroyRef).onDestroy(() => watcher.disconnect());
    effect(() => {
      const session = this.session();
      const frame = this.frame().nativeElement;
      watcher.observe(frame);
      session.leave = (back) => {
        if (back) this.back.emit();
        else (this.bar() ?? this.first()?.nativeElement)?.focus();
      };
      session.search = () => this.search();
      session.follow = (address) => this.follow.emit(address);
      // What was searched in another project says nothing here.
      this.searching.set(false);
      this.result.set(undefined);
      untracked(() => void this.focusOnce(session.show(frame)));
    });
    effect(() => {
      // Apart from the effect above: the project is read again and again, and the person can be writing elsewhere.
      this.session().conversation.keys = this.agent().messages;
    });
    effect(() => this.words()?.nativeElement.focus());
    effect(() => {
      // Named again once it is on screen, and in the other language.
      this.session().state();
      this.session().name(this.translator.text('session.keys'));
    });
  }

  /** In what is here, or by the search of the agent when it alone has the conversation. */
  protected search(): void {
    const session = this.session();
    if (!session.isWhole()) {
      this.searching.set(true);
      return;
    }
    session.focus();
    session.press(this.agent().search.keys).catch(console.error);
  }

  protected find(step: Step): void {
    const words = this.words()?.nativeElement.value ?? '';
    this.result.set(words ? this.session().find(words, step) : undefined);
  }

  protected close(): void {
    this.searching.set(false);
    this.result.set(undefined);
    this.session().clear();
    this.session().focus();
  }

  /** Their word that they did it in the agent: nobody here can do it for them. */
  protected async approve(): Promise<void> {
    this.isStarting.set(true);
    await this.focusOnce(this.bridge.approveHooks(this.path()).catch(console.error));
    this.isStarting.set(false);
  }

  protected async start(how: 'open' | 'resume' | 'new'): Promise<void> {
    await this.focusOnce(this.session().start(how));
  }

  /**
   * The keyboard goes to the agent once this is done. The person can have gone on to a field meanwhile, on a slow computer:
   * what they type there is not for the agent.
   */
  private async focusOnce(ready: Promise<unknown>): Promise<void> {
    const at = document.activeElement;
    await ready;
    const now = document.activeElement;
    // The button that they pressed can have gone with what it asked.
    if (now === at || now === document.body) this.session().focus();
  }
}
