import { Component, computed, inject, signal } from '@angular/core';
import type { Project, Signal } from '../../electron/api';
import { Button } from '../kit/button';
import { Icon } from '../kit/icon';
import { Mark } from '../kit/mark';
import { railOf, StageRail, stages } from '../kit/stage-rail';
import type { PlainKey } from '../text/en';
import { T, Translator } from '../text/translator';
import { drawn } from '../text/written';
import { Alerts } from './alerts';
import { GaugesPanel } from './gauges';
import { Preferences } from './preferences';
import { Workbench } from './workbench';

@Component({
  selector: 'dp-column',
  imports: [Button, GaugesPanel, Icon, Mark, StageRail, T],
  template: `
    <nav class="column" [class.column-own]="workbench.own" [attr.aria-label]="'projects.title' | t">
      <div class="brand"><dp-mark [size]="26" />Dummy-Proof</div>
      @if (!workbench.own) {
      <button dpButton="primary" icon="plus" (click)="workbench.leave()">{{ 'projects.new' | t }}</button>
      <label class="search ring">
        <dp-icon name="search" />
        <span class="unseen">{{ 'projects.search' | t }}</span>
        <input type="search" [placeholder]="'projects.search' | t" (input)="search.set(box.value)" #box />
      </label>
      <div class="projects">
        <h2 class="overline" id="current-projects">{{ 'projects.current' | t }}</h2>
        <ul aria-labelledby="current-projects">
          @for (project of shown(); track project.path) {
            <li>
              @if (project.progress; as progress) {
                <button
                  type="button"
                  class="project"
                  [class.project-current]="project === workbench.current()"
                  [attr.aria-current]="project === workbench.current() ? 'page' : null"
                  [title]="project.path"
                  (click)="workbench.open(project.path)"
                >
                  <strong>{{ project.name }}</strong>
                  @if (alerts.markOf(project.path); as mark) {
                    <span class="project-mark" [class.project-mark-bad]="mark === 'blocked'">{{ marks[mark] | t }}</span>
                  }
                  <span class="project-where">{{ where(project) }}</span>
                  @if (project.isApart) {
                    <span class="project-where">{{ 'project.apart' | t }}</span>
                  }
                  <dp-stage-rail short [current]="railOf(progress)" [asIs]="progress.isAsIs === true" />
                </button>
              } @else {
                <div class="project project-missing" [title]="project.path">
                  <strong>{{ project.name }}</strong>
                  <span class="project-where">{{ 'projects.missing' | t }}</span>
                  <button
                    dpButton
                    [attr.aria-label]="'projects.forget.one' | t: { name: project.name }"
                    (click)="workbench.forget(project.path)"
                  >
                    {{ 'projects.forget' | t }}
                  </button>
                </div>
              }
            </li>
          }
        </ul>
        @if (shown()?.length === 0) {
          <p class="projects-none">{{ (search() ? 'projects.unmatched' : 'projects.none') | t }}</p>
        }
      </div>
      }
      @if (workbench.current()?.progress) {
        <dp-gauges />
      }
      <div class="column-foot">
        <button
          dpButton
          icon="sun"
          class="button-icon"
          [attr.aria-label]="'shell.theme' | t"
          (click)="preferences.changeTheme()"
        ></button>
        <button
          dpButton
          class="button-icon"
          [attr.aria-label]="('shell.language.short' | t) + ' · ' + ('shell.language' | t)"
          (click)="preferences.changeLanguage()"
        >
          {{ 'shell.language.short' | t }}
        </button>
        <button
          dpButton
          [icon]="alerts.hasSounds() ? 'sound' : 'sound-off'"
          class="button-icon"
          [attr.aria-label]="(alerts.hasSounds() ? 'shell.mute' : 'shell.unmute') | t"
          (click)="alerts.change({ sounds: !alerts.hasSounds() })"
        ></button>
        <button
          dpButton
          icon="sliders"
          class="button-icon"
          [class.button-on]="workbench.isSettings()"
          [attr.aria-label]="'settings.title' | t"
          (click)="workbench.isSettings.set(!workbench.isSettings())"
        ></button>
      </div>
    </nav>
  `,
})
export class Column {
  protected readonly alerts = inject(Alerts);
  protected readonly marks: Record<Signal, PlainKey> = {
    done: 'mark.done',
    turn: 'mark.turn',
    waits: 'mark.waits',
    blocked: 'mark.blocked',
  };
  protected readonly preferences = inject(Preferences);
  protected readonly workbench = inject(Workbench);
  protected readonly search = signal('');
  protected readonly railOf = railOf;
  protected readonly shown = computed(() => {
    const words = this.search().trim().toLocaleLowerCase();
    return this.workbench.projects()?.filter(({ name }) => name.toLocaleLowerCase().includes(words));
  });
  private readonly translator = inject(Translator);

  protected where({ progress }: Project): string {
    const name = progress && stages[progress.stage];
    if (!name) return '';
    const { stage, batch, isDelivered, small, isIdle } = progress;
    if (small) return this.translator.text('project.where', { n: stage, stage: drawn(small.title) });
    if (isDelivered) return this.translator.text('project.delivered');
    if (isIdle) return this.translator.text('project.where.idle', { n: stage });
    return batch
      ? this.translator.text('project.where.batch', { n: stage, ...batch })
      : this.translator.text('project.where', {
          n: stage,
          stage: this.translator.text(name).toLocaleLowerCase(),
        });
  }
}
