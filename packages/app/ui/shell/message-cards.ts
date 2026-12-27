import { Component, computed, effect, inject, input, output, signal } from '@angular/core';
import type { Mail, Other } from '../../electron/api';
import { Button } from '../kit/button';
import { Icon } from '../kit/icon';
import { Card, Chip } from '../kit/surfaces';
import { T } from '../text/translator';
import { drawn } from '../text/written';
import { BRIDGE } from './preferences';
import { Workbench } from './workbench';

/** What went from this project to another one, and what came: with who it is from, until the person has seen it. */
@Component({
  selector: 'dp-message-cards',
  imports: [Button, Card, Chip, Icon, T],
  host: { class: 'mails' },
  template: `
    @for (one of seen(); track one.id) {
      <dp-card class="mail" role="group" [attr.aria-label]="(one.isMine ? 'message.sent' : 'message.received') | t">
        <div class="mail-head">
          <dp-icon name="message" />
          <div class="mail-title">
            <span class="overline">{{ (one.isMine ? 'message.sent' : 'message.received') | t }}</span>
            <h2>{{ (one.isMine ? 'message.sent.to' : 'message.from') | t: { name: drawn(one.other.name) } }}</h2>
          </div>
          <dp-chip>{{
            (one.isMine ? (one.isDelivered ? 'message.delivered' : 'message.waits') : 'message.information') | t
          }}</dp-chip>
        </div>
        <p class="mail-text">{{ drawn(one.text) }}</p>
        <div class="mail-acts">
          <button dpButton (click)="close(one.id)">{{ 'message.read' | t }}</button>
          @if (!one.isMine) {
            <button dpButton icon="message" (click)="answer(one)">{{ 'message.reply' | t }}</button>
          }
        </div>
      </dp-card>
    }
  `,
})
export class MessageCards {
  readonly path = input.required<string>();
  /** They want to write back. */
  readonly reply = output<Other>();
  protected readonly drawn = drawn;
  private readonly mails = signal<readonly Mail[]>([]);
  private readonly bridge = inject(BRIDGE);
  protected readonly seen = computed(() =>
    this.mails().map((one) => {
      const isMine = one.from.path === this.path();
      return { ...one, isMine, other: isMine ? one.to : one.from };
    }),
  );

  constructor() {
    const workbench = inject(Workbench);
    effect((clean) => {
      const path = this.path();
      workbench.changesOf(path);
      let isOver = false;
      clean(() => {
        isOver = true;
      });
      this.bridge
        .messages(path)
        .catch((): Mail[] => [])
        .then((mails) => {
          if (!isOver) this.mails.set(mails);
        });
    });
  }

  protected close(id: string): void {
    this.mails.update((all) => all.filter((one) => one.id !== id));
    this.bridge.closeMessage(this.path(), id).catch(console.error);
  }

  protected answer({ id, other }: Mail & { other: Other }): void {
    this.close(id);
    this.reply.emit(other);
  }
}
