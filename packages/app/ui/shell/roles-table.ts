import { Component, computed, inject, signal } from '@angular/core';
import type { Effort, Model, ModelChoice, ModelsChosen } from '../../electron/api';
import { Button } from '../kit/button';
import { Picker } from '../kit/picker';
import { stages } from '../kit/stage-rail';
import type { PlainKey } from '../text/en';
import {
  adviceFor,
  advised,
  effortName,
  effortsToChoose,
  estimateOf,
  modelIn,
  modelNames,
  modelsToChoose,
  priced,
  roleKeys,
  rolesToSet,
  timesOf,
} from '../text/models';
import { T, Translator } from '../text/translator';
import { Gauges } from './gauges';
import { Models, withOnly } from './models';
import { Workbench } from './workbench';

/** What a line of the table is for. */
interface Row {
  id: string;
  name: PlainKey;
  /** What it is when nothing is chosen there. */
  same: PlainKey;
  chosen: ModelChoice | undefined;
  isOff: boolean;
  /** What is chosen for everything, with another choice for this line. */
  with: (choice: ModelChoice | undefined) => ModelsChosen;
}

/** The same, with something in the place of what was there, or without it. */
function put<K extends PropertyKey, V>(all: Partial<Record<K, V>>, name: K, one: V | undefined) {
  const { [name]: _, ...others } = all;
  return (one === undefined ? others : { ...others, [name]: one }) as Partial<Record<K, V>>;
}

/** With what the project, each of its stages and each of its roles work. */
@Component({
  selector: 'dp-roles-table',
  imports: [Button, Picker, T],
  template: `
    @if (models()) {
      <h2 class="overline settings-rule" id="roles">{{ 'roles.title' | t: { name: name() } }}</h2>
      @if (advice(); as advice) {
        <p id="advice">{{ advice }}</p>
        <button dpButton aria-describedby="advice" (click)="take()">{{ 'advice.take' | t }}</button>
      }
      @if (isInSeries()) {
        <p class="hint" role="note">{{ 'roles.series' | t }}</p>
      }
      @if (hasFailed()) {
        <p class="failed" role="alert">{{ 'costs.failed' | t }}</p>
      }
      <table class="roles" aria-labelledby="roles">
        <thead>
          <tr>
            <th scope="col">{{ 'roles.where' | t }}</th>
            <th scope="col">{{ 'models.model' | t }}</th>
            <th scope="col">{{ 'models.effort' | t }}</th>
            <th scope="col">{{ 'roles.estimate' | t }}</th>
          </tr>
        </thead>
        @for (group of groups(); track group.name) {
          <tbody>
            @if (group.name; as name) {
              <tr>
                <th scope="rowgroup" colspan="4" class="roles-group">{{ name | t }}</th>
              </tr>
            }
            @for (row of group.rows; track row.id) {
              <tr>
                <th scope="row">{{ row.name | t }}</th>
                <td>
                  <dp-picker
                    [label]="'roles.model.of' | t: { role: (row.name | t) }"
                    [options]="modelOptions()[row.same]"
                    [value]="row.chosen?.model ?? ''"
                    [disabled]="row.isOff"
                    (valueChange)="set(row, { model: $event })"
                  />
                </td>
                <td>
                  <dp-picker
                    [label]="'roles.effort.of' | t: { role: (row.name | t) }"
                    [options]="effortOptions()[row.same]"
                    [value]="row.chosen?.effort ?? ''"
                    [disabled]="row.isOff"
                    (valueChange)="set(row, { effort: $event })"
                  />
                </td>
                <td class="roles-estimate">{{ (group.name && estimateOf(row)) ?? '—' }}</td>
              </tr>
            }
          </tbody>
        }
      </table>
      <p class="hint">{{ 'roles.stages' | t }}</p>
      @if (agent() === 'codex') {
        <p class="hint">{{ 'roles.hint.codex' | t }}</p>
      } @else {
        <p class="hint">{{ 'roles.hint' | t: { date: day } }}</p>
      }
    }
  `,
})
export class RolesTable {
  private readonly all = inject(Models);
  private readonly gauges = inject(Gauges);
  private readonly workbench = inject(Workbench);
  private readonly translator = inject(Translator);
  protected readonly hasFailed = signal(false);
  protected readonly models = computed(() => this.all.of(this.workbench.current()?.path));
  protected readonly agent = computed(() => this.workbench.agentOf(this.workbench.current()?.path));
  protected readonly name = computed(() => this.workbench.current()?.name ?? '');
  /** Each role is played in the session, and nobody else is started. */
  protected readonly isInSeries = computed(() => this.models()?.work === 'in-series');
  protected readonly groups = computed((): { name?: PlainKey; rows: Row[] }[] => {
    const seen = this.models();
    if (!seen) return [];
    const { session, stages: ofStages, roles } = seen;
    const all = { session, stages: ofStages, roles };
    return [
      {
        rows: [
          {
            ...{ id: 'project', name: 'roles.project', same: 'models.mine', chosen: session, isOff: false },
            with: (choice = {}) => ({ ...all, session: choice }),
          },
        ],
      },
      {
        name: 'roles.stage',
        rows: stages.map((name, stage) => ({
          ...{ id: name, name, same: 'roles.stage.same', chosen: ofStages[stage], isOff: false },
          with: (choice) => ({ ...all, stages: put(ofStages, stage, choice) }),
        })),
      },
      {
        name: 'roles.role',
        rows: rolesToSet.map((role) => ({
          ...{ id: role, name: roleKeys[role], same: 'roles.same', chosen: roles[role] },
          isOff: this.isInSeries(),
          with: (choice) => ({ ...all, roles: put(roles, role, choice) }),
        })),
      },
    ];
  });
  protected readonly modelOptions = computed(() =>
    this.each(modelsToChoose[this.agent()].map((value) => ({ value, label: modelNames[value] }))),
  );
  protected readonly effortOptions = computed(() =>
    this.each(
      effortsToChoose[this.agent()].map((value) => ({ value, label: effortName(this.translator, value) })),
    ),
  );
  /** The model of the project: the one that is chosen, or what the agent says that it has when no stage has its own. */
  private readonly session = computed(() => {
    const [path, seen] = [this.workbench.current()?.path, this.models()];
    if (seen?.session.model || path === undefined) return seen?.session.model;
    return seen?.stages[seen.stage ?? -1]?.model ? undefined : modelIn(this.gauges.of(path)?.model);
  });
  /** The models that are recommended are the ones of the usual agent. */
  private readonly adviceLeft = computed(() => {
    const seen = this.models();
    return seen && this.agent() === 'claude-code' ? adviceFor(seen, this.isInSeries()) : undefined;
  });
  /** What the button would choose, said before it is pressed. Nothing when there is nothing left to take. */
  protected readonly advice = computed(() => {
    const seen = this.models();
    const left = this.adviceLeft();
    if (!seen || !left) return undefined;
    const { translator: t } = this;
    const { project, strongest, role } = advised;
    const places = [
      ...left.stages.map((stage) => t.text(stages[stage] ?? 'stage.kickoff')),
      ...(left.hasRole ? [t.text(roleKeys[role])] : []),
    ].join(', ');
    // Beside the one that the project will have.
    const beside = seen.session.model ?? project;
    const times = timesOf(strongest, beside);
    return [
      ...(left.isForProject ? [t.text('advice.project', { model: modelNames[project] })] : []),
      ...(places ? [t.text('advice.places', { model: modelNames[strongest], places })] : []),
      ...(places && times > 1 ? [t.text('models.more.than', { times, model: modelNames[beside] })] : []),
      t.text('advice.keeps'),
    ].join(' ');
  });

