// What the agent tells its status line, after its documentation (statusline, read on 2026-12-27).
import { type Gauge, gaugeIn } from '@dummy-proof/engine';

const fields = (value: unknown): Record<string, unknown> => Object(value) as Record<string, unknown>;

/** A window of the plan. It says its end in seconds. */
function windowIn(value: unknown): object | undefined {
  const { used_percentage: used, resets_at: at } = fields(value);
  return { used, ...(typeof at === 'number' ? { resetsAt: at * 1_000 } : {}) };
}

/** Takes the few numbers that the app shows. The rest of what the agent tells is left where it is. */
export function told(value: unknown): { project: string; gauge: Gauge } | undefined {
  const said = fields(value);
  const { project_dir: started } = fields(said.workspace);
  const project = typeof started === 'string' ? started : said.cwd;
  const { five_hour: plan, seven_day: week } = fields(said.rate_limits);
  const gauge = gaugeIn({
    session: said.session_id,
    model: fields(said.model).display_name,
    effort: fields(said.effort).level,
    context: fields(said.context_window).used_percentage,
    plan: windowIn(plan),
    week: windowIn(week),
    cost: fields(said.cost).total_cost_usd,
  });
  return gauge && typeof project === 'string' ? { project, gauge } : undefined;
}

/** The line of the app, when the person has none of their own. The words of the agent are in English. */
export const lineOf = ({ model, effort, context }: Partial<Gauge>): string =>
  [
    model,
    ...(effort ? [`${effort} effort`] : []),
    ...(context === undefined ? [] : [`context ${Math.round(context)}%`]),
  ]
    .filter(Boolean)
    .join(' · ');
