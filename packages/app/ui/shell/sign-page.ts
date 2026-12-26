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
import type { Place, ToSign } from '../../electron/api';
import { Button } from '../kit/button';
import { DocumentText } from '../kit/document';
import { Card } from '../kit/surfaces';
import type { PlainKey } from '../text/en';
import { T, Translator } from '../text/translator';
import { drawn } from '../text/written';
import { BRIDGE } from './preferences';
import { refusalOf } from './requests';
import { Workbench } from './workbench';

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
          } @else if (file.text === undefined) {
            <p>{{ 'sign.no-text' | t }}</p>
          } @else if (isMarkdown(file.path)) {
            <dp-document [text]="file.text" />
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
            <p class="hint">{{ hint() | t }}</p>
            <button dpButton="primary" [disabled]="signing()" (click)="sign(about)">{{ (isImages() ? 'sign.act.images' : 'sign.act') | t }}</button>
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
  protected readonly hint = computed((): PlainKey => {
    if (this.isImages()) return 'sign.hint.images';
    return this.about()?.files.length ? 'sign.hint' : 'sign.hint.word';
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
