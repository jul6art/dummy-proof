import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, input } from '@angular/core';
import { blocksOf } from '@dummy-proof/engine/markdown';

/** A document in Markdown, to read. Nothing in it is followed, loaded or run. */
@Component({
  selector: 'dp-document',
  imports: [NgTemplateOutlet],
  host: { class: 'document' },
  template: `
    <ng-template #inline let-inlines>
      @for (one of inlines; track $index) {
        @switch (one.kind) {
          @case ('text') {<ng-container>{{ one.text }}</ng-container>}
          @case ('code') {<code>{{ one.text }}</code>}
          @case ('strong') {<strong><ng-container [ngTemplateOutlet]="inline" [ngTemplateOutletContext]="{ $implicit: one.inlines }" /></strong>}
          @case ('em') {<em><ng-container [ngTemplateOutlet]="inline" [ngTemplateOutletContext]="{ $implicit: one.inlines }" /></em>}
          @case ('strike') {<s><ng-container [ngTemplateOutlet]="inline" [ngTemplateOutletContext]="{ $implicit: one.inlines }" /></s>}
          @case ('link') {<ng-container [ngTemplateOutlet]="inline" [ngTemplateOutletContext]="{ $implicit: one.inlines }" /> <span class="document-address">({{ one.address }})</span>}
        }
      }
    </ng-template>
    <ng-template #all let-blocks>
      @for (block of blocks; track $index) {
        @switch (block.kind) {
          @case ('title') {
            <p role="heading" [attr.aria-level]="deeper(block.level)" [class]="'document-title document-' + block.level">
              <ng-container [ngTemplateOutlet]="inline" [ngTemplateOutletContext]="{ $implicit: block.inlines }" />
            </p>
          }
          @case ('text') {
            <p><ng-container [ngTemplateOutlet]="inline" [ngTemplateOutletContext]="{ $implicit: block.inlines }" /></p>
          }
          @case ('code') {
            @if (block.about) {
              <p class="hint">{{ block.about }}</p>
            }
            <pre tabindex="0">{{ block.text }}</pre>
          }
          @case ('quote') {
            <blockquote>
              <ng-container [ngTemplateOutlet]="all" [ngTemplateOutletContext]="{ $implicit: block.blocks }" />
            </blockquote>
          }
          @case ('list') {
            @if (block.start === undefined) {
              <ul>
                @for (item of block.items; track $index) {
                  <li><ng-container [ngTemplateOutlet]="all" [ngTemplateOutletContext]="{ $implicit: item }" /></li>
                }
              </ul>
            } @else {
              <ol [attr.start]="block.start">
                @for (item of block.items; track $index) {
                  <li><ng-container [ngTemplateOutlet]="all" [ngTemplateOutletContext]="{ $implicit: item }" /></li>
                }
              </ol>
            }
          }
          @case ('table') {
            <div class="document-table" tabindex="0">
              <table>
                <thead>
                  <tr>
                    @for (cell of block.head; track $index) {
                      <th><ng-container [ngTemplateOutlet]="inline" [ngTemplateOutletContext]="{ $implicit: cell }" /></th>
                    }
                  </tr>
                </thead>
                <tbody>
                  @for (row of block.rows; track $index) {
                    <tr>
                      @for (cell of row; track $index) {
                        <td><ng-container [ngTemplateOutlet]="inline" [ngTemplateOutletContext]="{ $implicit: cell }" /></td>
                      }
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
          @case ('rule') {
            <hr />
          }
        }
      }
    </ng-template>
    <ng-container [ngTemplateOutlet]="all" [ngTemplateOutletContext]="{ $implicit: blocks() }" />
  `,
})
export class DocumentText {
  readonly text = input.required<string>();
  protected readonly blocks = computed(() => blocksOf(this.text()));
  /** Under the titles of the page. */
  protected readonly deeper = (level: number) => Math.min(level + 2, 6);
}
