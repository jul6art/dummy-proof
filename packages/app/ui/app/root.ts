import { Component, inject } from '@angular/core';
import { Column } from '../shell/column';
import { ComponentsPage } from '../shell/components-page';
import { LaunchPage } from '../shell/launch-page';
import { ProjectPage } from '../shell/project-page';
import { SettingsPage } from '../shell/settings-page';
import { Workbench } from '../shell/workbench';
import { T } from '../text/translator';

@Component({
  selector: 'dp-root',
  imports: [Column, ComponentsPage, LaunchPage, ProjectPage, SettingsPage, T],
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
    } @else {
      <dp-launch-page />
    }
  `,
})
export class Root {
  protected readonly workbench = inject(Workbench);
  protected readonly components = location.hash === '#components';

  constructor() {
    this.workbench.refresh();
  }
}
