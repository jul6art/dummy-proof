import {
  Component,
  computed,
  type ElementRef,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import type { PreviewAct, ReportSeen, Room } from '../../electron/api';
import { Button } from '../kit/button';
import { T } from '../text/translator';
import { drawn } from '../text/written';
import { AnnotatePage } from './annotate-page';
import { Annotations, mostPages } from './annotations';
import { BRIDGE } from './preferences';
import { Previews } from './previews';
import { ReportsPage } from './reports-page';
import { Workbench } from './workbench';

/** Inside its frame: the page is drawn over the window, and not in it. */
function roomOf(frame: HTMLElement): Room {
  const { left, top } = frame.getBoundingClientRect();
  const { clientLeft, clientTop, clientWidth: width, clientHeight: height } = frame;
  return { x: left + clientLeft, y: top + clientTop, width, height };
}

/** A page, in the width of a computer and of a phone. The main process draws both where this page leaves them room. */
@Component({
  selector: 'dp-preview-page',
  imports: [AnnotatePage, Button, ReportsPage, T],
  host: { class: 'card preview' },
  template: `
    @if (taken().isOpen) {
      <dp-annotate-page [path]="path()" (sent)="isSent.set(true)" />
    } @else if (isReading() && reports().length) {
      <dp-reports-page [path]="path()" [reports]="reports()" (over)="isReading.set(false)" />
    } @else {
    <form class="preview-bar" (submit)="open($event)">
      <button
        dpButton
        icon="arrow-left"
        class="button-icon"
        [attr.aria-label]="'preview.back' | t"
        [title]="'preview.back' | t"
        [disabled]="!seen().canGoBack"
        (click)="act('back')"
      ></button>
      <button
        dpButton
        icon="reload"
        class="button-icon"
        [attr.aria-label]="'preview.reload' | t"
        [title]="'preview.reload' | t"
        [disabled]="!seen().address"
        (click)="act('reload')"
      ></button>
      <label class="unseen" for="preview-address">{{ 'preview.address' | t }}</label>
      <input
        id="preview-address"
        class="field-input"
        type="text"
        inputmode="url"
        autocomplete="off"
        spellcheck="false"
        [placeholder]="'preview.address.hint' | t"
        [value]="typed() ?? seen().address"
        (input)="typed.set(box.value)"
        #box
      />
      <button
        dpButton
        icon="copy"
        class="button-icon"
        [attr.aria-label]="'preview.copy' | t"
        [title]="'preview.copy' | t"
        [disabled]="!seen().address"
        (click)="act('copy')"
      ></button>
      <button
        dpButton
        icon="external"
        class="button-icon"
        [attr.aria-label]="'preview.outside' | t"
        [title]="'preview.outside' | t"
        [disabled]="!seen().address"
        (click)="act('outside')"
      ></button>
      @if (canAnnotate()) {
        <button dpButton icon="pin" [disabled]="!canTake()" (click)="take()">{{ 'annotate.take' | t }}</button>
        @if (taken().pages.length) {
          <button dpButton (click)="annotations.change(path(), { isOpen: true })">
            {{ 'annotate.back' | t: { count: taken().pins.length } }}
          </button>
        }
        @if (reports().length) {
          <button dpButton (click)="isReading.set(true)">{{ 'reports.open' | t: { count: reports().length } }}</button>
        }
      }
    </form>
    @if (seen().allowed.length) {
      <div class="preview-allowed">
        <button
          type="button"
          class="preview-allowed-line"
          aria-controls="preview-allowed"
          [attr.aria-expanded]="isListed()"
          (click)="isListed.set(!isListed())"
          #line
        >
          {{ 'preview.allowed' | t: { count: seen().allowed.length } }}
          <span class="picker-mark" aria-hidden="true">{{ isListed() ? '▴' : '▾' }}</span>
        </button>
        @if (isListed()) {
          <div id="preview-allowed">
            <p class="hint">{{ 'preview.allowed.hint' | t }}</p>
            <ul>
              @for (site of seen().allowed; track site) {
                <li>
                  <span>{{ drawn(site) }}</span>
                  <button
                    dpButton
                    [attr.aria-label]="'preview.take-back.site' | t: { site: drawn(site) }"
                    (click)="takeBack(site)"
                  >
                    {{ 'preview.take-back' | t }}
                  </button>
                </li>
              }
            </ul>
          </div>
        }
      </div>
    }
    @if (hasKept()) {
      <p class="failed" role="alert">{{ 'preview.take-back.failed' | t }}</p>
    }
    @if (seen().wanted; as wanted) {
      <div class="preview-sites" role="status">
        <p>{{ 'preview.wanted' | t: { address: drawn(wanted) } }}</p>
        <button dpButton="primary" (click)="act('see')">{{ 'preview.see' | t }}</button>
        <button dpButton (click)="act('skip')">{{ 'preview.leave' | t }}</button>
      </div>
    }
    @if (isSent()) {
      <p role="status">{{ 'annotate.sent' | t }}</p>
    }
    @if (isUntaken()) {
      <p class="failed" role="alert">{{ 'annotate.failed' | t }}</p>
    }
    @if (isWrong()) {
      <p class="failed" role="alert">{{ 'preview.wrong' | t }}</p>
    }
    @switch (seen().status) {
      @case ('empty') {
        <p class="hint">{{ 'preview.empty' | t }}</p>
      }
      @case ('asks') {
        <div class="preview-say" role="status">
          <p>{{ 'preview.asks' | t: { site: seen().sites[0] ?? '' } }}</p>
          <p class="hint">{{ 'preview.asks.hint' | t }}</p>
          @if (seen().isStrange) {
            <p class="hint">{{ 'preview.strange' | t }}</p>
          }
          <p class="preview-acts">
            <button dpButton="primary" (click)="allow(seen().sites[0] ?? '')">{{ 'preview.allow' | t }}</button>
            <button dpButton (click)="act('leave')">{{ 'preview.leave' | t }}</button>
            <button dpButton icon="external" (click)="act('outside')">{{ 'preview.outside' | t }}</button>
          </p>
        </div>
      }
      @case ('refused') {
        <div class="preview-say" role="status">
          <p>{{ 'preview.refused' | t }}</p>
          <p class="preview-acts">
            <button dpButton="primary" icon="external" (click)="act('outside')">{{ 'preview.outside' | t }}</button>
          </p>
        </div>
      }
      @case ('failed') {
        <div class="preview-say" role="status">
          <p>{{ 'preview.failed' | t }}</p>
          <p class="preview-acts">
            <button dpButton icon="reload" (click)="act('reload')">{{ 'preview.reload' | t }}</button>
          </p>
        </div>
      }
      @default {
        @if (seen().sites.length) {
          <div class="preview-sites" role="status">
            <p>{{ 'preview.sites' | t }}</p>
            @if (seen().isStrange) {
              <p class="hint">{{ 'preview.strange' | t }}</p>
            }
            @for (site of seen().sites; track site) {
              <button dpButton (click)="allow(site)">{{ 'preview.allow.site' | t: { site } }}</button>
            }
          </div>
        }
        <div class="preview-widths" [attr.aria-busy]="seen().status === 'loading'">
          <section>
            <h2 class="overline">{{ 'preview.desktop' | t }}</h2>
            <div
              class="preview-room"
              role="group"
              tabindex="0"
              [attr.aria-label]="'preview.desktop.keys' | t"
              (keydown.enter)="act('desktop')"
              #desktop
            ></div>
          </section>
          <section>
            <h2 class="overline">{{ 'preview.phone' | t }}</h2>
            <div
              class="preview-room"
              role="group"
              tabindex="0"
              [attr.aria-label]="'preview.phone.keys' | t"
              (keydown.enter)="act('phone')"
              #phone
            ></div>
          </section>
        </div>
      }
    }
    }
  `,
})
export class PreviewPage {
  readonly path = input.required<string>();
  protected readonly drawn = drawn;
  /** There is a product to correct: before the development, there is none. */
  readonly canAnnotate = input(false);
  private readonly bridge = inject(BRIDGE);
  private readonly previews = inject(Previews);
  protected readonly seen = computed(() => this.previews.of(this.path()));
  /** What they are writing in the place of the address. */
  protected readonly typed = signal<string | undefined>(undefined);
  protected readonly isWrong = signal(false);
  protected readonly annotations = inject(Annotations);
  protected readonly taken = computed(() => this.annotations.of(this.path()));
  protected readonly canTake = computed(
    () => this.seen().status === 'shown' && this.taken().pages.length < mostPages && !this.isTaking(),
  );
  /** What they sent before, and whether they are reading it. */
  protected readonly reports = signal<readonly ReportSeen[]>([]);
  protected readonly isReading = signal(false);
  private readonly workbench = inject(Workbench);
  /** The report was written, or the page could not be taken: said until they go on. */
  protected readonly isSent = signal(false);
  protected readonly isUntaken = signal(false);
  private readonly isTaking = signal(false);
  /** The sites that they said yes to are on screen. */
  protected readonly isListed = signal(false);
  /** A site is still allowed, though they took it back. */
  protected readonly hasKept = signal(false);
  private readonly line = viewChild<ElementRef<HTMLElement>>('line');
  private readonly box = viewChild<ElementRef<HTMLElement>>('box');
  private readonly desktop = viewChild<ElementRef<HTMLElement>>('desktop');
  private readonly phone = viewChild<ElementRef<HTMLElement>>('phone');

  constructor() {
    const address = computed(() => this.seen().address);
    const wanted = computed(() => this.seen().wanted);
    effect(() => {
      void this.previews.read(this.path());
      this.isListed.set(false);
      this.hasKept.set(false);
      this.isReading.set(false);
      this.reports.set([]);
    });
    effect(() => {
      const path = this.path();
      this.workbench.changesOf(path);
      if (!this.canAnnotate()) return;
      this.bridge.reports(path).then((reports) => {
        if (this.path() === path) this.reports.set(reports);
      }, console.error);
    });
    effect(() => {
      // They are here: the page of their own product needs nothing more, when no other one is there.
      if (wanted()) this.bridge.actOnPreview(this.path(), 'look').catch(console.error);
    });
    effect(() => {
      // The page went elsewhere.
      address();
      this.typed.set(undefined);
      this.isWrong.set(false);
      this.isUntaken.set(false);
    });
    effect((clean) => {
      const path = this.path();
      const [desktop, phone] = [this.desktop()?.nativeElement, this.phone()?.nativeElement];
      if (!desktop || !phone) return;
      const place = () => {
        this.bridge
          .placePreview(path, { desktop: roomOf(desktop), phone: roomOf(phone) })
          .catch(console.error);
      };
      const watcher = new ResizeObserver(place);
      // What comes above them moves them, and leaves them their size in a page that scrolls.
      for (const one of [desktop, phone, document.body]) watcher.observe(one);
      addEventListener('scroll', place, { capture: true, passive: true });
      clean(() => {
        watcher.disconnect();
        removeEventListener('scroll', place, { capture: true });
        this.bridge.placePreview(path).catch(console.error);
      });
    });
  }

  protected async open(event: Event): Promise<void> {
    event.preventDefault();
    const [path, words] = untracked(() => [this.path(), this.typed() ?? this.seen().address]);
    const isOne = await this.previews.open(path, words);
    if (this.path() !== path) return;
    this.isWrong.set(!isOne);
    if (isOne) this.typed.set(undefined);
  }

  /** The page as it is on screen, to pin what is wrong on it. */
  protected async take(): Promise<void> {
    const path = this.path();
    this.isSent.set(false);
    this.isTaking.set(true);
    const isTaken = await this.annotations.take(path);
    this.isTaking.set(false);
    if (this.path() === path) this.isUntaken.set(!isTaken);
  }

  protected act(act: PreviewAct): void {
    this.bridge.actOnPreview(this.path(), act).catch(console.error);
  }

  protected allow(site: string): void {
    this.bridge.allowSite(this.path(), site).catch(console.error);
  }

  protected async takeBack(site: string): Promise<void> {
    // Its button goes with it.
    (this.seen().allowed.length > 1 ? this.line() : this.box())?.nativeElement.focus();
    this.hasKept.set(false);
    try {
      await this.bridge.takeBackSite(this.path(), site);
    } catch (error) {
      console.error(error);
      this.hasKept.set(true);
    }
  }
}
