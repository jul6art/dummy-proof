import { Component, computed, inject, signal } from '@angular/core';
import type { Effort, Model, Role } from '../../electron/api';
import { Picker } from '../kit/picker';
import {
  effortName,
  effortsToChoose,
  estimateOf,
  modelIn,
  modelNames,
  modelsToChoose,
  priced,
  roleKeys,
  rolesToSet,
} from '../text/models';
import { T, Translator } from '../text/translator';
import { Gauges } from './gauges';
import { Models, withOnly } from './models';
import { Workbench } from './workbench';

/** With what each role of the project works, when the work goes with sub-agents. */
@Component({
  selector: 'dp-roles-table',
  imports: [Picker, T],
  template: `
    @if (models(); as said) {
      <h2 class="overline settings-rule" id="roles">{{ 'roles.title' | t: { name: name() } }}</h2>
      @if (isInSeries()) {
        <p class="hint" role="note">{{ 'roles.series' | t }}</p>
      }
      @if (hasFailed()) {
        <p class="failed" role="alert">{{ 'costs.failed' | t }}</p>
      }
      <table class="roles" aria-labelledby="roles">
        <thead>
          <tr>
            <th scope="col">{{ 'roles.role' | t }}</th>
            <th scope="col">{{ 'models.model' | t }}</th>
            <th scope="col">{{ 'models.effort' | t }}</th>
            <th scope="col">{{ 'roles.estimate' | t }}</th>
          </tr>
        </thead>
        <tbody>
          @for (role of roles; track role) {
            <tr>
              <th scope="row">{{ names[role] | t }}</th>
              <td>
                <dp-picker
                  [label]="'roles.model.of' | t: { role: (names[role] | t) }"
                  [options]="modelOptions()"
                  [value]="said.roles[role]?.model ?? ''"
                  [disabled]="isInSeries()"
                  (valueChange)="set(role, { model: $event })"
                />
              </td>
              <td>
                <dp-picker
                  [label]="'roles.effort.of' | t: { role: (names[role] | t) }"
                  [options]="effortOptions()"
                  [value]="said.roles[role]?.effort ?? ''"
                  [disabled]="isInSeries()"
                  (valueChange)="set(role, { effort: $event })"
                />
              </td>
              <td class="roles-estimate">{{ estimateOf(role) ?? '—' }}</td>
            </tr>
          }
        </tbody>
      </table>
      <p class="hint">{{ 'roles.hint' | t: { date: day } }}</p>
    }
  `,
})
export class RolesTable {
  private readonly all = inject(Models);
  private readonly gauges = inject(Gauges);
  private readonly workbench = inject(Workbench);
  private readonly translator = inject(Translator);
  protected readonly roles = rolesToSet;
  protected readonly names = roleKeys;
  protected readonly hasFailed = signal(false);
  protected readonly models = computed(() => this.all.of(this.workbench.current()?.path));
  protected readonly name = computed(() => this.workbench.current()?.name ?? '');
  /** Each role is played in the session, and nobody else is started. */
  protected readonly isInSeries = computed(() => this.models()?.work === 'in-series');
  protected readonly modelOptions = computed(() => [
    { value: '', label: this.translator.text('roles.same') },
    ...modelsToChoose.map((value) => ({ value, label: modelNames[value] })),
  ]);
  protected readonly effortOptions = computed(() => [
    { value: '', label: this.translator.text('roles.same') },
    ...effortsToChoose.map((value) => ({ value, label: effortName(this.translator, value) })),
  ]);
  /** The model of the session: what the agent says, or what it will start with. */
  private readonly session = computed(() => {
    const path = this.workbench.current()?.path;
    const said = path === undefined ? undefined : modelIn(this.gauges.of(path)?.model);
    return said ?? this.models()?.session.model;
  });

  protected get day(): string {
    return this.translator.day(priced);
  }

  protected estimateOf(role: Role): string | undefined {
    return estimateOf(this.translator, this.session(), this.models()?.roles[role]?.model);
  }

  protected async set(role: Role, change: { model?: string; effort?: string }): Promise<void> {
    const [path, before] = [this.workbench.current()?.path, this.models()];
    if (path === undefined || !before) return;
    const { model = '', effort = '' } = { ...before.roles[role], ...change };
    const chosen = withOnly(
      (model || undefined) as Model | undefined,
      (effort || undefined) as Effort | undefined,
    );
    const { [role]: _, ...others } = before.roles;
    const roles = Object.keys(chosen).length > 0 ? { ...others, [role]: chosen } : others;
    this.hasFailed.set(!(await this.all.save(path, { session: before.session, roles })));
  }
}
