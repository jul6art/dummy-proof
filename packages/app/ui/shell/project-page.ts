import { Component, computed, inject, input } from '@angular/core';
import type { Project } from '../../electron/api';
import { StageRail, stages } from '../kit/stage-rail';
import { Card, Chip } from '../kit/surfaces';
import { T } from '../text/translator';
import { SessionPanel } from './session-panel';
import { Signature } from './signature';
import { WaitingCard } from './waiting-card';
import { Workbench } from './workbench';

/** A project on screen: its agent, where it is, and what its kickoff starts from. */
@Component({
  selector: 'dp-project-page',
  imports: [Card, Chip, SessionPanel, Signature, StageRail, T, WaitingCard],
  host: { class: 'content' },
  template: `
    <header class="header">
      <h1>{{ project().name }}</h1>
      @if (project().progress; as progress) {
        <dp-chip tone="text">{{ 'project.stage' | t: { n: progress.stage, stage: (stage() | t) } }}</dp-chip>
        @if (progress.batch; as batch) {
          <dp-chip>{{ 'project.batch' | t: { position: batch.position, count: batch.count } }}</dp-chip>
        }
      }
    </header>
    <main class="main">
      @if (workbench.failure(); as failure) {
        <p class="failed" role="alert">{{ failure | t }}</p>
      }
      @if (project().progress; as progress) {
        <div class="work">
          <dp-session-panel [path]="project().path" />
          <aside class="work-side">
        <dp-waiting-card [path]="project().path" />
        <dp-card>
          <h2 class="overline">{{ 'project.stages' | t }}</h2>
          <dp-stage-rail class="rail-down" [current]="progress.stage" />
        </dp-card>
      @if (workbench.start(); as start) {
        <dp-card>
          <h2>{{ 'project.brief' | t }}</h2>
          @if (start.idea) {
            <p class="said">{{ start.idea }}</p>
          }
          @if (start.brief) {
            <p class="said">{{ start.brief }}</p>
          }
          @if (start.shortcut; as shortcut) {
            <p>{{ shortcut | t }}</p>
          }
        </dp-card>
      }
          </aside>
        </div>
      } @else {
        <p>{{ 'projects.missing' | t }}</p>
      }
    </main>
    <footer class="footer">
      <span>{{ 'shell.promise' | t }}</span>
      <dp-signature />
    </footer>
  `,
})
export class ProjectPage {
  readonly project = input.required<Project>();
  protected readonly workbench = inject(Workbench);
  protected readonly stage = computed(() => stages[this.project().progress?.stage ?? 0] ?? 'stage.kickoff');
}
