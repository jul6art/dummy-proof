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
import type { PreviewAct, Room } from '../../electron/api';
import { Button } from '../kit/button';
import { T } from '../text/translator';
import { BRIDGE } from './preferences';
import { Previews } from './previews';

/** Inside its frame: the page is drawn over the window, and not in it. */
function roomOf(frame: HTMLElement): Room {
  const { left, top } = frame.getBoundingClientRect();
  const { clientLeft, clientTop, clientWidth: width, clientHeight: height } = frame;
  return { x: left + clientLeft, y: top + clientTop, width, height };
}

/** A page, in the width of a computer and of a phone. The main process draws both where this page leaves them room. */
@Component({
  selector: 'dp-preview-page',
  imports: [Button, T],
  host: { class: 'card preview' },
  template: `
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
    </form>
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
  `,
})
export class PreviewPage {
  readonly path = input.required<string>();
  private readonly bridge = inject(BRIDGE);
  private readonly previews = inject(Previews);
  protected readonly seen = computed(() => this.previews.of(this.path()));
  /** What they are writing in the place of the address. */
  protected readonly typed = signal<string | undefined>(undefined);
  protected readonly isWrong = signal(false);
  private readonly desktop = viewChild<ElementRef<HTMLElement>>('desktop');
  private readonly phone = viewChild<ElementRef<HTMLElement>>('phone');

  constructor() {
    const address = computed(() => this.seen().address);
    effect(() => {
      // The page went elsewhere.
      address();
      this.typed.set(undefined);
      this.isWrong.set(false);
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

  protected act(act: PreviewAct): void {
    this.bridge.actOnPreview(this.path(), act).catch(console.error);
  }

  protected allow(site: string): void {
    this.bridge.allowSite(this.path(), site).catch(console.error);
  }
}
