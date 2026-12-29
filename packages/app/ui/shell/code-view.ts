import {
  afterRenderEffect,
  Component,
  computed,
  type ElementRef,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import type { Run } from '../text/colors';
import { type Line, linesOfChange, signs } from '../text/diff';
import { T } from '../text/translator';
import { drawn } from '../text/written';

export interface CodeLine {
  kind: Line['kind'];
  number?: number;
  runs: Run[];
  /** How many are not shown, that do not change. */
  count?: number;
}

/** The height of a line, the same as in the style sheet: what is far is not drawn, and its place is known all the same. */
const height = 21;
const byPart = 200;
/** What is drawn past each side of what is seen, in lines. */
const ahead = 100;

const linesOf = (text: string): string[] => {
  const lines = text.split('\n');
  if (lines.at(-1) === '') lines.pop();
  return lines;
};

/** All the lines of a text, with their colors once they are known. */
export const linesOfFile = (text: string, colors?: Run[][]): CodeLine[] =>
  linesOf(text).map((line, i) => ({ kind: 'same', number: i + 1, runs: colors?.[i] ?? [[line]] }));

/** The lines that came and the ones that went, each one with its number in the text that it is of. */
export function linesOfBoth(
  { before, now }: { before?: string; now?: string },
  colors: { before?: Run[][] | undefined; now?: Run[][] | undefined } = {},
): CodeLine[] {
  if (now === undefined)
    return linesOfFile(before ?? '', colors.before).map((one) => ({ ...one, kind: 'removed' }));
  // The end of the last line is one more line for nobody, but when only one of them has it.
  const isEnded = before?.endsWith('\n') && now.endsWith('\n');
  const [old, text] = isEnded ? [before?.slice(0, -1), now.slice(0, -1)] : [before, now];
  let [i, j] = [0, 0];
  return linesOfChange(old, text).map((line): CodeLine => {
    if (line.kind === 'skipped') {
      i += line.count;
      j += line.count;
      return { kind: 'skipped', runs: [], count: line.count };
    }
    const isOld = line.kind === 'removed';
    const at = isOld ? i : j;
    if (line.kind !== 'added') i++;
    if (!isOld) j++;
    const runs = (isOld ? colors.before : colors.now)?.[at];
    return { kind: line.kind, number: at + 1, runs: runs ?? [[line.text]] };
  });
}

/** A code to read, with its lines and its colors. Only what is near of what is seen is drawn: a long one opens at once. */
@Component({
  selector: 'dp-code-view',
  imports: [T],
  host: { class: 'code-view', '(window:resize)': 'look()' },
  template: `
    <div class="code" role="region" tabindex="0" [attr.aria-label]="label()" (scroll)="look()" #view>
      <div class="code-lines">
        @for (part of parts(); track $index) {
          <div class="code-part" [style.height.px]="part.length * height">
            @if ($index >= from() && $index <= to()) {
              @for (line of part; track $index) {
                @if (line.kind === 'skipped') {
                  <div class="code-line code-skipped">{{ 'kit.skipped' | t: { count: line.count ?? 0 } }}</div>
                } @else {
                  <div [class]="'code-line code-' + line.kind"><span class="code-number" aria-hidden="true">{{ line.number }}</span><span class="code-sign">{{ signs[line.kind] }}</span><code>@for (run of line.runs; track $index) {<span [class]="run[1] ? 'code-is-' + run[1] : ''">{{ drawn(run[0]) }}</span>}</code></div>
                }
              }
            }
          </div>
        }
      </div>
    </div>
  `,
})
export class CodeView {
  readonly label = input.required<string>();
  readonly lines = input.required<CodeLine[]>();
  /** Another one starts from its top. The same one that is read again stays where it is. */
  readonly of = input.required<string>();
  protected readonly height = height;
  protected readonly signs = signs;
  protected readonly drawn = drawn;
  protected readonly parts = computed(() => {
    const lines = this.lines();
    return Array.from({ length: Math.ceil(lines.length / byPart) }, (_, i) =>
      lines.slice(i * byPart, (i + 1) * byPart),
    );
  });
  protected readonly from = signal(0);
  protected readonly to = signal(0);
  private readonly view = viewChild.required<ElementRef<HTMLElement>>('view');

  constructor() {
    afterRenderEffect(() => {
      this.of();
      this.view().nativeElement.scrollTop = 0;
    });
    afterRenderEffect(() => {
      this.lines();
      untracked(() => this.look());
    });
  }

  protected look(): void {
    const { scrollTop, clientHeight } = this.view().nativeElement;
    const partAt = (top: number) => Math.max(0, Math.floor(top / height / byPart));
    this.from.set(partAt(scrollTop - ahead * height));
    this.to.set(partAt(scrollTop + clientHeight + ahead * height));
  }
}
