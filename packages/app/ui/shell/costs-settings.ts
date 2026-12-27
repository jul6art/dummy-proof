import { Component, computed, inject, signal } from '@angular/core';
import type { CostSettings, Depth } from '../../electron/api';
import { Button } from '../kit/button';
import { type Choice, Choices, Field, Toggle } from '../kit/inputs';
import { Card } from '../kit/surfaces';
import { T, Translator } from '../text/translator';
import { BRIDGE } from './preferences';
import { RolesTable } from './roles-table';

/** The day of the estimates that are written beside each choice. A real project will give better ones. */
const estimated = Date.UTC(2026, 11, 27);

/** What the person lets the agents use. None of it takes a box out of a gate. */
@Component({
  selector: 'dp-costs-settings',
  imports: [Button, Card, Choices, Field, RolesTable, T, Toggle],
  template: `
    @if (costs(); as said) {
      <dp-card class="settings-card">
        <p class="hint">{{ 'costs.hint' | t }}</p>
        @if (hasFailed()) {
          <p class="failed" role="alert">{{ 'costs.failed' | t }}</p>
        }
        <dp-choices
          [label]="'costs.proposals' | t"
          [options]="proposals()"
          [value]="said.proposals + ''"
          (valueChange)="change({ proposals: +$event })"
        />
        <dp-choices
          [label]="'costs.depth' | t"
          [options]="depths()"
          [value]="said.depth"
          (valueChange)="setDepth($event)"
        />
        <dp-toggle
          [label]="'costs.drafters' | t"
          [hint]="'costs.drafters.hint' | t"
          [on]="said.hasDrafters"
          (onChange)="change({ hasDrafters: $event })"
        />
        <p class="hint">{{ 'costs.estimated' | t: { date: day } }}</p>
        <h2 class="overline settings-rule">{{ 'costs.line' | t }}</h2>
        <p class="hint">{{ 'costs.line.hint' | t }}</p>
        <div class="settings-line settings-command">
          <dp-field [label]="'costs.line.command' | t" [value]="typed() ?? said.statusLine" (valueChange)="typed.set($event)" />
          <button dpButton [disabled]="(typed() ?? said.statusLine) === said.statusLine" (click)="keepLine()">
            {{ 'costs.line.keep' | t }}
          </button>
        </div>
        <dp-roles-table class="settings-roles" />
      </dp-card>
    }
  `,
})
export class CostsSettings {
  private readonly bridge = inject(BRIDGE);
  private readonly translator = inject(Translator);
  protected readonly costs = signal<CostSettings | undefined>(undefined);
  protected readonly hasFailed = signal(false);
  /** A command that is half typed is not one to run. */
  protected readonly typed = signal<string | undefined>(undefined);
  protected readonly proposals = computed((): Choice[] => {
    const { translator } = this;
    return [
      { value: '3', label: '3', about: translator.text('costs.proposals.3'), recommended: true },
      { value: '4', label: '4', about: translator.text('costs.proposals.4') },
      { value: '5', label: '5', about: translator.text('costs.proposals.5') },
    ];
  });
  protected readonly depths = computed((): Choice[] => {
    const t = this.translator;
    return [
      { value: 'light', label: t.text('costs.depth.light'), about: t.text('costs.depth.light.about') },
      {
        value: 'standard',
        label: t.text('costs.depth.standard'),
        about: t.text('costs.depth.standard.about'),
        recommended: true,
      },
      { value: 'deep', label: t.text('costs.depth.deep'), about: t.text('costs.depth.deep.about') },
    ];
  });

  constructor() {
    this.bridge.readCosts().then((costs) => this.costs.set(costs), console.error);
  }

  protected get day(): string {
    return this.translator.day(estimated);
  }

  protected setDepth(depth: string): void {
    void this.change({ depth: depth as Depth });
  }

  protected async keepLine(): Promise<void> {
    await this.change({ statusLine: (this.typed() ?? '').trim() });
    if (!this.hasFailed()) this.typed.set(undefined);
  }

  protected async change(part: Partial<CostSettings>): Promise<void> {
    const before = this.costs();
    if (!before) return;
    const asked = { ...before, ...part };
    this.costs.set(asked);
    try {
      await this.bridge.saveCosts(asked);
      this.hasFailed.set(false);
    } catch (error) {
      console.error(error);
      this.hasFailed.set(true);
      if (this.costs() === asked) this.costs.set(before);
    }
  }
}
