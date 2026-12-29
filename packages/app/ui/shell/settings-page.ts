import { Component, computed, effect, inject, signal } from '@angular/core';
import type { Display, GateSeen, Language, Signal, Theme } from '../../electron/api';
import { Button } from '../kit/button';
import { type Choice, Choices, Slider, Toggle } from '../kit/inputs';
import { Card } from '../kit/surfaces';
import { type Tab, Tabs } from '../kit/tabs';
import type { PlainKey } from '../text/en';
import { valueText } from '../text/identity';
import { T, Translator } from '../text/translator';
import { Alerts } from './alerts';
import { CostsSettings } from './costs-settings';
import { IdentityPanel } from './identity-panel';
import { BRIDGE, Preferences } from './preferences';
import { refusalOf } from './requests';
import { Signature } from './signature';
import { Workbench } from './workbench';

/** What the person sets for the app, and for the project they come from. */
@Component({
  selector: 'dp-settings-page',
  imports: [Button, Card, Choices, CostsSettings, IdentityPanel, Signature, Slider, T, Tabs, Toggle],
  host: { class: 'content' },
  template: `
    <header class="header project-head">
      <div class="project-line">
        <h1>{{ 'settings.title' | t }}</h1>
        <button dpButton class="where-button" (click)="workbench.isSettings.set(false)">
          {{ 'settings.close' | t }}
        </button>
      </div>
      <dp-tabs [label]="'settings.title' | t" [tabs]="tabs()" [(active)]="active" />
    </header>
    <main class="main">
      <div class="settings" role="tabpanel" [attr.aria-label]="label()">
        @switch (active()) {
          @case ('appearance') {
            <dp-card class="settings-card">
              <dp-choices
                [label]="'settings.theme' | t"
                [options]="themes()"
                [value]="preferences.theme()"
                (valueChange)="setTheme($event)"
              />
              <dp-choices
                [label]="'settings.language' | t"
                [options]="languages"
                [value]="preferences.language()"
                (valueChange)="setLanguage($event)"
              />
              <dp-choices
                [label]="'settings.display' | t"
                [options]="displays()"
                [value]="preferences.display()"
                (valueChange)="setDisplay($event)"
              />
              <p class="hint">{{ 'settings.display.when' | t }}</p>
            </dp-card>
          }
          @case ('sounds') {
            @if (alerts.all(); as said) {
              <dp-card class="settings-card">
                <div class="settings-line">
                  <dp-toggle
                    [label]="'settings.sounds.on' | t"
                    [on]="said.sounds"
                    (onChange)="alerts.change({ sounds: $event })"
                  />
                  <dp-slider
                    class="settings-volume"
                    [label]="'settings.volume' | t"
                    [value]="said.volume"
                    (valueChange)="alerts.change({ volume: $event })"
                  />
                </div>
                <h2 class="overline settings-rule">{{ 'settings.events' | t }}</h2>
                <ul class="settings-events">
                  @for (event of events; track event.signal) {
                    <li class="settings-line">
                      <dp-toggle
                        [label]="event.label | t"
                        [on]="said.events[event.signal]"
                        (onChange)="alerts.turn(event.signal, $event)"
                      />
                      <button
                        dpButton
                        icon="sound"
                        [attr.aria-label]="'settings.listen.to' | t: { event: (event.label | t) }"
                        (click)="alerts.listen(event.signal)"
                      >
                        {{ 'settings.listen' | t }}
                      </button>
                    </li>
                  }
                </ul>
                <h2 class="overline settings-rule">{{ 'settings.notices' | t }}</h2>
                <dp-toggle
                  [label]="'settings.notices.on' | t"
                  [hint]="'settings.notices.hint' | t"
                  [on]="said.notices"
                  (onChange)="alerts.change({ notices: $event })"
                />
              </dp-card>
            }
          }
          @case ('costs') {
            <dp-costs-settings />
          }
          @case ('gates') {
            <dp-card class="settings-card">
              <p class="hint">{{ 'settings.gates.hint' | t: { name: workbench.current()?.name ?? '' } }}</p>
              @if (refusal(); as refusal) {
                <p class="failed" role="alert">{{ refusal | t }}</p>
              }
              @for (gate of gates(); track gate.name) {
                <dp-toggle
                  [label]="nameOf(gate)"
                  [hint]="aboutOf(gate)"
                  [on]="gate.isOn"
                  (onChange)="turn(gate, $event)"
                />
              }
            </dp-card>
          }
          @case ('project') {
            @if (workbench.current(); as project) {
              <dp-identity-panel [path]="project.path" (openKit)="workbench.isSettings.set(false)" />
            }
          }
          @case ('about') {
            <dp-card class="settings-card">
              <p>
                <strong>Dummy-Proof {{ version() }}</strong>
                @if (version().startsWith('0.')) {
                  <span> · {{ 'settings.about.beta' | t }}</span>
                }
              </p>
              <p>
                {{ 'settings.about.versions' | t }}
                <a [href]="versions" target="_blank" rel="noopener">{{ 'settings.about.see' | t }}</a>
              </p>
              <p>{{ 'settings.about.agent' | t }}</p>
              <p>{{ 'settings.about.private' | t }}</p>
              <p>
                {{ 'settings.about.license' | t }}
                <a href="https://polyformproject.org/licenses/strict/1.0.0" target="_blank" rel="noopener"
                  >{{ license }}</a
                >
              </p>
            </dp-card>
          }
        }
      </div>
    </main>
    <footer class="footer">
      <span>{{ 'shell.promise' | t }}</span>
      <dp-signature />
    </footer>
  `,
})
export class SettingsPage {
  protected readonly workbench = inject(Workbench);
  protected readonly preferences = inject(Preferences);
  protected readonly alerts = inject(Alerts);
  private readonly bridge = inject(BRIDGE);
  private readonly translator = inject(Translator);
  protected readonly active = signal(inject(Workbench).takeSettingsTab());
  protected readonly gates = signal<GateSeen[]>([]);
  protected readonly refusal = signal<PlainKey | undefined>(undefined);
  protected readonly version = signal('');
  protected readonly events: { signal: Signal; label: PlainKey }[] = [
    { signal: 'done', label: 'settings.event.done' },
    { signal: 'turn', label: 'settings.event.turn' },
    { signal: 'waits', label: 'settings.event.waits' },
    { signal: 'blocked', label: 'settings.event.blocked' },
  ];
  /** Opened in the browser of the person: the app itself asks the network nothing. */
  protected readonly versions = 'https://github.com/jul6art/dummy-proof/releases';
  /** Its name is the same everywhere. */
  protected readonly license = 'PolyForm Strict 1.0.0';
  /** Each one in its own words, for who does not read the other. */
  protected readonly languages: Choice[] = [
    { value: 'en', label: 'English' },
    { value: 'fr', label: 'Français' },
  ];
  protected readonly themes = computed((): Choice[] => [
    { value: 'system', label: this.translator.text('settings.theme.system') },
    { value: 'dark', label: this.translator.text('settings.theme.dark') },
    { value: 'light', label: this.translator.text('settings.theme.light') },
  ]);
  protected readonly displays = computed((): Choice[] => [
    {
      value: 'modern',
      label: this.translator.text('settings.display.modern'),
      about: this.translator.text('settings.display.modern.about'),
    },
    {
      value: 'classic',
      label: this.translator.text('settings.display.classic'),
      about: this.translator.text('settings.display.classic.about'),
    },
  ]);
  /** The ones of a project are there when one is behind. */
  protected readonly tabs = computed((): Tab[] => {
    const t = (key: PlainKey) => this.translator.text(key);
    return [
      { id: 'appearance', label: t('settings.appearance') },
      { id: 'sounds', label: t('settings.sounds') },
      { id: 'costs', label: t('settings.costs') },
      ...(this.workbench.current()?.progress
        ? [
            { id: 'gates', label: t('field.gates') },
            { id: 'project', label: t('settings.project') },
          ]
        : []),
      { id: 'about', label: t('settings.about') },
    ];
  });
  protected readonly label = computed(() => this.tabs().find(({ id }) => id === this.active())?.label);

