import {
  afterNextRender,
  Component,
  computed,
  ElementRef,
  Injector,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { Button } from '../kit/button';
import { Icon } from '../kit/icon';
import { Mark } from '../kit/mark';
import { stages } from '../kit/stage-rail';
import type { PlainKey } from '../text/en';
import { T } from '../text/translator';
import { Signature } from './signature';
import { Workbench } from './workbench';

const nameOf = (path: string) => path.split(/[\\/]/).findLast(Boolean) ?? path;

/** One question, one large field. Everything starts from it. */
@Component({
  selector: 'dp-launch-page',
  imports: [Button, Icon, Mark, Signature, T],
  host: { class: 'content' },
  template: `
    <main class="launch">
      <div class="launch-head">
        <dp-mark [size]="44" />
        <h1>{{ 'launch.question' | t }}</h1>
        <p>{{ 'launch.promise' | t }}</p>
      </div>
      <div class="agents">
        @if (found(); as agent) {
          <button type="button" class="agent agent-chosen" aria-pressed="true">
            <dp-icon name="terminal" [size]="22" />
            <span class="agent-text">
              <strong>Claude Code</strong>
              <span>{{ agent.version ? agent.version + ' · ' : '' }}{{ 'agent.sign-in' | t }}</span>
            </span>
            <span class="agent-check"><dp-icon name="check" [size]="12" [stroke]="4" /></span>
          </button>
        } @else {
          <div class="agent">
            <dp-icon name="terminal" [size]="22" />
            <span class="agent-text">
              <strong>Claude Code</strong>
              @if (workbench.agent()) {
                <span>{{ 'agent.missing' | t }}</span>
                <a href="https://code.claude.com/docs/en/setup" target="_blank" rel="noopener">{{
                  'agent.install' | t
                }}</a>
              } @else {
                <span>{{ 'agent.searching' | t }}</span>
              }
            </span>
          </div>
        }
        <button type="button" class="agent" disabled>
          <dp-icon name="terminal" [size]="22" />
          <span class="agent-text">
            <strong>Codex</strong>
            <span>{{ 'agent.later' | t }}</span>
          </span>
        </button>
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
            <button dpButton="primary" #adopt (click)="begin(undefined, true)">{{ 'launch.adopt' | t }}</button>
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
      @if (found()) {
        <p class="launch-line">{{ 'launch.line' | t }}</p>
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
  protected readonly idea = signal('');
  protected readonly folder = signal<string | undefined>(undefined);
  /** The folder is the copy of a project whose state is not there. */
  protected readonly isCopy = signal(false);
  /** How many files of code it has, when they have to say whether they take it on. */
  protected readonly files = signal<number | undefined>(undefined);
  /** They took it on without a word of what they want of it. */
  protected readonly isMute = signal(false);
  protected readonly brief = signal<string | undefined>(undefined);
  protected readonly found = computed(() => {
    const agent = this.workbench.agent();
    return agent?.found ? agent : undefined;
  });
  private readonly injector = inject(Injector);
  private readonly adopt = viewChild<string, ElementRef<HTMLButtonElement>>('adopt', { read: ElementRef });
  private readonly field = viewChild.required<ElementRef<HTMLTextAreaElement>>('field');

  constructor() {
    afterNextRender(() => {
      // Not under the fingers of a person who is already typing in the search.
      if (!(document.activeElement instanceof HTMLInputElement)) this.field().nativeElement.focus();
    });
  }

  protected async choose(): Promise<void> {
    const chosen = await this.workbench.chooseFolder();
    if (!chosen) return;
    // It is there already: there is nothing to start. What they have typed goes there with them.
    if (chosen.holds === 'project' && !this.idea().trim() && !this.brief())
      return this.workbench.open(chosen.path);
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

  protected async begin(shortcut?: PlainKey, adopts = false): Promise<void> {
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
    if (!folder) return;
    // The code that is there is theirs: they say what becomes of it before anything is written beside it.
    if (this.files() && !adopts) {
      afterNextRender(() => this.adopt()?.nativeElement.focus(), { injector: this.injector });
      return;
    }
    await this.workbench.open(folder, {
      idea,
      ...(brief && { brief }),
      ...(shortcut && { shortcut }),
      ...(adopts && { adopts }),
    });
  }
}
