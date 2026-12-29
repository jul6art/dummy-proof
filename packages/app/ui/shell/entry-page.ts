import {
  afterNextRender,
  Component,
  computed,
  ElementRef,
  effect,
  Injector,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import type { Entering, Entry, IdentityField } from '../../electron/api';
import { Button } from '../kit/button';
import { type Choice, Choices, Field } from '../kit/inputs';
import { StageRail } from '../kit/stage-rail';
import { Card, Chip } from '../kit/surfaces';
import type { PlainKey } from '../text/en';
import { aboutOf, choicesOf, hintOf, labelOf, valueText } from '../text/identity';
import { T, Translator } from '../text/translator';
import { commandLine, drawn } from '../text/written';
import { BRIDGE } from './preferences';
import { refusalOf } from './requests';
import { Signature } from './signature';
import { type Entrance, Workbench } from './workbench';

/** What they can correct in what was read. */
type Said = Extract<IdentityField, 'name' | 'branch' | 'license' | 'documentsLanguage'>;
const said: readonly Said[] = ['name', 'branch', 'license'];

/** One page to work in a project as it is: what was read in it, what would run, where they arrive, and one signature. */
@Component({
  selector: 'dp-entry-page',
  imports: [Button, Card, Chip, Choices, Field, Signature, StageRail, T],
  host: { class: 'content' },
  template: `
    <header class="header project-head">
      <div class="project-line">
        <strong class="entry-folder">{{ folder() }}</strong>
        @if (entry(); as entry) {
          <dp-chip>{{ size(entry) }}</dp-chip>
        }
      </div>
    </header>
    <main class="main">
      <h1 class="entry-title" tabindex="-1" #heading>{{ 'entry.title' | t: { name: folder() } }}</h1>
      @if (failure(); as failure) {
        <p class="failed" role="alert">{{ failure | t }}</p>
      }
      @if (entry(); as entry) {
        <div class="entry">
          <div class="entry-side">
            <dp-card>
              <h2 class="overline">{{ 'entry.read' | t }}</h2>
              <ul class="entry-rows">
                @for (row of rows(); track row.field) {
                  <li>
                    @if (editing() === row.field) {
                      <form class="identity-form" (submit)="$event.preventDefault(); save(row.field)" (keydown.escape)="close(row.field)">
                        @if (row.options; as options) {
                          <dp-choices [label]="row.label" [options]="options" [(value)]="words" />
                        } @else {
                          <dp-field [label]="row.label" [(value)]="words" />
                        }
                        @if (hintOf(row.field); as hint) {
                          <p class="hint">{{ hint | t }}</p>
                        }
                        <div class="ask-acts">
                          <button dpButton="primary" type="submit" [disabled]="!words().trim()">{{ 'identity.save' | t }}</button>
                          <button dpButton (click)="close(row.field)">{{ 'identity.cancel' | t }}</button>
                        </div>
                      </form>
                    } @else {
                      <span class="entry-label">{{ row.label }}</span>
                      <span class="entry-value">
                        <span>{{ row.value }}</span>
                        <span class="hint">{{ row.from | t }}</span>
                      </span>
                      <button
                        dpButton
                        [attr.data-field]="row.field"
                        [attr.aria-label]="'entry.change.of' | t: { field: row.label }"
                        (click)="edit(row.field)"
                      >
                        {{ 'entry.change' | t }}
                      </button>
                    }
                  </li>
                  @if (row.field === 'license') {
                    @for (one of entry.instructions; track one.path) {
                      <li>
                        <span class="entry-label">{{ 'entry.instructions' | t }}</span>
                        <span class="entry-value">
                          <span>{{ linesOf(one) }}</span>
                          <span class="hint">{{ 'entry.instructions.about' | t }}</span>
                        </span>
                        <button
                          dpButton
                          [attr.aria-expanded]="read() === one.path"
                          [attr.aria-label]="'entry.see.of' | t: { file: one.path }"
                          (click)="read.set(read() === one.path ? undefined : one.path)"
                        >
                          {{ 'entry.see' | t }}
                        </button>
                        @if (read() === one.path) {
                          <pre class="entry-text" tabindex="0" role="region" [attr.aria-label]="one.path">{{ drawn(one.text) }}</pre>
                        }
                      </li>
                    } @empty {
                      <li>
                        <span class="entry-label">{{ 'entry.instructions' | t }}</span>
                        <span class="entry-value"><span class="hint">{{ 'entry.instructions.none' | t }}</span></span>
                      </li>
                    }
                  }
                }
              </ul>
            </dp-card>
            @if (from().words; as words) {
              <dp-card>
                <h2 class="overline">{{ 'entry.words' | t }}</h2>
                <p class="said">{{ words }}</p>
              </dp-card>
            }
            @if (from().brief; as name) {
              <p class="hint">{{ 'entry.brief' | t: { name: name } }}</p>
            }
          </div>
          <div class="entry-side">
            <dp-card>
              <h2 class="overline">{{ 'entry.runs' | t }}</h2>
              @if (isSaying()) {
                <form class="identity-form" (submit)="$event.preventDefault(); keepTests()" (keydown.escape)="isSaying.set(false)">
                  <dp-field [label]="label('testCommand')" [(value)]="command" />
                  <dp-field [label]="label('testReport')" [(value)]="report" />
                  <div class="ask-acts">
                    <button dpButton="primary" type="submit" [disabled]="!command().trim() || !report().trim()">
                      {{ 'identity.save' | t }}
                    </button>
                    <button dpButton (click)="isSaying.set(false)">{{ 'identity.cancel' | t }}</button>
                  </div>
                </form>
              } @else {
                @if (tests(); as tests) {
                  <label class="entry-consent">
                    <input type="checkbox" [checked]="agrees()" (change)="agrees.set(!agrees())" />
                    <span>
                      {{ 'entry.tests.run' | t }} <code>{{ drawn(tests.command) }}</code
                      >{{ 'entry.tests.report' | t }} <code>{{ drawn(tests.report) }}</code
                      >.
                      <span class="hint">
                        @if (tests.known; as known) {
                          {{ 'entry.tests.consent' | t: { files: known } }}
                        } @else {
                          {{ 'entry.tests.yours' | t }}
                        }
                      </span>
                    </span>
                  </label>
                } @else {
                  <p>{{ 'entry.tests.none' | t }}</p>
                }
                <button dpButton class="entry-tests" (click)="sayTests()">
                  {{ (tests() ? 'entry.change' : 'entry.tests.say') | t }}
                </button>
              }
            </dp-card>
            <dp-card class="eight">
              <h2 class="overline">{{ 'entry.arrive' | t }}</h2>
              <dp-stage-rail class="rail-down" [current]="4" asIs />
              <p class="hint">{{ 'entry.arrive.about' | t }}</p>
            </dp-card>
            <button dpButton="primary" icon="check" [disabled]="isEntering() || editing() !== undefined || isSaying()" (click)="enter()">
              {{ 'entry.sign' | t }}
            </button>
            <button dpButton (click)="workbench.leaveEntrance()">{{ 'sign.back' | t }}</button>
          </div>
        </div>
      } @else {
        <div>
          <button dpButton (click)="workbench.leaveEntrance()">{{ 'sign.back' | t }}</button>
        </div>
      }
    </main>
    <footer class="footer">
      <span>{{ 'shell.promise' | t }}</span>
      <dp-signature />
    </footer>
  `,
})
export class EntryPage {
  readonly from = input.required<Entrance>();
  protected readonly workbench = inject(Workbench);
  protected readonly drawn = drawn;
  protected readonly hintOf = hintOf;
  protected readonly entry = signal<Entry | undefined>(undefined);
  protected readonly failure = signal<PlainKey | undefined>(undefined);
  protected readonly editing = signal<Said | undefined>(undefined);
  /** What they write in the field that is open. */
  protected readonly words = signal('');
  /** What they have corrected. */
  private readonly own = signal<Partial<Record<Said, string>>>({});
  /** The instructions that they read. */
  protected readonly read = signal<string | undefined>(undefined);
  /** They say themselves how the tests run. */
  protected readonly isSaying = signal(false);
  protected readonly command = signal('');
  protected readonly report = signal('');
  private readonly ownTests = signal<{ command: string; report: string } | undefined>(undefined);
  protected readonly agrees = signal(true);
  protected readonly isEntering = signal(false);
  private readonly bridge = inject(BRIDGE);
  private readonly translator = inject(Translator);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');

  protected readonly folder = computed(
    () => this.from().path.split(/[\\/]/).findLast(Boolean) ?? this.from().path,
  );
  protected readonly rows = computed(() => {
    const entry = this.entry();
    if (!entry) return [];
    const own = this.own();
    const values: Record<Said, string | undefined> = {
      name: entry.name,
      branch: entry.branch,
      license: entry.license,
      documentsLanguage: entry.documentsLanguage,
    };
    const froms: Record<Said, PlainKey> = {
      name: entry.nameFrom === 'readme' ? 'entry.from.readme' : 'entry.from.folder',
      branch: 'entry.from.branch',
      license: 'entry.from.license',
      documentsLanguage: entry.isLanguageRead ? 'entry.from.readme' : 'entry.from.usual',
    };
    return [...said, 'documentsLanguage' as const].map((field) => {
      const value = own[field] ?? values[field];
      return {
        field,
        label: labelOf(field, this.translator),
        value:
          value === undefined
            ? this.translator.text('entry.none')
            : drawn(valueText(field, value, this.translator)),
        from:
          own[field] !== undefined
            ? ('entry.from.you' as const)
            : value === undefined
              ? ('entry.from.none' as const)
              : froms[field],
        options: choicesOf(field)?.map(
          (one): Choice => ({
            value: one,
            label: valueText(field, one, this.translator),
            about: aboutOf({ field }, one, this.translator),
          }),
        ),
      };
    });
  });
  /** `known`: what says so in the project. Of what they say themselves, nothing does. */
  protected readonly tests = computed((): { command: string; report: string; known?: string } | undefined => {
    const own = this.ownTests();
    if (own) return own;
    const read = this.entry()?.tests;
    return (
      read && { command: commandLine(read.command), report: read.report, known: drawn(read.known.join(', ')) }
    );
  });

  constructor() {
    afterNextRender(() => this.heading().nativeElement.focus());
    effect(() => {
      const { path } = this.from();
      untracked(() => void this.look(path));
    });
  }

  protected size({ files, commits }: Entry): string {
    const t = this.translator;
    return [
      files === 1 ? t.text('entry.files.one') : t.text('entry.files', { count: files }),
      commits === 1 ? t.text('entry.commits.one') : t.text('entry.commits', { count: commits }),
    ].join(' · ');
  }

  protected linesOf({ path, lines }: Entry['instructions'][number]): string {
    return lines === 1
      ? this.translator.text('entry.instructions.lines.one', { file: path })
      : this.translator.text('entry.instructions.lines', { file: path, count: lines });
  }

  protected label(field: IdentityField): string {
    return labelOf(field, this.translator);
  }

  protected edit(field: Said): void {
    this.words.set(this.own()[field] ?? this.entry()?.[field] ?? '');
    this.editing.set(field);
    this.focus('.identity-form :is(input:checked, input)');
  }

  protected close(field: Said): void {
    this.editing.set(undefined);
    this.focus(`[data-field="${field}"]`);
  }

  protected save(field: Said): void {
    const words = this.words().trim();
    if (!words) return;
    this.own.update((own) => ({ ...own, [field]: words }));
    this.close(field);
  }

  protected sayTests(): void {
    const tests = this.tests();
    this.command.set(tests?.command ?? '');
    this.report.set(tests?.report ?? '');
    this.isSaying.set(true);
    this.focus('.identity-form input');
  }

  protected keepTests(): void {
    const [command, report] = [this.command().trim(), this.report().trim()];
    if (!command || !report) return;
    this.ownTests.set({ command, report });
    this.agrees.set(true);
    this.isSaying.set(false);
    this.focus('.entry-consent input');
  }

  protected async enter(): Promise<void> {
    const entry = this.entry();
    // Pressed twice at once, it is not drawn yet as a button that waits.
    if (!entry || this.isEntering()) return;
    const from = this.from();
    const own = this.own();
    const [branch, license] = [own.branch ?? entry.branch, own.license ?? entry.license];
    const tests = this.agrees() ? this.tests() : undefined;
    const given: Entering = {
      name: own.name ?? entry.name,
      ...(branch ? { branch } : {}),
      ...(license ? { license } : {}),
      documentsLanguage: own.documentsLanguage ?? entry.documentsLanguage,
      ...(tests ? { tests: { command: tests.command, report: tests.report } } : {}),
      ...(from.words ? { words: from.words } : {}),
    };
    this.isEntering.set(true);
    this.failure.set(undefined);
    const outcome = await this.bridge.enterProject(from.path, given).catch(() => 'broken' as const);
    this.isEntering.set(false);
    if (outcome === 'kept') return this.workbench.open(from.path, undefined, from.agent);
    this.failure.set(
      outcome === 'broken' ? 'ask.broken' : outcome === 'there' ? 'entry.there' : refusalOf(outcome),
    );
  }

  private async look(path: string): Promise<void> {
    const entry = await this.bridge.entry(path).catch(() => undefined);
    if (path !== this.from().path) return;
    this.entry.set(entry);
    this.failure.set(entry ? undefined : 'entry.failed');
  }

  /** What they used is not there any more: the keyboard goes to what took its place. */
  private focus(selector: string): void {
    afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>(selector)?.focus(), {
      injector: this.injector,
    });
  }
}