  constructor() {
    this.bridge.version().then((version) => this.version.set(version), console.error);
    effect(() => {
      const path = this.workbench.current()?.path;
      if (path === undefined || this.active() !== 'gates') return;
      // Somebody else can write in the sheet.
      this.workbench.changesOf(path);
      this.read(path);
    });
  }

  protected nameOf({ name, label }: GateSeen): string {
    return label ? this.translator.own(label) : valueText('gates', name, this.translator);
  }

  protected aboutOf({ name, about }: GateSeen): string {
    if (about) return this.translator.own(about);
    return name === 'secrets' ? this.translator.text('about.gates.secrets') : '';
  }

  protected setTheme(theme: string): void {
    void this.preferences.change({ theme: theme as Theme });
  }

  protected setLanguage(language: string): void {
    void this.preferences.change({ language: language as Language });
  }

  protected setDisplay(display: string): void {
    void this.preferences.change({ display: display as Display });
  }

  protected async turn({ name }: GateSeen, isOn: boolean): Promise<void> {
    const path = this.workbench.current()?.path;
    if (path === undefined) return;
    const on = this.gates().flatMap((gate) => ((gate.name === name ? isOn : gate.isOn) ? [gate.name] : []));
    // The usual one is there unless somebody says so.
    const words = on.includes('secrets') ? on : ['none', ...on];
    const outcome = await this.bridge.fillField(path, 'gates', words.join(', ')).catch(console.error);
    this.refusal.set(outcome ? refusalOf(outcome) : 'identity.failed');
    this.read(path);
  }

  private read(path: string): void {
    this.bridge.gates(path).then((gates) => this.gates.set(gates), console.error);
  }
}
