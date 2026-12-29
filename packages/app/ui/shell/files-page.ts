import { NgTemplateOutlet } from '@angular/common';
import {
  Component,
  computed,
  effect,
  Injectable,
  inject,
  input,
  output,
  signal,
  untracked,
  type WritableSignal,
} from '@angular/core';
import type { FileChanged, FileOpened, FilesSeen, Since } from '../../electron/api';
import { Button } from '../kit/button';
import { DocumentText } from '../kit/document';
import { Field } from '../kit/inputs';
import { Picker } from '../kit/picker';
import { Card } from '../kit/surfaces';
import { languageOf, type Run } from '../text/colors';
import type { PlainKey } from '../text/en';
import { T, Translator } from '../text/translator';
import { folderOf, foldersOf, found, nameOf } from '../text/tree';
import { drawn } from '../text/written';
import { CodeView, linesOfBoth, linesOfFile } from './code-view';
import { Colors } from './colors';
import { FilesTree } from './files-tree';
import { BRIDGE } from './preferences';
import { Terminals } from './terminals';

type Mode = 'change' | 'file' | 'read' | 'image';

/** Where somebody was in the files of a project. */
interface Kept {
  view: WritableSignal<'changed' | 'all' | undefined>;
  since: WritableSignal<string | undefined>;
  picked: WritableSignal<string | undefined>;
  mode: WritableSignal<Mode | undefined>;
  open: WritableSignal<ReadonlySet<string>>;
  words: WritableSignal<string>;
}

/** They go to see the agent and come back: the same file is there. */
@Injectable({ providedIn: 'root' })
export class FilesKept {
  private readonly all = new Map<string, Kept>();

  of(path: string): Kept {
    let kept = this.all.get(path);
    if (!kept) {
      kept = {
        view: signal(undefined),
        since: signal(undefined),
        picked: signal(undefined),
        mode: signal(undefined),
        open: signal(new Set()),
        words: signal(''),
      };
      this.all.set(path, kept);
    }
    return kept;
  }
}

/** The agent writes while they read: the list follows it. */
const every = 3_000;
/** Longer, it is no list that somebody reads. */
const mostListed = 500;

const modes: Record<Mode, PlainKey> = {
  change: 'files.mode.change',
  read: 'files.mode.read',
  image: 'files.mode.image',
  file: 'files.mode.file',
};

