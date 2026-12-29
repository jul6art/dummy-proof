import {
  afterNextRender,
  Component,
  computed,
  type ElementRef,
  Injector,
  inject,
  input,
  model,
  output,
  signal,
  viewChildren,
} from '@angular/core';
import { T } from '../text/translator';
import { folderOf, type Row, rowsOf, treeOf } from '../text/tree';
import { drawn } from '../text/written';

/**
 * The files of the project in their folders. One stop for the Tab key: the arrows go from one to the next, open a folder and
 * close it, as in the lists of the system.
 */
@Component({
  selector: 'dp-files-tree',
  imports: [T],
  template: `
    <div class="files-tree" role="tree" [attr.aria-label]="label()" (keydown)="press($event)">
      @for (row of rows(); track row.path) {
        @if (row.kind === 'more') {
          <p class="hint files-more" [style.padding-inline-start.px]="indent(row)">{{ 'files.more' | t: { count: row.count } }}</p>
        } @else {
          <div
            role="treeitem"
            class="files-row"
            [attr.aria-level]="row.level"
            [attr.aria-expanded]="row.kind === 'folder' ? row.isOpen : null"
            [attr.aria-selected]="row.path === picked()"
            [tabIndex]="row.path === reached() ? 0 : -1"
            [style.padding-inline-start.px]="indent(row)"
            (click)="act(row)"
            #item
          >
            <span class="files-mark" aria-hidden="true">{{ row.kind === 'file' ? '' : row.isOpen ? '▾' : '▸' }}</span>
            <span class="files-name">{{ drawn(row.name) }}</span>
            @if (changed().has(row.path)) {
              <span class="files-dot" role="img" [attr.aria-label]="'files.is-changed' | t"></span>
            }
          </div>
        }
      }
    </div>
  `,
})
export class FilesTree {
  readonly label = input.required<string>();
  readonly files = input.required<readonly string[]>();
  /** The files that have changed, and the folders that they are in. */
  readonly changed = input.required<ReadonlySet<string>>();
  readonly picked = input<string>();
  readonly open = model.required<ReadonlySet<string>>();
  readonly pick = output<string>();
  protected readonly drawn = drawn;
  protected readonly indent = ({ level }: Row) => 10 + (level - 1) * 16;
  private readonly tree = computed(() => treeOf(this.files()));
  protected readonly rows = computed(() => rowsOf(this.tree(), this.open()));
  private readonly at = signal<string | undefined>(undefined);
  /** The one that has the keyboard: where they went, or what is read, or the first one. */
  protected readonly reached = computed(() => {
    const rows = this.rows();
    const isThere = (path: string | undefined) => rows.some((row) => row.path === path);
    return [this.at(), this.picked()].find(isThere) ?? rows[0]?.path;
  });
  private readonly items = viewChildren<ElementRef<HTMLElement>>('item');
  private readonly injector = inject(Injector);

  protected act(row: Row): void {
    this.at.set(row.path);
    if (row.kind === 'folder') this.turn(row.path, !row.isOpen);
    else if (row.kind === 'file') this.pick.emit(row.path);
  }

  private turn(path: string, isOpen: boolean): void {
    const open = new Set(this.open());
    if (isOpen) open.add(path);
    else open.delete(path);
    this.open.set(open);
  }

  protected press(event: KeyboardEvent): void {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const rows = this.rows().filter(({ kind }) => kind !== 'more');
    const index = rows.findIndex(({ path }) => path === this.reached());
    const row = rows[index];
    if (!row) return;
    const goTo = (to: number) => this.goTo(rows[Math.max(0, Math.min(rows.length - 1, to))]?.path);
    const isFolder = row.kind === 'folder';
    if (event.key === 'ArrowDown') goTo(index + 1);
    else if (event.key === 'ArrowUp') goTo(index - 1);
    else if (event.key === 'Home') goTo(0);
    else if (event.key === 'End') goTo(rows.length - 1);
    else if (event.key === 'ArrowRight') {
      if (isFolder && row.isOpen) goTo(index + 1);
      else if (isFolder) this.turn(row.path, true);
    } else if (event.key === 'ArrowLeft') {
      if (isFolder && row.isOpen) this.turn(row.path, false);
      else this.goTo(folderOf(row.path) || row.path);
    } else if (event.key === 'Enter' || event.key === ' ') this.act(row);
    else return;
    event.preventDefault();
  }

  private goTo(path: string | undefined): void {
    this.at.set(path);
    const focus = () => {
      const index = this.rows()
        .filter(({ kind }) => kind !== 'more')
        .findIndex((row) => row.path === path);
      this.items()[index]?.nativeElement.focus();
    };
    afterNextRender(focus, { injector: this.injector });
  }
}
