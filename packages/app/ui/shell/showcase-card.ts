import { Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import type { Place, ShowcaseSeen } from '../../electron/api';
import { Button } from '../kit/button';
import { Card, Chip } from '../kit/surfaces';
import { linesOfChange, signs } from '../text/diff';
import type { PlainKey } from '../text/en';
import { T } from '../text/translator';
import { drawn } from '../text/written';
import { BRIDGE } from './preferences';
import { refusalOf } from './requests';
import { Workbench } from './workbench';

/** The card of the project, as somebody who has never heard of it would see it, beside the gates that lead to it. */
@Component({
  selector: 'dp-showcase-card',
  imports: [Button, Card, Chip, T],
  host: { class: 'showcase' },
  template: `
    <dp-card class="showcase-card">
      <h2 class="overline">{{ 'showcase.title' | t }}</h2>
      @if (card(); as card) {
        @if (card.images.length > 0) {
          <div class="showcase-images">
            @for (one of card.images.slice(0, 4); track one.path) {
              <img [src]="one.image" [alt]="drawn(one.path)" />
            }
          </div>
        }
        <h3>{{ drawn(card.title) }}</h3>
        <p class="showcase-lead">{{ drawn(card.lead) }}</p>
        <div class="gate-chips showcase-chips">
          @if (card.version; as version) {
            <dp-chip>{{ drawn(version) }}</dp-chip>
          }
          @if (card.features === 1) {
            <dp-chip>{{ 'showcase.features.one' | t }}</dp-chip>
          } @else if (card.features > 1) {
            <dp-chip>{{ 'showcase.features' | t: { count: card.features } }}</dp-chip>
          }
          @if (card.images.length === 1) {
            <dp-chip>{{ 'proof.images.one' | t }}</dp-chip>
          } @else if (card.images.length > 1) {
            <dp-chip>{{ 'proof.images' | t: { count: card.images.length } }}</dp-chip>
          }
        </div>
        @if (card.elsewhere.length > 0) {
          <p class="hint">{{ 'showcase.elsewhere' | t }}</p>
          <ul class="commands">
            @for (address of card.elsewhere; track address) {
              <li><code>{{ drawn(address) }}</code></li>
            }
          </ul>
        }
        @if (card.box; as box) {
          @if (box.isToSign) {
            <button dpButton="primary" (click)="read.emit(box)">{{ 'showcase.sign' | t }}</button>
          } @else {
            <p class="hint">{{ 'showcase.final' | t }}</p>
            <button dpButton (click)="read.emit(box)">{{ 'showcase.read' | t }}</button>
          }
        }
      } @else {
        <p class="hint">{{ 'showcase.none' | t }}</p>
      }
      @if (card()?.badges; as badges) {
        <h2 class="overline">{{ 'showcase.badges' | t }}</h2>
        <p class="hint">{{ 'showcase.badges.hint' | t }}</p>
        <div class="starter-text showcase-badges" role="region" tabindex="0" [attr.aria-label]="drawn(badges.path)">
          <p class="starter-name">{{ drawn(badges.path) }}</p>
          @for (line of lines(); track $index) {
            @if (line.kind === 'skipped') {
              <p class="starter-name">{{ 'kit.skipped' | t: { count: line.count } }}</p>
            } @else {
              <p [class]="'line-' + line.kind">{{ signs[line.kind] }} {{ drawn(line.text) }}</p>
            }
          }
        </div>
        <button dpButton [disabled]="isWriting()" (click)="write(badges.print)">{{ 'showcase.badges.write' | t }}</button>
      }
      @if (refusal(); as refusal) {
        <p class="failed" role="alert">{{ refusal | t }}</p>
      }
    </dp-card>
  `,
})
export class ShowcaseCard {
  readonly path = input.required<string>();
  /** They want to read it whole, and sign it. */
  readonly read = output<{ place: Place; box: string }>();
  protected readonly card = signal<ShowcaseSeen | undefined>(undefined);
  protected readonly drawn = drawn;
  protected readonly signs = signs;
  protected readonly isWriting = signal(false);
  protected readonly refusal = signal<PlainKey | undefined>(undefined);
  /** What the README would become, line by line. */
  protected readonly lines = computed(() => {
    const badges = this.card()?.badges;
    return badges ? linesOfChange(badges.before, badges.after) : [];
  });
  private readonly bridge = inject(BRIDGE);
  private readonly workbench = inject(Workbench);
  private reads = 0;

  constructor() {
    effect(() => {
      this.path();
      this.card.set(undefined);
      this.refusal.set(undefined);
    });
    effect(() => {
      const path = this.path();
      this.workbench.changesOf(path);
      untracked(() => this.load(path));
    });
  }

  /** What is written is what is on screen, or nothing. */
  protected async write(print: string): Promise<void> {
    const path = this.path();
    this.isWriting.set(true);
    this.refusal.set(undefined);
    const outcome = await this.bridge.writeBadges(path, print).catch(() => 'broken' as const);
    this.isWriting.set(false);
    if (path !== this.path()) return;
    this.refusal.set(
      outcome === 'broken' ? 'ask.broken' : outcome === 'changed' ? 'sign.changed' : refusalOf(outcome),
    );
    await this.load(path);
  }

  private async load(path: string): Promise<void> {
    const read = ++this.reads;
    const card = await this.bridge.showcase(path).catch(() => undefined);
    if (read === this.reads) this.card.set(card);
  }
}
