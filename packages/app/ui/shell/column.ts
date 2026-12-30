import { afterNextRender, Component, computed, ElementRef, Injector, inject, signal } from '@angular/core';
import type { Added, Project, Signal } from '../../electron/api';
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
        @for (group of groups(); track group.id) {
        <h2 class="overline" [id]="group.id">{{ group.title | t }}</h2>
        <ul [attr.aria-labelledby]="group.id">
          @for (project of group.projects; track project.path) {
            <li class="project-line-of" [class.project-leaving]="leaving() === project.path">
              @if (project.progress?.isNew) {
                <button
                  type="button"
                  class="project"
                  [class.project-current]="workbench.entrance()?.path === project.path"
                  [attr.aria-current]="workbench.entrance()?.path === project.path ? 'page' : null"
                  [title]="project.path"
                  (click)="workbench.visit(project.path)"
                >
                  <strong>{{ project.name }}</strong>
                </button>
              } @else if (project.progress; as progress) {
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
                </div>
              }
              @if (leaving() === project.path) {
                <div class="project-sure" (keydown.escape)="keep(project)">
                  <p>{{ 'projects.forget.sure' | t }}</p>
                  <div class="ask-acts">
                    <button dpButton="primary" class="project-out" (click)="forget(project)">{{ 'projects.forget' | t }}</button>
                    <button dpButton (click)="keep(project)">{{ 'projects.forget.keep' | t }}</button>
                  </div>
                </div>
              } @else {
                <button
                  type="button"
                  class="project-remove"
                  [title]="'projects.forget' | t"
                  [attr.aria-label]="'projects.forget.one' | t: { name: project.name }"
                  (click)="ask(project)"
                >
                  <dp-icon name="cross" [size]="14" />
                </button>
              }
            </li>
          }
        </ul>
        }
        @if (shown()?.length === 0) {
          <p class="projects-none">{{ (search() ? 'projects.unmatched' : 'projects.none') | t }}</p>
        }
      </div>
      <div class="projects-more">
        <p class="projects-added" role="status">{{ said() }}</p>
        <button dpButton icon="folder" (click)="add()">{{ 'projects.add' | t }}</button>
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
  /** The ones that they work in, then the ones that they have never opened. */
  protected readonly groups = computed((): { id: string; title: PlainKey; projects: Project[] }[] => {
    const all = this.shown() ?? [];
    const isNew = ({ progress }: Project) => progress?.isNew === true;
    const current = all.filter((one) => !isNew(one));
    const never = all.filter(isNew);
    return [
      ...(current.length > 0 || never.length === 0
        ? [{ id: 'current-projects', title: 'projects.current' as const, projects: current }]
        : []),
      ...(never.length > 0
        ? [{ id: 'new-projects', title: 'projects.never' as const, projects: never }]
        : []),
    ];
  });
  /** The project that they are asked about, before it goes off the list. */
  protected readonly leaving = signal<string | undefined>(undefined);
  private readonly added = signal<Added | undefined>(undefined);
  /** What the last folder that they pointed at brought. */
  protected readonly said = computed(() => {
    const added = this.added();
    if (!added) return '';
    if (added.found === 0) return this.translator.text('projects.add.nothing');
    if (added.added === 0) return this.translator.text('projects.add.there');
    return added.added === 1
      ? this.translator.text('projects.added.one')
      : this.translator.text('projects.added', { count: added.added });
  });
  private readonly translator = inject(Translator);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected async add(): Promise<void> {
    this.added.set(undefined);
    this.added.set(await this.workbench.addProjects());
  }

  /** Nothing was done yet in one that they never opened, nor can be in one that is gone: it leaves at once. */
  protected ask(project: Project): void {
    if (!project.progress || project.progress.isNew) {
      void this.forget(project);
      return;
    }
    this.leaving.set(project.path);
    this.focus('.project-out');
  }

  protected keep({ path }: Project): void {
    this.leaving.set(undefined);
    this.focus('.project-remove', this.placeOf(path));
  }

  protected async forget({ path }: Project): Promise<void> {
    this.added.set(undefined);
    const at = this.placeOf(path);
    await this.workbench.forget(path);
    this.leaving.set(undefined);
    // Who takes several off with the keys goes on from the next one.
    this.focus('.project-remove', at);
  }

  /** Where it is on screen: one that has no state yet can have been looked at more recently than the others. */
  private placeOf(path: string): number {
    return this.groups()
      .flatMap(({ projects }) => projects)
      .findIndex((one) => one.path === path);
  }

  private focus(what: string, at = 0): void {
    const go = () => {
      const all = this.element.nativeElement.querySelectorAll<HTMLElement>(what);
      (all[Math.min(at, all.length - 1)] ?? this.element.nativeElement.querySelector('button'))?.focus();
    };
    afterNextRender(go, { injector: this.injector });
  }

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
