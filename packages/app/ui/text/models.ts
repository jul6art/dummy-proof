import type { Effort, Model, ModelChoice, Role } from '../../electron/api';
import type { PlainKey } from './en';
import type { Translator } from './translator';

/** The names of the models, from the one that costs the most. They are the same in every language. */
export const modelNames: Record<Model, string> = {
  fable: 'Fable',
  opus: 'Opus',
  sonnet: 'Sonnet',
  haiku: 'Haiku',
};
export const modelsToChoose = Object.keys(modelNames) as Model[];

export const effortKeys: Record<Effort, PlainKey> = {
  low: 'effort.low',
  medium: 'effort.medium',
  high: 'effort.high',
  xhigh: 'effort.xhigh',
  max: 'effort.max',
};
export const effortsToChoose = Object.keys(effortKeys) as Effort[];

export const roleKeys: Record<Role, PlainKey> = {
  quality: 'role.quality',
  drafter: 'role.drafter',
  planner: 'role.planner',
  builder: 'role.builder',
  tester: 'role.tester',
};
export const rolesToSet = Object.keys(roleKeys) as Role[];

/**
 * What a million tokens to read cost, in dollars, on the public price list of this day. What is written costs five times that,
 * with each of them. The last one costs less for a short conversation: this is its price for a long one.
 */
const prices: Record<Model, number> = { fable: 8, opus: 4, sonnet: 2, haiku: 0.5 };
export const priced = Date.UTC(2026, 11, 27);

/** How much one costs beside the other. Nothing when they cost the same, or when one of them is not known. */
export function estimateOf(
  t: Translator,
  from: Model | undefined,
  to: Model | undefined,
): string | undefined {
  if (!from || !to || prices[from] === prices[to]) return undefined;
  const isLess = prices[to] < prices[from];
  const times = isLess ? prices[from] / prices[to] : prices[to] / prices[from];
  return t.text(isLess ? 'models.less' : 'models.more', { times });
}

/** The model that the agent says, by the name it shows. */
export const modelIn = (shown = ''): Model | undefined =>
  modelsToChoose.find((one) => shown.toLowerCase().includes(one));

/** An effort, as the name of a choice. */
export function effortName(t: Translator, effort: Effort): string {
  const name = t.text(effortKeys[effort]);
  return name.charAt(0).toLocaleUpperCase() + name.slice(1);
}

/** What the agent says of its effort. A level that is not known here is said as it says it. */
export function effortText(t: Translator, effort: string | undefined): string {
  if (effort === undefined) return '—';
  const known = (effortKeys as Partial<Record<string, PlainKey>>)[effort];
  return t.text('models.effort.only', { effort: known ? t.text(known) : effort });
}

/** A choice in a few words. Nothing when nothing is chosen. */
export function choiceText(t: Translator, { model, effort }: ModelChoice): string | undefined {
  const name = model && modelNames[model];
  if (!effort) return name;
  const how = { effort: t.text(effortKeys[effort]) };
  return name ? t.text('gauges.model', { model: name, ...how }) : t.text('models.effort.only', how);
}
