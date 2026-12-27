import { Component, inject, input, output, signal } from '@angular/core';
import type { DemoAct, DemoSeen } from '../../electron/api';
import { Button } from '../kit/button';
import { Card } from '../kit/surfaces';
import { T, Translator } from '../text/translator';
import { drawn } from '../text/written';
import { BRIDGE } from './preferences';

/** Where the product answers on this computer, and who goes in it: at hand, and not asked again. */
@Component({
  selector: 'dp-demo-page',
  imports: [Button, Card, T],
  host: { class: 'demo' },
  template: `
    <h2>{{ 'local.title' | t }}</h2>
    @if (!seen().isUp) {
      <p role="status">{{ 'local.down' | t }}</p>
    }
    @if (failure(); as name) {
      <p class="failed" role="alert">{{ 'local.failed' | t: { name: drawn(name) } }}</p>
    }
    <div class="demo-cards">
      <dp-card class="demo-card">
        <h3 class="overline">{{ 'local.addresses' | t }}</h3>
        @for (one of seen().addresses; track one.name) {
          <div class="demo-row" role="group" [attr.aria-label]="drawn(one.name)">
            <p>
              <strong>{{ drawn(one.name) }}</strong>
              <span class="demo-value">{{ drawn(one.address) }}</span>
            </p>
            <button dpButton icon="screen" (click)="preview.emit(one.address)">{{ 'local.preview' | t }}</button>
            <button
              dpButton
              icon="external"
              class="button-icon"
              [attr.aria-label]="'preview.outside' | t"
              [title]="'preview.outside' | t"
              (click)="act('outside', one.name)"
            ></button>
            <button
              dpButton
              icon="copy"
              class="button-icon"
              [attr.aria-label]="'preview.copy' | t"
              [title]="'preview.copy' | t"
              (click)="act('copy-address', one.name)"
            ></button>
          </div>
        } @empty {
          <p class="hint">{{ 'local.addresses.none' | t }}</p>
        }
      </dp-card>
      <dp-card class="demo-card">
        <h3 class="overline">{{ 'local.accounts' | t }}</h3>
        @for (one of seen().accounts; track one.role) {
          <div class="demo-row" role="group" [attr.aria-label]="drawn(one.role)">
            <p>
              <strong>{{ drawn(one.role) }}</strong>
              <span class="demo-value">{{ drawn(one.login) }}</span>
            </p>
            @if (seen().canSignIn) {
              <button dpButton icon="arrow-right" [disabled]="isBusy()" (click)="act('sign-in', one.role)">
                {{ 'local.sign-in' | t }}
              </button>
            }
            <button
              dpButton
              icon="copy"
              class="button-icon"
              [attr.aria-label]="'local.copy.login' | t"
              [title]="'local.copy.login' | t"
              (click)="act('copy-login', one.role)"
            ></button>
            <button
              dpButton
              icon="lock"
              class="button-icon"
              [attr.aria-label]="'local.copy.password' | t"
              [title]="'local.copy.password' | t"
              (click)="act('copy-password', one.role)"
            ></button>
          </div>
        } @empty {
          <p class="hint">{{ 'local.accounts.none' | t }}</p>
        }
      </dp-card>
    </div>
    <p class="hint">{{ 'local.promise' | t }}</p>
    <p class="unseen" role="status">{{ copied() }}</p>
  `,
})
export class DemoPage {
  readonly path = input.required<string>();
  readonly seen = input.required<DemoSeen>();
  /** They want a page in the app. */
  readonly preview = output<string>();
  /** They are signed in, on the page of the product. */
  readonly signedIn = output<void>();
  protected readonly drawn = drawn;
  protected readonly isBusy = signal(false);
  /** The one that could not be done, by its name. */
  protected readonly failure = signal('');
  /** For who does not see that a copy was made. */
  protected readonly copied = signal('');
  private readonly bridge = inject(BRIDGE);
  private readonly translator = inject(Translator);

  protected async act(act: DemoAct, name: string): Promise<void> {
    const path = this.path();
    this.failure.set('');
    this.copied.set('');
    this.isBusy.set(act === 'sign-in');
    const isDone = await this.bridge.actOnDemo(path, act, name).catch(() => false);
    this.isBusy.set(false);
    if (path !== this.path()) return;
    if (!isDone) this.failure.set(name);
    else if (act === 'sign-in') this.signedIn.emit();
    else if (act !== 'outside') this.copied.set(this.translator.text('local.copied', { name: drawn(name) }));
  }
}