  /** The options of a list, whose first one is what it is without a choice. */
  private each<O extends { value: string; label: string }>(options: O[]) {
    const from = (same: PlainKey) => [{ value: '', label: this.translator.text(same) }, ...options];
    return Object.fromEntries(
      (['models.mine', 'roles.stage.same', 'roles.same'] as const).map((same) => [same, from(same)]),
    ) as Record<PlainKey, { value: string; label: string }[]>;
  }

  protected get day(): string {
    return this.translator.day(priced);
  }

  protected estimateOf({ chosen }: Row): string | undefined {
    return estimateOf(this.translator, this.session(), chosen?.model);
  }

  protected async set(row: Row, change: { model?: string; effort?: string }): Promise<void> {
    const { model = '', effort = '' } = { ...row.chosen, ...change };
    const chosen = withOnly(
      (model || undefined) as Model | undefined,
      (effort || undefined) as Effort | undefined,
    );
    await this.save(row.with(Object.keys(chosen).length > 0 ? chosen : undefined));
  }

  /** Chooses what is recommended, by the names that are written beside, and only where nothing is chosen. */
  protected async take(): Promise<void> {
    const seen = this.models();
    const left = this.adviceLeft();
    if (!seen || !left) return;
    const { project, strongest, role } = advised;
    const ofStages = left.stages.map(
      (stage) => [stage, { ...seen.stages[stage], model: strongest }] as const,
    );
    await this.save({
      session: left.isForProject ? { ...seen.session, model: project } : seen.session,
      stages: { ...seen.stages, ...Object.fromEntries(ofStages) },
      roles: left.hasRole ? { ...seen.roles, [role]: { ...seen.roles[role], model: strongest } } : seen.roles,
    });
  }

  private async save(chosen: ModelsChosen): Promise<void> {
    const path = this.workbench.current()?.path;
    if (path !== undefined) this.hasFailed.set(!(await this.all.save(path, chosen)));
  }
}
