import { Component, inject } from '@angular/core';
import { Button } from '../kit/button';
import { Mark } from '../kit/mark';
import { ComponentsPage } from '../shell/components-page';
import { Preferences } from '../shell/preferences';
import { Signature } from '../shell/signature';
import { T } from '../text/translator';

@Component({
  selector: 'dp-root',
  imports: [Button, ComponentsPage, Mark, Signature, T],
  host: { class: 'shell' },
  template: `
    <nav class="column" [attr.aria-label]="'projects.title' | t">
      <div class="brand"><dp-mark [size]="26" />Dummy-Proof</div>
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
          [attr.aria-label]="'shell.language' | t"
          (click)="preferences.changeLanguage()"
        >
          {{ 'shell.language.short' | t }}
        </button>
      </div>
    </nav>
    <div class="content">
      <header class="header">
        <h1>{{ (components ? 'demo.title' : 'projects.title') | t }}</h1>
      </header>
      <main class="main">
        @if (components) {
          <dp-components-page />
        } @else {
          <div class="empty">
            <dp-mark [size]="44" />
            <p>{{ 'projects.none' | t }}</p>
          </div>
        }
      </main>
      <footer class="footer">
        <span>{{ 'shell.promise' | t }}</span>
        <dp-signature />
      </footer>
    </div>
  `,
})
export class Root {
  protected readonly preferences = inject(Preferences);
  protected readonly components = location.hash === '#components';
}
