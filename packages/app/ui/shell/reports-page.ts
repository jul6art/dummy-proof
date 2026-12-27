import {
  afterNextRender,
  Component,
  type ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import type { ReportSeen } from '../../electron/api';
import { Button } from '../kit/button';
import { Chip } from '../kit/surfaces';
import type { PlainKey } from '../text/en';
import { T, Translator } from '../text/translator';
import { drawn } from '../text/written';
import { Picture } from './picture';
import { BRIDGE } from './preferences';
import { refusalOf } from './requests';

type Point = ReportSeen['points'][number];

const states: Record<ReportSeen['state'], PlainKey> = {
  unplanned: 'reports.unplanned',
  planned: 'reports.planned',
  'at-work': 'reports.at-work',
  done: 'reports.done',
  over: 'reports.over',
};
/** What is shown around a pin: a part of the image, in pixels of the screen. */
const [width, height] = [220, 130];
const scales = { desktop: 0.5, phone: 0.75 };

/** The reports that the person sent, the last one first. They take out what they pinned by mistake, until it is corrected. */
@Component({
  selector: 'dp-reports-page',
  imports: [Button, Chip, Picture, T],
  host: { class: 'reports' },
  template: `
    <div class="tiles-head">
      <h2 tabindex="-1" #heading>{{ 'reports.title' | t }}</h2>
      <button dpButton (click)="over.emit()">{{ 'reports.back' | t }}</button>
    </div>
    <p class="hint">{{ 'reports.hint' | t }}</p>
    @if (refusal(); as refusal) {
      <p class="failed" role="alert">{{ refusal | t }}</p>
    }
    @for (report of reports(); track report.batch) {
      <section [attr.aria-label]="report.path">
        <div class="report-head">
          <h3>{{ translator.date(report.at) }}</h3>
          <dp-chip>{{ states[report.state] | t }}</dp-chip>
          <span class="hint">{{ report.path }}</span>
          @if (left(report).length > 1) {
            <button dpButton [disabled]="isBusy()" (click)="takeOut(report, left(report))">
              {{ 'reports.take-out.all' | t }}
            </button>
          }
        </div>
        <ul>
          @for (point of report.points; track point.id) {
            <li [class.report-out]="point.outAt">
              <div class="report-part" [style.width.px]="width" [style.height.px]="height">
                <div [style]="placeOf(point)">
                  <dp-picture
                    [address]="point.image"
                    [name]="drawn(point.screen)"
                    [width]="point.size.width"
                    [height]="point.size.height"
                  />
                  <span class="pins-number" [style.left.px]="pinOf(point).x" [style.top.px]="pinOf(point).y" aria-hidden="true">
                    {{ point.id.slice(2) }}
                  </span>
                </div>
              </div>
              <div class="report-words">
                <p><strong>{{ point.id }}</strong>&ngsp;<span class="report-text">{{ drawn(point.text) }}</span></p>
                <p class="hint">
                  {{ drawn(point.screen) }} · {{ (point.device === 'phone' ? 'preview.phone' : 'preview.desktop') | t }}
                </p>
                @if (point.outAt; as at) {
                  <p>{{ 'reports.out' | t: { date: translator.date(at) } }}</p>
                }
              </div>
              @if (canLose(report) && !point.outAt) {
                <button
                  dpButton
                  [disabled]="isBusy()"
                  [attr.aria-label]="'reports.take-out.one' | t: { id: point.id, text: drawn(point.text) }"
                  (click)="takeOut(report, [point.id])"
                >
                  {{ 'reports.take-out' | t }}
                </button>
              }
            </li>
          }
        </ul>
      </section>
    }
  `,
})
export class ReportsPage {
  readonly path = input.required<string>();
  readonly reports = input.required<readonly ReportSeen[]>();
  /** Back to the product. */
  readonly over = output<void>();
  protected readonly drawn = drawn;
  protected readonly states = states;
  protected readonly width = width;
  protected readonly height = height;
  protected readonly translator = inject(Translator);
  protected readonly isBusy = signal(false);
  protected readonly refusal = signal<PlainKey | undefined>(undefined);
  private readonly bridge = inject(BRIDGE);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');

  constructor() {
    afterNextRender(() => this.heading().nativeElement.focus());
  }

  protected canLose({ state }: ReportSeen): boolean {
    return state !== 'done' && state !== 'over';
  }

  protected left(report: ReportSeen): string[] {
    return this.canLose(report) ? report.points.filter(({ outAt }) => !outAt).map(({ id }) => id) : [];
  }

  /** The part of the image that has the pin in its middle, or the nearest one that the image fills. */
  protected placeOf({ at, size, device }: Point): Record<string, string> {
    const scale = scales[device];
    const start = (where: number, all: number, room: number) =>
      Math.min(0, Math.max(room - all * scale, room / 2 - where * scale));
    return {
      position: 'absolute',
      width: `${size.width * scale}px`,
      left: `${start(at.x, size.width, width)}px`,
      top: `${start(at.y, size.height, height)}px`,
    };
  }

  protected pinOf({ at, device }: Point): { x: number; y: number } {
    return { x: at.x * scales[device], y: at.y * scales[device] };
  }

  protected async takeOut({ batch }: ReportSeen, ids: string[]): Promise<void> {
    // The button goes with the point.
    this.heading().nativeElement.focus();
    this.refusal.set(undefined);
    this.isBusy.set(true);
    const why = await this.bridge
      .takeOut(this.path(), batch, ids)
      .then(refusalOf, (): PlainKey => 'ask.broken');
    this.isBusy.set(false);
    this.refusal.set(why);
  }
}
