import {
  afterNextRender,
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
import type { Look, ShotSeen, ToSee } from '../../electron/api';
import { Button } from '../kit/button';
import { Writing } from '../kit/inputs';
import { Card, Chip } from '../kit/surfaces';
import type { PlainKey } from '../text/en';
import { failures } from '../text/proofs';
import { T, Translator } from '../text/translator';
import { drawn } from '../text/written';
import { Picture } from './picture';
import { Pinned } from './pinned';
import { Pins } from './pins';
import { BRIDGE } from './preferences';
import { Requests, refusalOf, type ScreenPin } from './requests';
import { Workbench } from './workbench';

type Screen = ToSee['screens'][number];
type Named = Pick<Screen, 'id' | 'name'>;
/** A screen in one of the themes: what is on the page at once. */
interface View {
  screen: Screen;
  theme?: Look;
}

/** From 0 to 1, in an image. */
type Place = { x: number; y: number };
/** The last pin put on a screen. */
let pinned = 0;

const themes: Record<Look, PlainKey> = { light: 'choose.theme.light', dark: 'choose.theme.dark' };
const nameOf = ({ screen, theme = 'light' }: View): string => JSON.stringify([screen.id, theme]);

/** The screens of a batch, as the app took them. The person goes through all of them, then says what is wrong, or signs. */
@Component({
  selector: 'dp-screens-page',
  imports: [Button, Card, Chip, Picture, Pinned, Pins, T, Writing],
  host: { class: 'looking' },
  template: `
    <h2 class="unseen" tabindex="-1" #heading>{{ 'screens.page' | t }}</h2>
    @if (seen(); as seen) {
      @if (view(); as view) {
        <div class="looking-pair" [class.looking-three]="mockups().length > 0">
          @if (mockups().length > 0) {
            <section class="looking-side">
              <h3 class="overline">{{ 'screens.mockup' | t }}</h3>
              <div class="looking-frame" role="region" tabindex="0" [attr.aria-label]="'screens.mockup' | t">
                @for (one of mockups(); track one.image) {
                  <dp-picture [address]="one.image" [name]="drawn(one.title)" [width]="one.width" [height]="one.height" />
                }
              </div>
            </section>
          }
          @for (one of shots(); track one.device) {
            <section class="looking-side" [class.looking-phone]="one.device === 'phone'">
              <h3 class="overline">{{ (one.device === 'phone' ? 'screens.phone' : 'screens.desktop') | t }}</h3>
              <div
                class="looking-frame"
                role="region"
                tabindex="0"
                [attr.aria-label]="(one.device === 'phone' ? 'screens.phone' : 'screens.desktop') | t"
                #frame
              >
                @if (seen.state === 'to-see') {
                  <dp-pinned
                    [address]="one.image"
                    [name]="drawn(view.screen.name)"
                    [label]="(one.device === 'phone' ? 'annotate.on.phone' : 'annotate.on.desktop') | t"
                    [width]="one.width"
                    [height]="one.height"
                    [pins]="pinsOn(view, one)"
                    (added)="list()?.focus(pin(view, one, $event))"
                    (moved)="place(view.screen, one, $event)"
                    (picked)="list()?.focus($event)"
                  />
                } @else {
                  <dp-picture [address]="one.image" [name]="drawn(view.screen.name)" [width]="one.width" [height]="one.height" />
                }
              </div>
            </section>
          }
        </div>
      }
      <dp-card class="looking-foot">
        <div class="looking-head">
          <div class="looking-tabs" role="group" [attr.aria-label]="'screens.page' | t">
            @for (one of seen.screens; track one.id) {
              <button
                dpButton
                [class.button-on]="one.id === view()?.screen?.id"
                [attr.aria-pressed]="one.id === view()?.screen?.id"
                (click)="show(one, theme())"
              >
                {{ drawn(one.name) }}
              </button>
            }
          </div>
          @if (view()?.screen?.mockups) {
            <button
              dpButton
              [class.button-on]="isBeside()"
              [attr.aria-pressed]="isBeside()"
              (click)="isBeside.set(!isBeside())"
            >
              {{ 'screens.mockup.show' | t }}
            </button>
          }
          @if (seen.themes.length > 1 && view()) {
            <div class="choosing-themes" role="group" [attr.aria-label]="'screens.theme' | t">
              @for (one of seen.themes; track one) {
                <button
                  dpButton
                  [class.button-on]="one === theme()"
                  [attr.aria-pressed]="one === theme()"
                  (click)="show(view()?.screen, one)"
                >
                  {{ themes[one] | t }}
                </button>
              }
            </div>
          }
        </div>
        @if (seen.blocked.length > 0) {
          <p class="hint">{{ 'screens.blocked' | t: { hosts: drawn(seen.blocked.join(', ')) } }}</p>
        }
        @switch (seen.state) {
          @case ('to-see') {
            @for (one of seen.dropped; track one.id) {
              <p>{{ 'screens.dropped' | t }}</p>
              <dp-writing
                [label]="'screens.dropped.remark' | t: { name: drawn(one.name) }"
                [value]="remarkOf(one)"
                (valueChange)="write(one, $event)"
              />
            }
            @if (view(); as view) {
              @if (view.screen.points; as points) {
                <p>{{ 'screens.pinned' | t }}</p>
                <ul class="looking-said">
                  @for (one of points; track one.id) {
                    <li><strong>{{ one.id }}</strong> {{ drawn(one.text) }}</li>
                  }
                </ul>
              }
              <dp-pins
                [pins]="lines(view.screen)"
                (written)="change(view.screen, $event.id, { text: $event.text })"
                (removed)="unpin(view.screen, $event)"
                (reached)="turnTo(view.screen, $event)"
              />
              <dp-writing
                [label]="'screens.remark' | t: { name: drawn(view.screen.name) }"
                [value]="remarkOf(view.screen)"
                (valueChange)="write(view.screen, $event)"
              />
            }
            @if (views().length > 0) {
              <p class="hint">{{ 'screens.hint' | t }}</p>
            }
          }
          @case ('to-redo') {
            <p>{{ 'screens.redo' | t }}</p>
            <ul class="looking-said">
              @for (one of [...seen.screens, ...seen.dropped]; track one.id) {
                @if (one.remark; as remark) {
                  <li><strong>{{ drawn(one.name) }}</strong> {{ drawn(remark) }}</li>
                }
              }
            </ul>
          }
          @case ('seen') {
            <p>{{ 'screens.seen' | t }}</p>
          }
          @case ('to-take') {
            @if (seen.failed; as failed) {
              <p class="failed">
                {{ 'screens.failed' | t: { name: drawn(failed.name) } }}
                {{ failures[failed.why] | t: { about: drawn(failed.about) } }}
              </p>
            } @else {
              <p>{{ 'screens.taking' | t }}</p>
            }
          }
          @default {
            <p>{{ (seen.state === 'none' ? 'screens.none' : 'screens.unsaid') | t }}</p>
          }
        }
        <div class="looking-acts">
          <button dpButton (click)="back.emit()">{{ 'sign.back' | t }}</button>
          <span class="looking-ends">
            @if (refusal(); as refusal) {
              <span class="failed" role="alert">{{ refusal | t }}</span>
            }
            @if (seen.state === 'to-see') {
              @if (views().length > 0) {
                <dp-chip role="status">{{ 'screens.count' | t: { done: looked().length, count: views().length } }}</dp-chip>
              }
              @if (left(); as next) {
                <button [dpButton]="remarks().length > 0 ? '' : 'primary'" (click)="show(next.screen, next.theme)">
                  {{ 'screens.next' | t }}
                </button>
              }
              @if (remarks().length > 0) {
                <button dpButton="primary" [disabled]="sending() || isUnsaid()" (click)="send(seen, remarks())">{{ 'screens.send' | t }}</button>
              } @else if (!left()) {
                <button dpButton="primary" [disabled]="sending()" (click)="send(seen, [])">
                  {{ (views().length > 0 ? 'screens.right' : 'screens.without') | t }}
                </button>
              }
            } @else if (seen.state === 'to-redo') {
              <button dpButton [disabled]="sending()" (click)="send(seen, [])">{{ 'screens.after-all' | t }}</button>
            } @else if (seen.state === 'to-take' && seen.failed) {
              <button dpButton="primary" [disabled]="sending()" (click)="again()">{{ 'screens.again' | t }}</button>
            }
          </span>
        </div>
      </dp-card>
    } @else if (failed()) {
      <p class="failed" role="alert">{{ 'screens.broken' | t }}</p>
      <div class="ask-acts">
        <button dpButton (click)="back.emit()">{{ 'sign.back' | t }}</button>
      </div>
    }
  `,
})
export class ScreensPage {
  readonly path = input.required<string>();
  readonly back = output<void>();
  /** They said what they had to say. */
  readonly over = output<void>();
  protected readonly seen = signal<ToSee | undefined>(undefined);
  protected readonly failed = signal(false);
  protected readonly sending = signal(false);
  protected readonly refusal = signal<PlainKey | undefined>(undefined);
  protected readonly themes = themes;
  protected readonly failures = failures;
  protected readonly drawn = drawn;
  /** What they went to: a screen, in a theme. */
  private readonly opened = signal<string | undefined>(undefined);
  /** What was in front of them, for the images as they are. */
  private readonly gone = signal<{ print: string; names: readonly string[] }>({ print: '', names: [] });
  private readonly bridge = inject(BRIDGE);
  private readonly requests = inject(Requests);
  private readonly translator = inject(Translator);
  protected readonly list = viewChild(Pins);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');
  private reads = 0;

  /** All there is to go through. */
  protected readonly views = computed((): View[] => {
    const seen = this.seen();
    if (!seen) return [];
    const each = seen.themes.length > 0 ? seen.themes.map((theme) => ({ theme })) : [{}];
    return seen.screens
      .filter(({ shots }) => shots.length > 0)
      .flatMap((screen) => each.map((one) => ({ screen, ...one })));
  });
  protected readonly view = computed(
    () => this.views().find((one) => nameOf(one) === this.opened()) ?? this.views()[0],
  );
  protected readonly theme = computed(() => this.view()?.theme);
  protected readonly shots = computed(() => {
    const view = this.view();
    return view?.screen.shots.filter(({ theme }) => theme === view.theme) ?? [];
  });
  /** What they kept at the mockups is beside, as long as they do not put it away. */
  protected readonly isBeside = signal(true);
  protected readonly mockups = computed(() => {
    const [view, isBeside] = [this.view(), this.isBeside()];
    return (isBeside && view?.screen.mockups ? view.screen.mockups : []).flatMap(({ images, ...one }) => {
      const image = (view?.theme && images[view.theme]) ?? images.light ?? images.dark;
      return image ? [{ ...one, image }] : [];
    });
  });
  protected readonly looked = computed(() => {
    const [{ print, names }, now] = [this.gone(), this.seen()?.print];
    return this.views().filter((one) => print === now && names.includes(nameOf(one)));
  });
  /** The first one that was not in front of them yet. */
  protected readonly left = computed(() => this.views().find((one) => !this.looked().includes(one)));
  protected readonly remarks = computed(() =>
    this.named(this.seen()).flatMap((screen) => {
      const pins = this.pinsOf(screen).map((one, i) => this.said(one, i + 1));
      const text = [this.remarkOf(screen).trim(), ...pins].filter(Boolean).join('\n');
      return text ? [{ screen: screen.id, text }] : [];
    }),
  );
  /** A pin says nothing yet. */
  protected readonly isUnsaid = computed(() =>
    this.named(this.seen()).some((screen) => this.pinsOf(screen).some(({ text }) => !text.trim())),
  );

  constructor() {
    const workbench = inject(Workbench);
    afterNextRender(() => this.heading().nativeElement.focus());
    effect(() => {
      const path = this.path();
      workbench.changesOf(path);
      untracked(() => this.read(path));
    });
    effect(() => {
      const [view, seen] = [this.view(), this.seen()];
      if (!view || !seen) return;
      const { print } = seen;
      // Taken again, they are other images.
      this.gone.update((gone) => {
        const names = gone.print === print ? gone.names : [];
        return names.includes(nameOf(view)) ? gone : { print, names: [...names, nameOf(view)] };
      });
    });
  }

  protected show(screen: Screen | undefined, theme: Look | undefined): void {
    if (screen) this.opened.set(nameOf({ screen, ...(theme ? { theme } : {}) }));
    this.refusal.set(undefined);
  }

  /** What a remark can be about: a screen, or one that is not there any more. */
  private named(seen: ToSee | undefined): Named[] {
    return seen ? [...seen.screens, ...seen.dropped] : [];
  }

  private keyOf({ id }: Named): string {
    return JSON.stringify(['screen', this.seen()?.batch, id]);
  }

  /** What they have begun to write is kept when they look elsewhere. */
  protected remarkOf(screen: Named): string {
    return this.requests.pickedFor(this.path(), this.keyOf(screen)).remark ?? '';
  }

  protected write(screen: Named, remark: string): void {
    this.requests.pick(this.path(), this.keyOf(screen), { remark });
  }

  private pinsOf(screen: Named): readonly ScreenPin[] {
    return this.requests.pickedFor(this.path(), this.keyOf(screen)).pins ?? [];
  }

  /** The words of a pin, for the agent to find the place on the image that it reads. */
  private said({ device, theme, x, y, text }: ScreenPin, number: number): string {
    const width = this.translator.text(device === 'phone' ? 'screens.phone' : 'screens.desktop');
    const where = theme ? `${width}, ${this.translator.text(themes[theme])}` : width;
    return this.translator.text('screens.pin', { number, where, x, y, text: text.trim() });
  }

  protected lines(screen: Screen) {
    return this.pinsOf(screen).map(({ id, text }, i) => ({
      id,
      number: i + 1,
      on: drawn(screen.name),
      text,
    }));
  }

  /** The ones of an image, with their numbers in the screen. */
  protected pinsOn({ screen }: View, { device, theme, width, height }: ShotSeen) {
    return this.pinsOf(screen)
      .map((pin, i) => ({ ...pin, number: i + 1, x: pin.x / width, y: pin.y / height }))
      .filter((pin) => pin.device === device && pin.theme === theme);
  }

  protected pin({ screen }: View, { device, theme, width, height }: ShotSeen, { x, y }: Place): number {
    const id = ++pinned;
    const where = {
      device,
      ...(theme ? { theme } : {}),
      x: Math.round(x * width),
      y: Math.round(y * height),
    };
    this.requests.pick(this.path(), this.keyOf(screen), {
      pins: [...this.pinsOf(screen), { id, ...where, text: '' }],
    });
    return id;
  }

  protected place(screen: Screen, { width, height }: ShotSeen, { id, x, y }: Place & { id: number }): void {
    this.change(screen, id, { x: Math.round(x * width), y: Math.round(y * height) });
  }

  protected change(screen: Screen, id: number, some: Partial<ScreenPin>): void {
    const pins = this.pinsOf(screen).map((one) => (one.id === id ? { ...one, ...some } : one));
    this.requests.pick(this.path(), this.keyOf(screen), { pins });
  }

  protected unpin(screen: Screen, id: number): void {
    const pins = this.pinsOf(screen).filter((one) => one.id !== id);
    this.requests.pick(this.path(), this.keyOf(screen), { pins });
  }

  /** The images of the pin whose words they write. */
  protected turnTo(screen: Screen, id: number): void {
    const pin = this.pinsOf(screen).find((one) => one.id === id);
    if (pin) this.show(screen, pin.theme);
  }

  protected async send(seen: ToSee, remarks: { screen: string; text: string }[]): Promise<void> {
    const path = this.path();
    const why = await this.act(path, () => this.bridge.lookAt(path, seen.print, remarks));
    if (path !== this.path() || why) return;
    for (const one of this.named(seen)) this.requests.pick(path, this.keyOf(one));
    this.over.emit();
  }

  protected async again(): Promise<void> {
    const path = this.path();
    await this.act(path, () => this.bridge.takeScreens(path));
  }

  private async act(
    path: string,
    act: () => ReturnType<typeof this.bridge.lookAt>,
  ): Promise<PlainKey | undefined> {
    this.sending.set(true);
    this.refusal.set(undefined);
    const why = await act()
      .then((outcome): PlainKey | undefined =>
        outcome === 'changed' ? 'screens.changed' : refusalOf(outcome),
      )
      .catch((): PlainKey => 'ask.broken');
    this.sending.set(false);
    await this.read(path);
    if (path === this.path()) this.refusal.set(why);
    return why;
  }

  private async read(path: string): Promise<void> {
    const read = ++this.reads;
    const found = await this.bridge.screens(path).catch(() => undefined);
    if (read !== this.reads) return;
    this.failed.set(!found);
    this.seen.set(found);
  }
}
