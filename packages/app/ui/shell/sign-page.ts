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
import type { Outcome, Place, ToSign } from '../../electron/api';
import { Button } from '../kit/button';
import { DocumentText } from '../kit/document';
import { Card } from '../kit/surfaces';
import type { PlainKey } from '../text/en';
import { failures } from '../text/proofs';
import { T, Translator } from '../text/translator';
import { drawn } from '../text/written';
import { BRIDGE } from './preferences';
import { refusalOf } from './requests';
import { Workbench } from './workbench';

/** On another machine, these do not mean what they mean here. */
const online = { 'no-answer': 'sign.site.no-answer', elsewhere: 'sign.site.elsewhere' } as const;

/** What a box asks the person to sign: they read it as it is, and say that it is theirs. */
@Component({
  selector: 'dp-sign-page',
  imports: [Button, Card, DocumentText, T],
  host: { class: 'signing' },
  template: `
    <h2 class="unseen" tabindex="-1" #heading>{{ 'sign.page' | t }}</h2>
    <div class="signing-files" [class.signing-two]="both().length === 2">
      @for (file of both(); track file.path) {
        <section class="card signing-file" tabindex="0" [attr.aria-label]="drawn(file.path)">
          <p class="signing-name"><code>{{ drawn(file.path) }}</code></p>
          @if (about()?.images?.[file.path]; as image) {
            <img class="signing-image" [src]="image" [alt]="drawn(file.path)" />
            @if (about()?.isToJoin && about()?.isToSign) {
              <p><button dpButton [disabled]="signing()" (click)="remove(file.path)">{{ 'sign.join.remove' | t }}</button></p>
            }
          } @else if (file.text === undefined) {
            <p>{{ 'sign.no-text' | t }}</p>
          } @else if (isMarkdown(file.path)) {
            <dp-document [text]="file.text" />
            @if (about()?.shown; as shown) {
              <h3 class="overline">{{ 'sign.shown' | t }}</h3>
              @for (one of shown; track one.path) {
                <figure class="signing-shown">
                  <img class="signing-image" [src]="one.image" [alt]="drawn(one.path)" />
                  <figcaption><code>{{ drawn(one.path) }}</code></figcaption>
                </figure>
              }
            }
          } @else {
            <pre>{{ drawn(file.text) }}</pre>
          }
        </section>
      }
    </div>
    <div class="signing-side">
      @if (failed()) {
        <p class="failed" role="alert">{{ 'sign.failed' | t }}</p>
      }
      @if (about(); as about) {
        <dp-card>
          @if (about.isToSign) {
            <p class="overline">{{ 'sign.box' | t }}</p>
          }
          <h3>{{ translator.own(about.label) }}</h3>
          @if (about.files.length > 2) {
            <ul class="signing-list">
              @for (file of about.files; track file.path) {
                <li>
                  <button
                    type="button"
                    [attr.aria-current]="file.path === both()[0]?.path"
                    (click)="picked.set(file.path)"
                  >
                    <code>{{ drawn(nameOf(file.path)) }}</code>
                  </button>
                </li>
              }
            </ul>
          }
          @if (about.signed; as at) {
            <p role="status">{{ 'sign.done' | t: { when: translator.date(at) } }}</p>
          } @else if (about.isToSign) {
            @if (about.isToJoin) {
              @if (about.site; as site) {
                <p class="hint">{{ 'sign.site.hint' | t }}</p>
                <button dpButton [disabled]="signing()" (click)="take(site)">{{ 'sign.site' | t: { site: drawn(site) } }}</button>
                @if (isTaking()) {
                  <p role="status">{{ 'sign.site.taking' | t }}</p>
                } @else if (missed(); as why) {
                  <p class="failed" role="alert">{{ why }}</p>
                }
                @if (blocked(); as hosts) {
                  <p class="hint">{{ 'screens.blocked' | t: { hosts } }}</p>
                }
              }
              <p class="hint">{{ 'sign.join.hint' | t }}</p>
              <button dpButton [disabled]="signing()" (click)="join()">{{ 'sign.join' | t }}</button>
            }
            @for (file of about.missing; track file) {
              <p>{{ 'sign.missing' | t: { file: drawn(file) } }}</p>
            }
            @if (!about.isToJoin || about.files.length > 0) {
              <p class="hint">{{ said().hint | t }}</p>
            }
            <button dpButton="primary" [disabled]="signing() || (about.isToJoin && about.files.length === 0)" (click)="sign(about)">{{ said().act | t }}</button>
          }
          @if (refusal(); as refusal) {
            <p class="failed" role="alert">{{ refusal | t }}</p>
          }
        </dp-card>
      }
      <button dpButton (click)="back.emit()">{{ 'sign.back' | t }}</button>
    </div>
  `,
})
export class SignPage {
  readonly path = input.required<string>();
  readonly place = input.required<Place>();
  readonly box = input.required<string>();
  readonly back = output<void>();
  /** They signed it: something else may wait for them. */
  readonly signed = output<void>();
  protected readonly about = signal<ToSign | undefined>(undefined);
  protected readonly failed = signal(false);
  protected readonly signing = signal(false);
  protected readonly refusal = signal<PlainKey | undefined>(undefined);
  protected readonly picked = signal<string | undefined>(undefined);
  protected readonly isTaking = signal(false);
  /** Why their site could not be taken, and what its pages asked for beside it. */
  protected readonly missed = signal('');
  protected readonly blocked = signal('');
  protected readonly drawn = drawn;
  protected readonly translator = inject(Translator);
  /** In the list, without the folder that they all have. */
  protected readonly nameOf = (path: string): string => {
    const [first = '', ...others] = (this.about()?.files ?? []).map((one) => one.path);
    const folder = first.slice(0, first.lastIndexOf('/') + 1);
    return others.every((one) => one.startsWith(folder)) ? path.slice(folder.length) : path;
  };
  protected readonly isMarkdown = (path: string) => /\.(md|markdown)$/i.test(path);
  /** Two of them are read side by side: one says what the other has to hold. More, one at a time. */
  protected readonly both = computed(() => {
    const files = this.about()?.files ?? [];
    if (files.length <= 2) return files;
    return [files.find(({ path }) => path === this.picked()) ?? files[0]].filter((one) => one !== undefined);
  });
  /** Images that the app made: they are seen, and not read. */
  protected readonly isImages = computed(() => {
    const { files = [], images = {} } = this.about() ?? {};
    return files.length > 0 && files.every(({ path }) => path in images);
  });
  /** What they are told, and what they say: that they have read it, that they have seen them, or that it is so. */
  protected readonly said = computed((): { hint: PlainKey; act: PlainKey } => {
    if (this.isImages() || this.about()?.isToJoin)
      return { hint: 'sign.hint.images', act: 'sign.act.images' };
    if (this.about()?.files.length) return { hint: 'sign.hint', act: 'sign.act' };
    return { hint: 'sign.hint.word', act: 'sign.act.word' };
  });
  private readonly bridge = inject(BRIDGE);
  private readonly workbench = inject(Workbench);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');
  private reads = 0;

