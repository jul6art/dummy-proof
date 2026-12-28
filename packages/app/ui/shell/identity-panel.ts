import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  effect,
  Injector,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import type { Identity, IdentityField, Outcome, Sheet } from '../../electron/api';
import { Box } from '../kit/box';
import { Button } from '../kit/button';
import { type Choice, Choices, Field, Toggle } from '../kit/inputs';
import { Card } from '../kit/surfaces';
import type { PlainKey } from '../text/en';
import {
  aboutOf,
  choicesOf,
  fields,
  hintOf,
  labelOf,
  ofStack,
  ordinary,
  valueText,
  wordsOf,
} from '../text/identity';
import { T, Translator } from '../text/translator';
import { drawn } from '../text/written';
import { LicenseTexts } from './license-texts';
import { Outside } from './outside';
import { BRIDGE } from './preferences';
import { refusalOf } from './requests';
import { Workbench } from './workbench';

/** The identity sheet of a project, that fills in as the person answers the agent. They can write in it themselves. */
@Component({
  selector: 'dp-identity-panel',
  imports: [Box, Button, Card, Choices, Field, LicenseTexts, Outside, T, Toggle],
  template: `
    @if (!isOfStack() || rows().length > 0) {
    <dp-card class="identity">
      <h2 class="overline">{{ (isOfStack() ? 'identity.stack' : 'identity.title') | t }}</h2>
      @if (failed()) {
        <p class="failed" role="alert">{{ 'identity.failed' | t }}</p>
      }
      @if (refusal(); as refusal) {
        <p class="failed" role="alert">{{ refusal | t }}</p>
      }
      @if (isOfStack()) {
        @if (hasUsual()) {
          <button dpButton (click)="keepUsual()">{{ 'identity.stack.take' | t }}</button>
        }
        <p class="hint">{{ 'identity.stack.hint' | t }}</p>
      } @else if (sheet(); as sheet) {
        @if (sheet.repository === 'none') {
          <p class="hint">{{ 'identity.repository.none' | t }}</p>
          @if (address(); as address) {
            <p class="hint">{{ 'identity.repository.address' | t: { address: shown('remote', address) } }}</p>
          }
          <button dpButton (click)="make()">{{ 'identity.repository.make' | t }}</button>
        } @else if (sheet.repository === 'above') {
          <p class="hint">{{ 'identity.repository.above' | t }}</p>
        }
        @if (isPublic()) {
          <p class="hint">{{ 'identity.public' | t }}</p>
        }
        @if (sheet.missing.length === 0) {
          <p role="status">{{ 'identity.complete' | t }}</p>
          @if (sheet.kit; as kit) {
            <p>{{ kits[kit] | t }}</p>
            <button [dpButton]="kit === 'committed' ? '' : 'primary'" (click)="openKit.emit()">
              {{ 'identity.kit.open' | t }}
            </button>
          }
        }
        @if (hasUsual()) {
          <button dpButton (click)="keepUsual()">{{ 'identity.usual' | t }}</button>
          <p class="hint">{{ 'identity.usual.hint' | t }}</p>
        }
      }
      @if (sheet(); as sheet) {
        <ul class="identity-rows">
          @for (row of rows(); track row.field) {
            <li>
              @if (editing() === row.field) {
                <form class="identity-form" (submit)="$event.preventDefault(); save()" (keydown.escape)="close()">
                  @if (options(); as options) {
                    <dp-choices [label]="row.label" [options]="options" [(value)]="words" />
                  } @else if (row.field === 'packs' && sheet.packs.length > 0) {
                    <fieldset class="choices">
                      <legend class="field-label">{{ row.label }}</legend>
                      @for (pack of packs(); track pack.name) {
                        <dp-toggle
                          [label]="shown('packs', pack.name)"
                          [hint]="pack.about"
                          [on]="names().includes(pack.name)"
                          (onChange)="takePack(pack.name, $event)"
                        />
                      }
                    </fieldset>
                  } @else {
                    <dp-field [label]="row.label" [(value)]="words" />
                  }
                  @if (hint(); as hint) {
                    <p class="hint">{{ hint | t }}</p>
                  }
                  @if (row.field === 'documents') {
                    <dp-outside />
                  } @else if (row.field === 'license') {
                    <dp-license-texts />
                  }
                  <div class="ask-acts">
                    <button dpButton="primary" type="submit" [disabled]="!words().trim()">
                      {{ 'identity.save' | t }}
                    </button>
                    <button dpButton (click)="close()">{{ 'identity.cancel' | t }}</button>
                  </div>
                </form>
              } @else {
                <button
                  type="button"
                  class="identity-row"
                  [attr.data-field]="row.field"
                  [title]="'identity.change' | t: { field: row.label }"
                  (click)="edit(row.field)"
                >
                  <dp-box [state]="row.state" [title]="row.label" [proof]="row.value" />
                </button>
              }
            </li>
          }
        </ul>
      }
    </dp-card>
    }
  `,
})
export class IdentityPanel {
  readonly path = input.required<string>();
  /** After the kickoff: only what the packs say is usual for the stack, as long as they say something. */
  readonly isOfStack = input(false);
  /** The person wants to read the files the project starts with. */
  readonly openKit = output<void>();
  protected readonly kits: Record<NonNullable<Identity['kit']>, PlainKey> = {
    waits: 'identity.kit.waits',
    approved: 'identity.kit.approved',
    committed: 'identity.kit.committed',
  };
  protected readonly sheet = signal<Identity | undefined>(undefined);
  protected readonly failed = signal(false);
  protected readonly refusal = signal<PlainKey | undefined>(undefined);
  protected readonly editing = signal<IdentityField | undefined>(undefined);
  /** What they write in the field, and have not saved. */
  protected readonly words = signal('');
  private readonly bridge = inject(BRIDGE);
  private readonly translator = inject(Translator);
  private readonly injector = inject(Injector);
  private readonly life = inject(DestroyRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private reads = 0;

  protected readonly rows = computed(() => {
    const { offered = {}, ...sheet } = this.sheet() ?? {};
    const { values, missing, usual: its }: Sheet = { values: {}, missing: [], usual: {}, ...sheet };
    const usual = { ...its, ...offered };
    const isThere = (field: IdentityField) => field in offered || (!this.isOfStack() && field in values);
    return [...(this.isOfStack() ? [] : fields), ...ofStack.filter(isThere)].map((field) => {
      const isMissing = missing.includes(field) || field in offered;
      return {
        field,
        label: labelOf(field, this.translator),
        state: isMissing
          ? ('current' as const)
          : values[field] === undefined
            ? ('todo' as const)
            : ('ok' as const),
        value: isMissing
          ? this.waits(field, usual[field])
          : values[field] === undefined
            ? this.usually(field)
            : valueText(field, values[field], this.translator),
      };
    });
  });
  /** What holds as long as nobody says anything of a field that is not asked. */
  private usually(field: IdentityField): string {
    const what = ordinary[field];
    return what
      ? this.translator.text('identity.usually', { value: valueText(field, what, this.translator) })
      : this.translator.text('identity.none');
  }
  protected readonly options = computed((): Choice[] | undefined => {
    const field = this.editing();
    if (!field) return undefined;
    return choicesOf(field)?.map((value) => ({
      value,
      label: valueText(field, value, this.translator),
      about: aboutOf({ field }, value, this.translator),
    }));
  });
  protected readonly hint = computed(() => {
    const field = this.editing();
    return field && hintOf(field);
  });
  /** The one of the sheet, that git does not know: the person reads it before it is given to git. */
  protected readonly address = computed(() => {
    const remote = this.sheet()?.values.remote;
    return typeof remote === 'string' ? remote : undefined;
  });
  protected readonly hasUsual = computed(() => {
    const { usual = {}, offered = {} } = this.sheet() ?? {};
    return Object.keys({ ...usual, ...offered }).length > 0;
  });
  /** The ones that they can take, and the ones that the sheet names and that are not there any more, to turn them off. */
  protected readonly packs = computed(() => {
    const { packs = [], values = {} } = this.sheet() ?? {};
    const isThere = (name: string) => name === 'core' || packs.some((one) => one.name === name);
    const gone = [values.packs ?? []]
      .flat()
      .map(String)
      .filter((name) => !isThere(name));
    return [
      ...packs.map(({ name, description }) => ({ name, about: this.aboutPack(description) })),
      ...gone.map((name) => ({ name, about: this.translator.text('identity.packs.gone') })),
    ];
  });
  /** The packs that they have on, as the field says it. */
  protected readonly names = computed(() =>
    this.words()
      .split(',')
      .map((one) => one.trim())
      .filter(Boolean),
  );
  protected readonly isPublic = computed(() => {
    const { visibility, documents } = this.sheet()?.values ?? {};
    return visibility === 'public' && documents === 'repository';
  });

  constructor() {
    const workbench = inject(Workbench);
    let shown = '';
    effect(() => {
      const path = this.path();
      workbench.changesOf(path);
      // What is on screen is of another project.
      if (path !== shown) {
        this.sheet.set(undefined);
        this.editing.set(undefined);
        this.refusal.set(undefined);
      }
      shown = path;
      void this.read(path);
    });
  }

  private waits(field: IdentityField, usual: unknown): string {
    return usual === undefined
      ? this.translator.text('identity.waits')
      : this.translator.text('identity.waits.usual', { usual: valueText(field, usual, this.translator) });
  }

  private async read(path: string): Promise<void> {
    const read = ++this.reads;
    const { sheet, failed } = await this.bridge.identity(path).then(
      (sheet) => ({ sheet, failed: false }),
      () => ({ sheet: undefined, failed: true }),
    );
    if (read !== this.reads) return;
    this.sheet.set(sheet);
    this.failed.set(failed);
  }

  protected edit(field: IdentityField): void {
    const { values = {}, usual = {}, offered = {} } = this.sheet() ?? {};
    this.words.set(wordsOf(values[field] ?? usual[field] ?? offered[field]));
    this.refusal.set(undefined);
    this.editing.set(field);
    this.focus('.identity-form :is(input:checked, input)');
  }

  protected takePack(name: string, isOn: boolean): void {
    const others = this.names().filter((one) => one !== name && one !== 'core');
    this.words.set(['core', ...others, ...(isOn ? [name] : [])].join(', '));
  }

  private aboutPack(description: Record<string, string>): string {
    return drawn(this.translator.own(description));
  }

  protected close(): void {
    const field = this.editing();
    this.editing.set(undefined);
    this.refusal.set(undefined);
    this.focus(`[data-field="${field}"]`);
  }

  protected async save(): Promise<void> {
    const field = this.editing();
    if (!field || !this.words().trim()) return;
    if (await this.act((path) => this.bridge.fillField(path, field, this.words()))) this.close();
  }

  protected keepUsual(): void {
    void this.act((path) => this.bridge.keepUsual(path)).then(() => this.focus('.identity-row'));
  }

  protected shown(field: IdentityField, value: string): string {
    return valueText(field, value, this.translator);
  }

  protected make(): void {
    const address = this.address();
    void this.act((path) => this.bridge.makeRepository(path, address)).then(() =>
      this.focus('.identity-row'),
    );
  }

  /** Says whether it was written. What was refused stays where it is, for the person to change it. */
  private async act(act: (path: string) => Promise<Outcome>): Promise<boolean> {
    const path = this.path();
    const why = await act(path).then(refusalOf, (): PlainKey => 'ask.broken');
    if (path !== this.path()) return false;
    this.refusal.set(why);
    await this.read(path);
    return why === undefined;
  }

  /**
   * What they used is not there any more: the keyboard goes to what took its place. A person who went on somewhere else
   * meanwhile, to the agent say, keeps it: what they type is not for a field.
   */
  private focus(selector: string): void {
    // They left the page before the answer came.
    if (this.life.destroyed) return;
    const panel = this.host.nativeElement;
    const go = () => {
      const { activeElement, body } = document;
      if (activeElement === body || panel.contains(activeElement))
        panel.querySelector<HTMLElement>(selector)?.focus();
    };
    afterNextRender(go, { injector: this.injector });
  }
}
