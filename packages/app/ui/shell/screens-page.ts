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
import type { Look, ToSee } from '../../electron/api';
import { Button } from '../kit/button';
import { Writing } from '../kit/inputs';
import { Card, Chip } from '../kit/surfaces';
import type { PlainKey } from '../text/en';
import { failures } from '../text/proofs';
import { T } from '../text/translator';
import { drawn } from '../text/written';
import { Picture } from './picture';
import { BRIDGE } from './preferences';
import { Requests, refusalOf } from './requests';
import { Workbench } from './workbench';

type Screen = ToSee['screens'][number];
type Named = Pick<Screen, 'id' | 'name'>;
/** A screen in one of the themes: what is on the page at once. */
interface View {
  screen: Screen;
  theme?: Look;
}

const themes: Record<Look, PlainKey> = { light: 'choose.theme.light', dark: 'choose.theme.dark' };
const nameOf = ({ screen, theme = 'light' }: View): string => JSON.stringify([screen.id, theme]);

/** The screens of a batch, as the app took them. The person goes through all of them, then says what is wrong, or signs. */
@Component({
  selector: 'dp-screens-page',
  imports: [Button, Card, Chip, Picture, T, Writing],
  host: { class: 'looking' },
  template: `
    <h2 class="unseen" tabindex="-1" #heading>{{ 'screens.page' | t }}</h2>
    @if (seen(); as seen) {
      @if (view(); as view) {
        <div class="looking-pair">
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
                <dp-picture [address]="one.image" [name]="drawn(view.screen.name)" [width]="one.width" [height]="one.height" />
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
                <button dpButton="primary" [disabled]="sending()" (click)="send(seen, remarks())">{{ 'screens.send' | t }}</button>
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
  protected readonly looked = computed(() => {
    const [{ print, names }, now] = [this.gone(), this.seen()?.print];
    return this.views().filter((one) => print === now && names.includes(nameOf(one)));
  });
  /** The first one that was not in front of them yet. */
  protected readonly left = computed(() => this.views().find((one) => !this.looked().includes(one)));
  protected readonly remarks = computed(() =>
    this.named(this.seen()).flatMap((screen) => {
      const text = this.remarkOf(screen).trim();
      return text ? [{ screen: screen.id, text }] : [];
    }),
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
