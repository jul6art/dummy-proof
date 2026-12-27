import type {
  AgentName,
  ClaudeModel,
  CodexModel,
  Effort,
  Model,
  ModelChoice,
  ModelsChosen,
  Role,
} from '../../electron/api';
import type { PlainKey } from './en';
import type { Translator } from './translator';

const claudeNames: Record<ClaudeModel, string> = {
  fable: 'Fable',
  opus: 'Opus',
  sonnet: 'Sonnet',
  haiku: 'Haiku',
};
/** As the person writes them there. */
const codexNames: Record<CodexModel, string> = {
  'gpt-6.3-astra': 'gpt-6.3-astra',
  'gpt-6.2-sol': 'gpt-6.2-sol',
  'gpt-6.1-terra': 'gpt-6.1-terra',
  'gpt-6-luna': 'gpt-6-luna',
};
/** The names of the models, from the strongest of each agent. They are the same in every language. */
export const modelNames: Record<Model, string> = { ...claudeNames, ...codexNames };
export const modelsToChoose: Record<AgentName, readonly Model[]> = {
  'claude-code': Object.keys(claudeNames) as ClaudeModel[],
  codex: Object.keys(codexNames) as CodexModel[],
};

export const effortKeys: Record<Effort, PlainKey> = {
  low: 'effort.low',
  medium: 'effort.medium',
  high: 'effort.high',
  xhigh: 'effort.xhigh',
  max: 'effort.max',
  ultra: 'effort.ultra',
};
const allEfforts = Object.keys(effortKeys) as Effort[];
export const effortsToChoose: Record<AgentName, readonly Effort[]> = {
  'claude-code': allEfforts.filter((one) => one !== 'ultra'),
  codex: allEfforts,
};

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
 * with each of them. The last one costs less for a short conversation: this is its price for a long one. The ones of the other
 * agent are not known here: nothing is estimated with them.
 */
const prices: Partial<Record<Model, number>> & Record<ClaudeModel, number> = {
  fable: 8,
  opus: 4,
  sonnet: 2,
  haiku: 0.5,
};
export const priced = Date.UTC(2026, 11, 27);

/** How much one costs beside the other. Nothing when they cost the same, or when one of them is not known. */
export function estimateOf(
  t: Translator,
  from: Model | undefined,
  to: Model | undefined,
): string | undefined {
  const [before, after] = [from && prices[from], to && prices[to]];
  if (!before || !after || before === after) return undefined;
  const isLess = after < before;
  const times = isLess ? before / after : after / before;
  return t.text(isLess ? 'models.less' : 'models.more', { times });
}

/** The model that the agent says, by the name it shows. */
export const modelIn = (shown = ''): Model | undefined =>
  (Object.keys(modelNames) as Model[]).find((one) => shown.toLowerCase().includes(one));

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

/** How many times the first one costs the other. */
export const timesOf = (model: ClaudeModel, other: Model): number =>
  prices[model] / (prices[other] ?? prices[model]);

/**
 * What the app recommends: the strongest where the most depends on what is said, which is the beginning and the review.
 * Nothing of it is chosen without the person. Nothing is recommended yet with another agent than the usual one.
 */
export const advised = {
  project: 'opus',
  strongest: 'fable',
  stages: [0, 1],
  role: 'quality',
} as const satisfies { project: ClaudeModel; strongest: ClaudeModel; stages: readonly number[]; role: Role };

/** What is left to choose of what is recommended: a model that is chosen is not another one. */
export function adviceFor(
  { session, stages, roles }: ModelsChosen,
  isInSeries: boolean,
): { isForProject: boolean; stages: number[]; hasRole: boolean } | undefined {
  const left = {
    isForProject: !session.model,
    stages: advised.stages.filter((stage) => !stages[stage]?.model),
    // It is played in the session, with the model of the session.
    hasRole: !isInSeries && !roles[advised.role]?.model,
  };
  return left.isForProject || left.stages.length > 0 || left.hasRole ? left : undefined;
}