/** The files of the project: the ones that have changed and how, and all of them. They are read here, and never written. */
@Component({
  selector: 'dp-files-page',
  imports: [NgTemplateOutlet, Button, Card, CodeView, DocumentText, Field, FilesTree, Picker, T],
  host: { class: 'files' },
  template: `
    <dp-card class="files-list">
      <h2 class="unseen">{{ 'files.title' | t }}</h2>
      <div class="files-views" role="group" [attr.aria-label]="'files.view' | t">
        @for (one of views; track one.id) {
          <button
            dpButton
            [class.button-on]="one.id === view()"
            [attr.aria-pressed]="one.id === view()"
            (click)="kept().view.set(one.id)"
          >
            {{ one.label | t }}
          </button>
        }
      </div>
      @if (isFailed()) {
        <p class="failed" role="alert">{{ 'files.failed' | t }}</p>
      }
      @if (seen(); as seen) {
        @if (view() === 'changed') {
          @if (seen.choices.length === 0) {
            <p class="hint">{{ 'files.no-git' | t }}</p>
          } @else {
            <dp-picker
              [label]="'files.since' | t"
              [options]="choices()"
              [value]="seen.since ?? ''"
              (valueChange)="kept().since.set($event)"
            />
            <ul class="files-rows">
              @for (one of listed(); track one.path) {
                <li>
                  <button
                    type="button"
                    class="files-row"
                    [attr.aria-current]="one.path === picked()"
                    (click)="pick(one.path)"
                  >
                    <span class="files-name">
                      <strong>{{ drawn(nameOf(one.path)) }}</strong>
                      <span class="hint">{{ aboutOf(one) }}</span>
                    </span>
                    @if (one.added !== undefined) {
                      <span class="files-added" aria-hidden="true">+{{ one.added }}</span>
                      <span class="files-removed" aria-hidden="true">−{{ one.removed }}</span>
                      <span class="unseen">{{ 'files.lines' | t: { added: one.added, removed: one.removed ?? 0 } }}</span>
                    }
                  </button>
                </li>
              } @empty {
                <li class="hint">{{ 'files.none.changed' | t }}</li>
              }
            </ul>
            @if (seen.changed.length > listed().length) {
              <p class="hint files-more">{{ 'files.more' | t: { count: seen.changed.length - listed().length } }}</p>
            }
          }
        } @else {
          <dp-field [label]="'files.search' | t" [value]="kept().words()" (valueChange)="kept().words.set($event)" />
          @if (kept().words().trim()) {
            <ul class="files-rows">
              @for (path of results().files; track path) {
                <li>
                  <button type="button" class="files-row" [attr.aria-current]="path === picked()" (click)="pick(path)">
                    <span class="files-name">
                      <strong>{{ drawn(nameOf(path)) }}</strong>
                      <span class="hint">{{ drawn(folderOf(path)) || ('files.root' | t) }}</span>
                    </span>
                    @if (changed().has(path)) {
                      <span class="files-dot" role="img" [attr.aria-label]="'files.is-changed' | t"></span>
                    }
                  </button>
                </li>
              } @empty {
                <li class="hint">{{ 'files.none.found' | t }}</li>
              }
            </ul>
            @if (results().count > results().files.length) {
              <p class="hint files-more">{{ 'files.more' | t: { count: results().count - results().files.length } }}</p>
            }
          } @else {
            <dp-files-tree
              [label]="'files.title' | t"
              [files]="seen.all"
              [changed]="changed()"
              [picked]="picked()"
              [open]="kept().open()"
              (openChange)="kept().open.set($event)"
              (pick)="pick($event)"
            />
          }
        }
        @if (seen.isCut) {
          <p class="hint files-more">{{ 'files.cut' | t }}</p>
        }
      }
    </dp-card>
    <section class="files-read" [attr.aria-label]="picked() ? drawn(picked() ?? '') : ('files.title' | t)">
      @if (picked(); as path) {
        <header class="files-head">
          <div class="files-title">
            <h3>{{ drawn(nameOf(path)) }}</h3>
            <p class="files-path">{{ drawn(path) }}</p>
          </div>
          @if (available().length > 1) {
            <div class="files-modes" role="group" [attr.aria-label]="'files.mode' | t">
              @for (one of available(); track one) {
                <button
                  dpButton
                  [class.button-on]="one === mode()"
                  [attr.aria-pressed]="one === mode()"
                  (click)="kept().mode.set(one)"
                >
                  {{ modes[one] | t }}
                </button>
              }
            </div>
          }
          @if (canTell()) {
            <button dpButton icon="message" (click)="tellAgent(path)">{{ 'files.tell' | t }}</button>
          }
          @if (opened() && opened()?.kind !== 'none') {
            <button
              dpButton
              class="button-icon"
              icon="folder"
              [attr.aria-label]="'files.reveal' | t"
              [title]="'files.reveal' | t"
              (click)="reveal(path)"
            ></button>
          }
        </header>
        @if (isStale()) {
          <p class="files-stale" role="status">
            {{ 'files.stale' | t }}
            <button dpButton icon="reload" (click)="reread()">{{ 'files.reread' | t }}</button>
          </p>
        }
        @if (opened(); as file) {
          @switch (file.kind) {
            @case ('text') {
              @switch (mode()) {
                @case ('read') {
                  <div class="files-document" tabindex="0" role="region" [attr.aria-label]="drawn(path)">
                    <dp-document [text]="file.now ?? ''" />
                  </div>
                }
                @case ('image') {
                  <ng-container [ngTemplateOutlet]="pictures" />
                }
                @default {
                  <dp-code-view [label]="drawn(path)" [lines]="lines()" [of]="shownKey()" />
                }
              }
            }
            @case ('image') {
              <ng-container [ngTemplateOutlet]="pictures" />
            }
            @case ('keys') {
              <p>{{ 'files.keys' | t }}</p>
              <button dpButton icon="lock" (click)="shown.set(path)">{{ 'files.show' | t }}</button>
            }
            @case ('link') {
              <p>{{ 'files.link' | t: { path: drawn(file.leadsTo ?? '') } }}</p>
            }
            @case ('none') {
              <p>{{ 'files.none' | t }}</p>
            }
            @default {
              <p>{{ (file.kind === 'heavy' ? 'files.heavy' : 'files.other') | t: { size: sizeOf(file.bytes ?? 0) } }}</p>
            }
          }
        } @else if (isBroken()) {
          <p class="failed" role="alert">{{ 'files.failed' | t }}</p>
        }
      } @else if (seen()) {
        <p class="hint">{{ 'files.pick' | t }}</p>
      }
    </section>
    <ng-template #pictures>
      <div class="files-pictures">
        @for (one of images(); track one.address) {
          <figure>
            <img [src]="one.address" [alt]="drawn(picked() ?? '')" />
            @if (images().length > 1) {
              <figcaption class="hint">{{ one.label | t }}</figcaption>
            }
          </figure>
        }
      </div>
    </ng-template>
  `,
})
export class FilesPage {
  readonly path = input.required<string>();
  /** The name of a file is in the line where they write to the agent: they go on there. */
  readonly told = output<void>();
  protected readonly drawn = drawn;
  protected readonly nameOf = nameOf;
  protected readonly folderOf = folderOf;
  protected readonly modes = modes;
  protected readonly views = [
    { id: 'changed', label: 'files.changed' },
    { id: 'all', label: 'files.all' },
  ] as const;
  private readonly keeper = inject(FilesKept);
  private readonly bridge = inject(BRIDGE);
  private readonly colors = inject(Colors);
  private readonly terminals = inject(Terminals);
  private readonly translator = inject(Translator);
  protected readonly kept = computed(() => this.keeper.of(this.path()));
  protected readonly seen = signal<FilesSeen | undefined>(undefined);
  protected readonly isFailed = signal(false);
  protected readonly opened = signal<FileOpened | undefined>(undefined);
  protected readonly isBroken = signal(false);
  /** The one that is there when they come, for as long as they choose none: the ones that come after do not take its place. */
  private readonly first = signal<string | undefined>(undefined);
  /** The one that keeps keys and that they want to see, until they go to another. */
  protected readonly shown = signal<string | undefined>(undefined);
  protected readonly isStale = signal(false);
  private readonly rounds = signal(0);
  private readonly painted = signal<
    { of: FileOpened; before?: Run[][] | undefined; now?: Run[][] | undefined } | undefined
  >(undefined);

