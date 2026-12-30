import { Component, effect, inject } from '@angular/core';
import { Column } from '../shell/column';
import { ComponentsPage } from '../shell/components-page';
import { EntryPage } from '../shell/entry-page';
import { LaunchPage } from '../shell/launch-page';
import { ProjectPage } from '../shell/project-page';
import { SettingsPage } from '../shell/settings-page';
import { Workbench } from '../shell/workbench';
import { T } from '../text/translator';
import { drawn } from '../text/written';

@Component({
  selector: 'dp-root',
  imports: [Column, ComponentsPage, EntryPage, LaunchPage, ProjectPage, SettingsPage, T],
  host: { class: 'shell' },
  template: `
    <dp-column />
    @if (components) {
      <div class="content">
        <header class="header">
          <h1>{{ 'demo.title' | t }}</h1>
        </header>
        <main class="main"><dp-components-page /></main>
      </div>
    } @else if (workbench.isSettings()) {
      <dp-settings-page />
    } @else if (workbench.current(); as project) {
      <dp-project-page [project]="project" />
    } @else if (workbench.entrance(); as entrance) {
      <!-- Another folder is another page: nothing of the one before stays on it. -->
      @for (one of [entrance]; track one.path) {
        <dp-entry-page [from]="one" />
      }
    } @else if (!workbench.own) {
      <dp-launch-page />
    }
  `,
})
export class Root {
  protected readonly workbench = inject(Workbench);
  protected readonly components = location.hash === '#components';

  constructor() {
    const { own } = this.workbench;
    this.workbench.refresh();
    if (own) this.workbench.open(own);
    // Among the windows of the system, each has the name of its project.
    effect(() => {
      const name = own && this.workbench.current()?.name;
      if (name) document.title = `${drawn(name)} – Dummy-Proof`;
    });
  }
}
