import { Component, computed, inject, input, output, signal } from '@angular/core';
import type { Device } from '../../electron/api';
import { Button } from '../kit/button';
import { Card } from '../kit/surfaces';
import type { PlainKey } from '../text/en';
import { T } from '../text/translator';
import { drawn } from '../text/written';
import { Annotations, mostPages, type PinDraft } from './annotations';
import { Pinned } from './pinned';
import { Pins } from './pins';
import { refusalOf } from './requests';

/** The pages that the person took. They pin what is wrong, say what, and have a report of it. */
@Component({
  selector: 'dp-annotate-page',
  imports: [Button, Card, Pinned, Pins, T],
  host: { class: 'looking' },
  template: `
    @if (page(); as page) {
      <div class="looking-pair">
        @for (one of page.shots; track one.image) {
          <section class="looking-side">
            <h2 class="overline">{{ (one.device === 'phone' ? 'preview.phone' : 'preview.desktop') | t }}</h2>
            <div class="looking-frame">
              <dp-pinned
                [address]="one.image"
                [name]="drawn(nameOf(taken().shown))"
                [label]="(one.device === 'phone' ? 'annotate.on.phone' : 'annotate.on.desktop') | t"
                [width]="one.width"
                [height]="one.height"
                [pins]="pinsOn(one.device)"
                (added)="list.focus(add(one.device, $event))"
                (moved)="annotations.write(path(), $event.id, $event)"
                (picked)="list.focus($event)"
              />
            </div>
          </section>
        }
      </div>
      <dp-card class="looking-foot">
        @if (taken().pages.length > 1) {
          <div class="looking-tabs" role="group" [attr.aria-label]="'annotate.pages' | t">
            @for (one of taken().pages; track one) {
              <button
                dpButton
                [class.button-on]="$index === taken().shown"
                [attr.aria-pressed]="$index === taken().shown"
                (click)="annotations.change(path(), { shown: $index })"
              >
                {{ drawn(nameOf($index)) }}
              </button>
            }
          </div>
        }
        <p class="hint">{{ 'annotate.hint' | t }}</p>
        <dp-pins
          [pins]="lines()"
          (written)="annotations.write(path(), $event.id, $event)"
          (removed)="annotations.remove(path(), $event)"
          (reached)="turnTo($event)"
          #list
        />
        <div class="looking-acts">
          <button dpButton (click)="drop()">{{ 'annotate.drop' | t }}</button>
          <span class="looking-ends">
            @if (refusal(); as refusal) {
              <span class="failed" role="alert">{{ refusal | t }}</span>
            }
            <button
              dpButton
              icon="pin"
              [disabled]="taken().pages.length >= mostPages"
              (click)="annotations.change(path(), { isOpen: false })"
            >
              {{ 'annotate.more' | t }}
            </button>
            <button dpButton="primary" [disabled]="!isReady() || sending()" (click)="send()">
              {{ 'annotate.send' | t }}
            </button>
          </span>
        </div>
      </dp-card>
    }
  `,
})
export class AnnotatePage {
  readonly path = input.required<string>();
  /** The report is written. */
  readonly sent = output<void>();
  protected readonly annotations = inject(Annotations);
  protected readonly drawn = drawn;
  protected readonly mostPages = mostPages;
  protected readonly sending = signal(false);
  protected readonly refusal = signal<PlainKey | undefined>(undefined);
  protected readonly taken = computed(() => this.annotations.of(this.path()));
  protected readonly page = computed(() => this.taken().pages[this.taken().shown]);
  /** Each pin says what is wrong. */
  protected readonly isReady = computed(() => {
    const { pins } = this.taken();
    return pins.length > 0 && pins.every(({ text }) => text.trim() !== '');
  });
  protected readonly lines = computed(() =>
    this.taken().pins.map(({ id, picture, text }, i) => ({
      id,
      number: i + 1,
      on: drawn(this.nameOf(picture)),
      text,
    })),
  );

  protected nameOf(index: number): string {
    const page = this.taken().pages[index];
    return page ? page.name.trim() || page.address : '';
  }

  protected pinsOn(device: Device) {
    const { pins, shown } = this.taken();
    return pins
      .map((pin: PinDraft, i) => ({ ...pin, number: i + 1 }))
      .filter((pin) => pin.picture === shown && pin.device === device);
  }

  protected add(device: Device, where: { x: number; y: number }): number {
    return this.annotations.add(this.path(), { picture: this.taken().shown, device, ...where });
  }

  /** The page of the pin whose words they write. */
  protected turnTo(id: number): void {
    const pin = this.taken().pins.find((one) => one.id === id);
    if (pin) this.annotations.change(this.path(), { shown: pin.picture });
  }

  protected drop(): void {
    this.annotations.drop(this.path()).catch(console.error);
  }

  protected async send(): Promise<void> {
    this.sending.set(true);
    this.refusal.set(undefined);
    const why = await this.annotations.send(this.path()).then(refusalOf, (): PlainKey => 'ask.broken');
    this.sending.set(false);
    this.refusal.set(why);
    if (!why) this.sent.emit();
  }
}
