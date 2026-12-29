import { Component, computed, inject, signal } from '@angular/core';
import { Box } from '../kit/box';
import { Button } from '../kit/button';
import { Choices, Field, Slider, Toggle } from '../kit/inputs';
import { Meter } from '../kit/meter';
import { StageRail } from '../kit/stage-rail';
import { Badge, Card, Chip } from '../kit/surfaces';
import { Tabs } from '../kit/tabs';
import { T, Translator } from '../text/translator';

/** Every base component on one page. For development and its tests: an installed app never goes to it. */
@Component({
  selector: 'dp-components-page',
  imports: [Badge, Box, Button, Card, Chip, Choices, Field, Meter, Slider, StageRail, T, Tabs, Toggle],
  host: { class: 'components' },
  template: `
    <section class="row" data-component="button">
      <button dpButton="primary" icon="plus">{{ 'demo.sign' | t }}</button>
      <button dpButton icon="help">{{ 'demo.where' | t }}</button>
      <button dpButton="danger" icon="stop">{{ 'demo.stop' | t }}</button>
    </section>
    <section class="row" data-component="chip">
      <dp-chip>{{ 'demo.batch' | t }}</dp-chip>
      <dp-chip tone="text">{{ 'stage.development' | t }}</dp-chip>
      <dp-chip tone="accent">{{ 'box.current' | t }}</dp-chip>
      <dp-chip tone="ok">{{ 'demo.connections' | t }}</dp-chip>
      <dp-chip tone="bad">{{ 'demo.finding' | t }}</dp-chip>
    </section>
    <section class="row" data-component="badge">
      <dp-badge>{{ 'choices.recommended' | t }}</dp-badge>
    </section>
    <section data-component="card">
      <dp-card>
        <h2>{{ 'demo.batch' | t }}</h2>
        <code>148 / 148</code>
      </dp-card>
    </section>
    <section data-component="field">
      <dp-field [label]="'demo.name' | t" [placeholder]="'demo.name.hint' | t" [(value)]="name" />
    </section>
    <section data-component="choices">
      <dp-choices [label]="'demo.theme' | t" [options]="themes()" [(value)]="theme" />
    </section>
    <section class="stack" data-component="box">
      <dp-box state="ok" [title]="'demo.box.ok' | t" [proof]="'demo.box.ok.proof' | t" />
      <dp-box state="current" [title]="'demo.box.current' | t" [proof]="'demo.box.current.proof' | t" />
      <dp-box state="failed" [title]="'demo.box.failed' | t" [proof]="'demo.box.failed.proof' | t" />
      <dp-box state="todo" [title]="'demo.box.todo' | t" [proof]="'demo.box.todo.proof' | t" />
    </section>
    <section data-component="toggle">
      <dp-toggle [label]="'demo.sounds' | t" [hint]="'demo.sounds.hint' | t" [(on)]="sounds" />
    </section>
    <section data-component="slider">
      <dp-slider [label]="'demo.volume' | t" [(value)]="volume" />
    </section>
    <section data-component="tabs">
      <dp-tabs [label]="'demo.settings' | t" [tabs]="tabs()" [(active)]="tab" />
    </section>
    <section class="stack" data-component="stage-rail">
      <dp-stage-rail [current]="4" />
      <dp-stage-rail short [current]="4" />
      <dp-stage-rail [current]="4" asIs />
      <dp-stage-rail short [current]="4" asIs />
    </section>
    <section data-component="meter">
      <dp-meter [label]="'demo.plan' | t" [value]="38" />
    </section>
  `,
})
export class ComponentsPage {
  private readonly translator = inject(Translator);
  protected readonly name = signal('');
  protected readonly theme = signal('dark');
  protected readonly sounds = signal(true);
  protected readonly volume = signal(60);
  protected readonly tab = signal('sounds');
  protected readonly themes = computed(() => [
    { value: 'dark', label: this.translator.text('demo.theme.dark') },
    { value: 'light', label: this.translator.text('demo.theme.light') },
    { value: 'system', label: this.translator.text('demo.theme.system'), recommended: true },
  ]);
  protected readonly tabs = computed(() => [
    { id: 'sounds', label: this.translator.text('demo.sounds') },
    { id: 'costs', label: this.translator.text('demo.costs') },
    { id: 'gates', label: this.translator.text('demo.gates') },
  ]);
}
