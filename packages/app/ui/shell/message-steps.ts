import { Component, computed, inject, input, signal } from '@angular/core';
import { Button } from '../kit/button';
import type { agentNames } from '../text/agents';
import { T, Translator } from '../text/translator';
import { isMac, stepOf } from './quick-keys';
import type { SessionTerminal } from './session-terminal';

const steps = [
  { id: 'previous', name: 'session.message.previous', icon: 'arrow-up', keys: '↑', shortcut: 'ArrowUp' },
  { id: 'next', name: 'session.message.next', icon: 'arrow-down', keys: '↓', shortcut: 'ArrowDown' },
] as const;

/** From a message of the person to another one, in the conversation that the agent keeps: it writes a lot between two. */
@Component({
  selector: 'dp-message-steps',
  imports: [Button, T],
  host: { class: 'message-steps', '(window:keydown)': 'type($event)' },
  template: `
    @for (one of buttons(); track one.id) {
      <span class="quick">
        <!-- Not disabled for the browser: the keyboard has to come to it, to be told why. -->
        <button
          dpButton
          [icon]="one.icon"
          [attr.aria-disabled]="one.why ? true : null"
          [attr.aria-describedby]="'step-' + one.id"
          [attr.aria-keyshortcuts]="one.shortcut"
          (click)="go(one.id)"
        >
          {{ one.name | t }}
        </button>
        <span class="quick-why" role="tooltip" [id]="'step-' + one.id">
          {{ one.why ?? one.does }}
          <kbd>{{ one.keys }}</kbd>
        </span>
      </span>
    }
    @if (isMissed()) {
      <span class="failed" role="alert">
        {{ 'session.message.missed' | t: { name: agent().name, keys: agent().messages?.names ?? '' } }}
      </span>
    }
  `,
})
export class MessageSteps {
  readonly session = input.required<SessionTerminal>();
  readonly agent = input.required<Pick<(typeof agentNames)['codex'], 'name' | 'messages'>>();
  protected readonly isMissed = signal(false);
  private readonly translator = inject(Translator);

  protected readonly buttons = computed(() =>
    steps.map((one) => ({
      ...one,
      does:
        one.id === 'next'
          ? this.translator.text('session.message.next.does')
          : this.translator.text('session.message.previous.does', { name: this.agent().name }),
      why: this.whyNot(one.id),
      keys: this.translator.text(isMac ? 'quick.keys.mac' : 'quick.keys', { n: one.keys }),
      shortcut: `${isMac ? 'Meta' : 'Control+Shift'}+${one.shortcut}`,
    })),
  );

  private whyNot(step: 'previous' | 'next'): string | undefined {
    const { name, messages } = this.agent();
    if (!messages) return this.translator.text('session.message.never', { name });
    // Line after line, there is nothing to open: the terminal has it all, and the agent no key for it.
    if (!this.session().isWhole()) return this.translator.text('session.message.classic');
    const isAfterAll = step === 'next' && !this.session().conversation.isOpen();
    return isAfterAll ? this.translator.text('session.message.last') : undefined;
  }

  /** In a field of the page, these keys move in its text. The one of the terminal leaves them. */
  protected type(event: KeyboardEvent): void {
    const step = stepOf(event);
    const { target } = event;
    const isField = target instanceof Element && target.matches('input, textarea, [contenteditable]');
    if (!step || (isField && !target.closest('.terminal-host'))) return;
    event.preventDefault();
    this.go(step);
  }

  protected go(step: 'previous' | 'next'): void {
    if (this.whyNot(step)) return;
    const session = this.session();
    // Escape is for the agent then: it comes back to the message that the person was writing.
    session.focus();
    this.isMissed.set(false);
    session.conversation.go(step).then(
      (isThere) => this.isMissed.set(!isThere),
      (error) => console.error(error),
    );
  }
}
