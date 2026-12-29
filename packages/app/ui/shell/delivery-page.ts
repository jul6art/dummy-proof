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
import type { Delivering, DeliverySeen, Part } from '../../electron/api';
import { Button } from '../kit/button';
import { Card, Chip } from '../kit/surfaces';
import type { PlainKey } from '../text/en';
import { T, Translator } from '../text/translator';
import { drawn } from '../text/written';
import { BRIDGE } from './preferences';
import { refusalOf } from './requests';
import { SmallList } from './small-list';
import { Workbench } from './workbench';

const states = {
  none: 'delivery.none',
  ready: 'delivery.ready',
  old: 'delivery.old',
  changed: 'delivery.changed',
} as const satisfies Record<DeliverySeen['state'], PlainKey>;

const parts = {
  specs: 'delivery.specs',
  decisions: 'delivery.decisions',
  batches: 'delivery.batches',
  screens: 'delivery.screens',
  visuals: 'delivery.visuals',
  open: 'delivery.still-open',
  brief: 'delivery.brief.part',
} as const satisfies Record<Part, PlainKey>;

/** The delivery record: what goes in it, for the person to have it made, read it, sign it and give it. */
@Component({
  selector: 'dp-delivery-page',
  imports: [Button, Card, Chip, SmallList, T],
  host: { class: 'delivery' },
  template: `
    <div class="records-head">
      <h2 tabindex="-1" #heading>{{ 'delivery.title' | t }}</h2>
      @if (seen(); as seen) {
        <div class="delivery-acts">
          <dp-chip role="status" [tone]="seen.state === 'ready' ? 'ok' : 'quiet'">{{ states[seen.state] | t }}</dp-chip>
          @if (seen.isAtWork) {
            <button
              [dpButton]="seen.state === 'ready' ? '' : 'primary'"
              [disabled]="isMaking() || seen.left.length > 0"
              (click)="make()"
            >
              {{ (isMaking() ? 'delivery.making' : seen.made ? 'delivery.again' : 'delivery.make') | t }}
            </button>
          }
        </div>
      }
    </div>
    @if (refusal(); as refusal) {
      <p class="failed" role="alert">{{ refusal }}</p>
    }
    @if (seen(); as seen) {
      @if (seen.isAtWork && seen.left.length > 0) {
        <p class="failed" role="alert">{{ 'delivery.left' | t: { files: leftOf(seen) } }}</p>
      }
      <ul class="delivery-tiles" [attr.aria-label]="'delivery.holds' | t">
        @for (tile of tiles(); track tile.part) {
          <li class="card">
            <h3 class="overline">{{ parts[tile.part] | t }}</h3>
            <p>{{ tile.text }}</p>
            @if (seen.made) {
              <button
                dpButton
                [attr.aria-label]="('delivery.see' | t) + ' · ' + (parts[tile.part] | t)"
                (click)="show(tile.part)"
              >
                {{ 'delivery.see' | t }}
              </button>
            }
          </li>
        }
      </ul>
      @if (seen.isAtWork && seen.hasBrief) {
        <dp-card>
          <label class="delivery-brief">
            <input type="checkbox" [checked]="hasBrief()" [disabled]="isMaking()" (change)="brief.set(!hasBrief())" />
            <span>
              {{ 'delivery.brief' | t }}
              <span class="hint">{{ 'delivery.brief.hint' | t }}</span>
            </span>
          </label>
        </dp-card>
      }
      <dp-card class="delivery-made">
        <div>
          <p>{{ 'delivery.about' | t }}</p>
          @if (seen.made; as made) {
            <p class="hint">
              {{ 'delivery.when' | t: { when: translator.date(made.at) } }}
              @if (made.commit; as commit) {
                · <code>{{ commit.slice(0, 10) }}</code>
              }
            </p>
            @if (made.key; as key) {
              <p class="hint">
                {{ 'delivery.key' | t }} <code>{{ key }}</code>
              </p>
            }
          }
          <p class="hint">{{ 'delivery.offline' | t }}</p>
        </div>
        @if (seen.made) {
          <div class="ask-acts">
            <button dpButton (click)="show()">{{ 'delivery.preview' | t }}</button>
            <button dpButton (click)="reveal()">{{ 'delivery.reveal' | t }}</button>
          </div>
        }
      </dp-card>
      <dp-small-list [path]="path()" isSince />
      @if (seen.sign; as sign) {
        @if (sign.signed; as at) {
          <p role="status">{{ 'sign.done' | t: { when: translator.date(at) } }}</p>
        } @else if (seen.isAtWork && seen.state === 'ready') {
          <dp-card>
            <p>{{ 'delivery.sign' | t }}</p>
            @if (!sign.isOpened) {
              <p id="delivery-first" class="hint">{{ 'delivery.sign.first' | t }}</p>
            }
            <div class="ask-acts">
              <button
                dpButton="primary"
                [disabled]="!sign.isOpened || isSigning() || isMaking()"
                [attr.aria-describedby]="sign.isOpened ? null : 'delivery-first'"
                (click)="signIt(sign)"
              >
                {{ 'sign.act' | t }}
              </button>
            </div>
          </dp-card>
        }
      }
    } @else if (failed()) {
      <p class="failed" role="alert">{{ 'delivery.failed' | t }}</p>
    }
    <div>
      <button dpButton (click)="back.emit()">{{ 'sign.back' | t }}</button>
    </div>
  `,
})
export class DeliveryPage {
  readonly path = input.required<string>();
  readonly back = output<void>();
  /** They signed it: what is left is to sign the stage. */
  readonly signed = output<void>();
  protected readonly states = states;
  protected readonly parts = parts;
  protected readonly seen = signal<DeliverySeen | undefined>(undefined);
  protected readonly failed = signal(false);
  protected readonly isMaking = signal(false);
  protected readonly isSigning = signal(false);
  protected readonly refusal = signal('');
  /** What they ticked. Before, it is as the last record was made. */
  protected readonly brief = signal<boolean | undefined>(undefined);
  protected readonly hasBrief = computed(() => this.brief() ?? this.seen()?.made?.brief ?? false);
  protected readonly translator = inject(Translator);
  private readonly bridge = inject(BRIDGE);
  private readonly workbench = inject(Workbench);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');
  private reads = 0;