  /** Without a repository, nobody knows what has changed: all of them are there. */
  protected readonly view = computed(
    () => this.kept().view() ?? (this.seen()?.choices.length === 0 ? 'all' : 'changed'),
  );
  protected readonly picked = computed(
    () => this.kept().picked() ?? (this.view() === 'changed' ? this.first() : undefined),
  );
  protected readonly listed = computed(() => this.seen()?.changed.slice(0, mostListed) ?? []);
  protected readonly changed = computed<ReadonlySet<string>>(
    () => new Set(this.seen()?.changed.flatMap(({ path }) => [path, ...foldersOf(path)])),
  );
  protected readonly results = computed(() => found(this.seen()?.all ?? [], this.kept().words()));
  protected readonly choices = computed(() =>
    (this.seen()?.choices ?? []).map((one) => ({ value: one.key, label: this.sinceOf(one) })),
  );
  protected readonly available = computed<Mode[]>(() => {
    const file = this.opened();
    if (file?.kind !== 'text') return [];
    const isThere = file.now !== undefined;
    return [
      ...(this.isChanged(file) ? ['change' as const] : []),
      ...(isThere && /\.(md|markdown)$/i.test(file.path) ? ['read' as const] : []),
      ...(file.images ? ['image' as const] : []),
      ...(isThere ? ['file' as const] : []),
    ];
  });
  /** The one they chose, for as long as the file has it. */
  protected readonly mode = computed(() => {
    const [all, chosen] = [this.available(), this.kept().mode()];
    return chosen && all.includes(chosen) ? chosen : all[0];
  });
  protected readonly lines = computed(() => {
    const file = this.opened();
    if (!file) return [];
    const painted = this.painted();
    const colors = painted?.of === file ? painted : undefined;
    return this.mode() === 'change' ? linesOfBoth(file, colors) : linesOfFile(file.now ?? '', colors?.now);
  });
  /** The same one that is read again stays where it is. */
  protected readonly shownKey = computed(() => `${this.path()} ${this.picked()} ${this.mode()}`);
  protected readonly images = computed(() => {
    const { before, now } = this.opened()?.images ?? {};
    return [
      ...(before ? [{ address: before, label: 'files.before' as const }] : []),
      ...(now ? [{ address: now, label: 'files.now' as const }] : []),
    ];
  });
  /** A name with keys of the keyboard in it would do something there. */
  protected readonly canTell = computed(
    () => this.terminals.of(this.path()).state() === 'running' && !/\p{Cc}/u.test(this.picked() ?? ''),
  );

