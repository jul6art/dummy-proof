import { Component, computed, inject, signal } from '@angular/core';
import type { CostSettings, Depth, Mean, Measured } from '../../electron/api';
import { Button } from '../kit/button';
import { type Choice, Choices, Field, Toggle } from '../kit/inputs';
import { Card } from '../kit/surfaces';
import { T, Translator } from '../text/translator';
import { BRIDGE } from './preferences';
import { RolesTable } from './roles-table';

/** The day of the estimates that are written beside each choice. A real project will give better ones. */
const estimated = Date.UTC(2026, 11, 27);

/** A sentence of what something has cost on average. */
type MeanKey = `costs.measured.${'proposals' | 'batch' | 'drafters' | 'alone'}`;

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
          [hint]="('costs.drafters.hint' | t) + drafters()"
          [on]="said.hasDrafters"
          (onChange)="change({ hasDrafters: $event })"
        />
        <p class="hint">{{ 'costs.estimated' | t: { date: day } }}@if (isMeasured()) { {{ 'costs.measured' | t }}}</p>
        <h2 class="overline settings-rule">{{ 'costs.line' | t }}</h2>
        <p class="hint">{{ 'costs.line.hint' | t }}</p>
        @if (isStrange()) {
          <p class="failed" role="status">{{ 'costs.line.strange' | t }}</p>
        }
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
  /** A status line was kept, and the app does not know it for one of theirs. */
  protected readonly isStrange = signal(false);
  /** A command that is half typed is not one to run. */
  protected readonly typed = signal<string | undefined>(undefined);
  protected readonly proposals = computed((): Choice[] => {
    const { translator } = this;
    return [
      { value: '3', label: '3', about: translator.text('costs.proposals.3'), recommended: true },
      { value: '4', label: '4', about: this.more(1) ?? translator.text('costs.proposals.4') },
      { value: '5', label: '5', about: this.more(2) ?? translator.text('costs.proposals.5') },
    ];
  });
  protected readonly depths = computed((): Choice[] => {
    const t = this.translator;
    return [
      {
        value: 'light',
        label: t.text('costs.depth.light'),
        about: t.text('costs.depth.light.about') + this.batch('light'),
      },
      {
        value: 'standard',
        label: t.text('costs.depth.standard'),
        about: t.text('costs.depth.standard.about') + this.batch('standard'),
        recommended: true,
      },
      {
        value: 'deep',
        label: t.text('costs.depth.deep'),
        about: t.text('costs.depth.deep.about') + this.batch('deep'),
      },
    ];
  });

  /** What it has cost on the projects of the person, by the choices they made. */
  private readonly measured = signal<Measured | undefined>(undefined);
  protected readonly isMeasured = computed(() => {
    const { depths = {}, ...others } = this.measured() ?? {};
    return Object.keys(depths).length + Object.keys(others).length > 0;
  });
  protected readonly drafters = computed(() => {
    const { withDrafters, alone } = this.measured() ?? {};
    return this.said('costs.measured.drafters', withDrafters) + this.said('costs.measured.alone', alone);
  });

  /** As a sentence after another one, or nothing when nobody has measured it. */
  private said(key: MeanKey, mean: Mean | undefined): string {
    return mean ? ` ${this.meanOf(key, mean)}` : '';
  }

  private meanOf(key: MeanKey, { amount, projects }: Mean): string {
    const { translator } = this;
    const from =
      projects === 1
        ? translator.text('costs.projects.one')
        : translator.text('costs.projects', { count: projects });
    return translator.text(key, { amount: translator.dollars(amount), projects: from });
  }

  private batch(depth: Depth): string {
    return this.said('costs.measured.batch', this.measured()?.depths[depth]);
  }

  /** What more proposals cost, by what one of them has cost. */
  private more(count: number): string | undefined {
    const one = this.measured()?.proposal;
    return one && this.meanOf('costs.measured.proposals', { ...one, amount: one.amount * count });
  }

  constructor() {
    this.bridge.measuredCosts().then((measured) => this.measured.set(measured), console.error);
    this.bridge.readCosts().then(({ costs, isStrange }) => {
      this.costs.set(costs);
      this.isStrange.set(isStrange);
    }, console.error);
  }

  protected get day(): string {
    return this.translator.day(estimated);
  }

  protected setDepth(depth: string): void {
    void this.change({ depth: depth as Depth });
  }

  protected async keepLine(): Promise<void> {
    await this.change({ statusLine: (this.typed() ?? '').trim() });
    if (this.hasFailed()) return;
    this.typed.set(undefined);
    this.isStrange.set(false);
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