  constructor() {
    afterNextRender(() => this.heading().nativeElement.focus());
    effect(() => {
      // Another box: nothing of the one before stays on screen.
      this.box();
      this.about.set(undefined);
      this.refusal.set(undefined);
      this.picked.set(undefined);
      this.missed.set('');
      this.blocked.set('');
    });
    effect(() => {
      const [path, place, box] = [this.path(), this.place(), this.box()];
      this.workbench.changesOf(path);
      untracked(() => this.read(path, place, box));
    });
  }

  /** The agent can write there while they read: what they sign is what is on screen, or it is refused. */
  protected async sign({ print }: ToSign): Promise<void> {
    const [path, place, box] = [this.path(), this.place(), this.box()];
    this.signing.set(true);
    this.refusal.set(undefined);
    const why = await this.bridge
      .signBox(path, place, box, print)
      .then((outcome): PlainKey | undefined => (outcome === 'changed' ? 'sign.changed' : refusalOf(outcome)))
      .catch((): PlainKey => 'ask.broken');
    this.signing.set(false);
    if (why) {
      this.refusal.set(why);
      await this.read(path, place, box);
    } else {
      this.signed.emit();
    }
  }

  /** An image of what they saw once the project is online. */
  protected join(): Promise<void> {
    return this.change((path, place, box) => this.bridge.joinImage(path, place, box));
  }

  /** The app opens their site at this address, and at no other. */
  protected async take(site: string): Promise<void> {
    this.isTaking.set(true);
    this.missed.set('');
    this.blocked.set('');
    await this.change(async (path, place, box) => {
      const { outcome, failed, blocked = [] } = await this.bridge.takeSite(path, place, box, site);
      this.blocked.set(drawn(blocked.join(', ')));
      if (failed)
        this.missed.set(
          this.translator.text({ ...failures, ...online }[failed.why], { about: drawn(failed.about) }),
        );
      return outcome;
    });
    this.isTaking.set(false);
  }

  protected remove(image: string): Promise<void> {
    return this.change((path, place, box) => this.bridge.removeJoined(path, place, box, image));
  }

  private async change(
    act: (path: string, place: Place, box: string) => Promise<Outcome | undefined>,
  ): Promise<void> {
    const [path, place, box] = [this.path(), this.place(), this.box()];
    this.signing.set(true);
    this.refusal.set(undefined);
    const why = await act(path, place, box).then(
      (outcome): PlainKey | undefined => {
        if (!outcome || outcome === 'kept') return undefined;
        return outcome === 'damaged' ? 'sign.join.refused' : refusalOf(outcome);
      },
      (): PlainKey => 'ask.broken',
    );
    this.signing.set(false);
    this.refusal.set(why);
    await this.read(path, place, box);
  }

  private async read(path: string, place: Place, box: string): Promise<void> {
    const read = ++this.reads;
    const found = await this.bridge.toSign(path, place, box).then(
      (about) => about,
      () => undefined,
    );
    if (read !== this.reads) return;
    this.about.set(found);
    this.failed.set(!found);
  }
}