  constructor() {
    effect(() => {
      this.path();
      this.seen.set(undefined);
    });
    effect((clean) => {
      const [path, since] = [this.path(), this.kept().since()];
      let isOver = false;
      let isAsking = false;
      this.first.set(undefined);
      const look = async () => {
        // A long list can take more than the time between two looks.
        if (isAsking || document.hidden) return;
        isAsking = true;
        const of = untracked(this.opened);
        const seen = await this.bridge.files(path, since, untracked(this.picked)).catch(() => undefined);
        isAsking = false;
        if (isOver) return;
        this.isFailed.set(!seen);
        if (!seen) return;
        const { base, stamp, ...list } = seen;
        // The same list again draws nothing again.
        if (JSON.stringify(list) !== JSON.stringify(untracked(this.seen))) this.seen.set(list);
        if (!untracked(this.first)) this.first.set(seen.changed[0]?.path);
        const file = untracked(this.opened);
        const mode = untracked(this.mode);
        // A commit changes what it is compared with, and nothing of the file.
        const isCompared = mode !== 'file' && mode !== 'read';
        if (file && file === of && file.path === untracked(this.picked))
          this.isStale.set(stamp !== file.stamp || (isCompared && base !== file.base));
      };
      void look();
      const clock = setInterval(look, every);
      clean(() => {
        isOver = true;
        clearInterval(clock);
      });
    });
    effect(() => {
      const picked = this.picked();
      if (untracked(this.shown) !== picked) this.shown.set(undefined);
    });
    effect((clean) => {
      const [path, picked, since] = [this.path(), this.picked(), this.since()];
      const isShown = picked !== undefined && this.shown() === picked;
      this.rounds();
      if (untracked(this.opened)?.path !== picked) this.opened.set(undefined);
      this.isBroken.set(false);
      this.isStale.set(false);
      // What it is compared with is known from the list.
      if (picked === undefined || !this.isListed()) return;
      let isOver = false;
      clean(() => {
        isOver = true;
      });
      void this.bridge
        .file(path, picked, since, isShown)
        .catch(() => undefined)
        .then((file) => {
          if (isOver) return;
          this.opened.set(file);
          this.isBroken.set(!file);
          if (file?.kind === 'text') void this.paint(file);
        });
    });
  }

  private readonly since = computed(() => this.seen()?.since);
  private readonly isListed = computed(() => this.seen() !== undefined);

  private async paint(file: FileOpened): Promise<void> {
    const language = languageOf(file.path, file.now ?? file.before);
    const of = (text: string | undefined) =>
      text === undefined ? undefined : this.colors.of(text, language);
    const [before, now] = await Promise.all([of(file.before), of(file.now)]);
    if (this.opened() === file) this.painted.set({ of: file, before, now });
  }

  /** New, gone, or with other words. Without anything to compare it to, nobody knows. */
  private isChanged({ before, now, path }: FileOpened): boolean {
    if (before !== undefined) return before !== now;
    return this.seen()?.changed.some((one) => one.path === path) ?? false;
  }

  private sinceOf({ kind, batch = '', title }: Since): string {
    if (kind === 'commit') return this.translator.text('files.since.commit');
    const name = drawn(title ?? batch);
    return this.translator.text(kind === 'batch' ? 'files.since.batch' : 'files.since.closed', { name });
  }

  protected aboutOf({ path, how }: FileChanged): string {
    const t = this.translator;
    const folder = drawn(folderOf(path)) || t.text('files.root');
    return how === 'changed' ? folder : `${folder} · ${t.text(how === 'new' ? 'files.new' : 'files.gone')}`;
  }

  protected sizeOf(bytes: number): string {
    return this.translator.size(bytes);
  }

  protected pick(path: string): void {
    const { picked, open } = this.kept();
    picked.set(path);
    // In the tree, it is where it is.
    open.update((all) => new Set([...all, ...foldersOf(path)]));
  }

  protected reread(): void {
    this.rounds.update((n) => n + 1);
  }

  protected reveal(path: string): void {
    this.bridge.revealFile(this.path(), path).catch(console.error);
  }

  protected tellAgent(path: string): void {
    const terminal = this.terminals.of(this.path());
    terminal.put(`${/^[\w./@+-]+$/.test(path) ? path : JSON.stringify(path)} `);
    this.told.emit();
  }
}