  protected readonly tiles = computed((): { part: Part; text: string }[] => {
    const seen = this.seen();
    if (!seen) return [];
    const t = this.translator;
    const records = t.text('delivery.records', { count: seen.records });
    const waivers =
      seen.waivers === 1
        ? t.text('delivery.waivers.one')
        : t.text('delivery.waivers', { count: seen.waivers });
    const workarounds =
      seen.workarounds === 1
        ? t.text('delivery.workarounds.one')
        : t.text('delivery.workarounds', { count: seen.workarounds });
    const changes =
      seen.changes === 1
        ? t.text('delivery.changes.one')
        : t.text('delivery.changes', { count: seen.changes });
    const images = (count: number) =>
      count === 1 ? t.text('delivery.images.one') : t.text('delivery.images', { count });
    return [
      {
        part: 'specs',
        text: seen.signed
          ? t.text('delivery.signed', { when: t.date(seen.signed) })
          : t.text('delivery.unsigned'),
      },
      { part: 'decisions', text: seen.changes === 0 ? records : `${records}, ${changes}` },
      { part: 'batches', text: t.text('delivery.proven', { ...seen.batches }) },
      { part: 'screens', text: images(seen.screens) },
      { part: 'visuals', text: images(seen.visuals) },
      { part: 'open', text: `${waivers}, ${workarounds}` },
    ];
  });

  constructor() {
    afterNextRender(() => this.heading().nativeElement.focus());
    const path = computed(() => this.path());
    effect(() => {
      // Another project: nothing of the one before stays on screen.
      path();
      this.seen.set(undefined);
      this.refusal.set('');
      this.brief.set(undefined);
    });
    effect(() => {
      const asked = path();
      this.workbench.changesOf(asked);
      untracked(() => void this.read(asked));
    });
  }

  protected leftOf = ({ left }: DeliverySeen): string => drawn(left.join(', '));

  protected async make(): Promise<void> {
    const path = this.path();
    this.isMaking.set(true);
    this.refusal.set('');
    const why = await this.bridge.makeDelivery(path, this.hasBrief()).then(
      (outcome) => this.whyNot(outcome),
      () => this.translator.text('delivery.broken'),
    );
    this.isMaking.set(false);
    if (path !== this.path()) return;
    this.refusal.set(why);
    await this.read(path);
  }

  /** They sign the files that are there now, or it is refused. */
  protected async signIt({ place, box, print }: NonNullable<DeliverySeen['sign']>): Promise<void> {
    const path = this.path();
    this.isSigning.set(true);
    this.refusal.set('');
    const why = await this.bridge
      .signBox(path, place, box, print)
      .then((outcome) => (outcome === 'changed' ? 'sign.changed' : refusalOf(outcome)))
      .catch((): PlainKey => 'ask.broken');
    this.isSigning.set(false);
    if (path !== this.path()) return;
    if (!why) return this.signed.emit();
    this.refusal.set(this.translator.text(why));
    await this.read(path);
  }

  protected show(part?: Part): void {
    const path = this.path();
    this.open(this.bridge.showDelivery(path, part).then(() => this.read(path)));
  }

  protected reveal(): void {
    this.open(this.bridge.revealDelivery(this.path()));
  }

  private open(opened: Promise<void>): void {
    this.refusal.set('');
    opened.catch(() => this.refusal.set(this.translator.text('delivery.failed')));
  }

  private whyNot(outcome: Delivering): string {
    if (typeof outcome === 'object') {
      const where = `${this.translator.text(parts[outcome.part])}, ${drawn(outcome.about)}`;
      return this.translator.text('delivery.leak', { where });
    }
    const why = refusalOf(outcome);
    return why ? this.translator.text(why) : '';
  }

  private async read(path: string): Promise<void> {
    const read = ++this.reads;
    const found = await this.bridge.delivery(path).catch(() => undefined);
    if (read !== this.reads) return;
    this.seen.set(found);
    this.failed.set(!found);
  }
}
