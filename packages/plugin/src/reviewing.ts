import { isDeepStrictEqual } from 'node:util';
import { type ModelsChosen, type Role, roles, type Work } from '@dummy-proof/engine';

/** An agent of this plugin, as the agent it runs in names it. */
const nameOf = (role: Role): string => `dummy-proof:${role}`;
const reviewer = nameOf('quality');
/** What it can do: read, and say what it found. */
const reads = new Set(['Read', 'Glob', 'Grep', 'ToolSearch']);
const its = /__(state|review_start|finding_open|finding_confirm|review_end)$/;
/** The ones that who develops does not have. */
const onlyIts = /__(review_start|finding_open|finding_confirm|review_end)$/;
/** What has another agent work: started, by the names it has had, many of them at once, called back, or far from here. */
const starts = new Set(['Agent', 'Task', 'Workflow', 'SendMessage', 'RemoteTrigger']);
/** What only who develops does. */
const writes = new Set(['Write', 'Edit', 'NotebookEdit']);
const corrects = /__(finding_resolve|finding_ask)$/;

/** Who plays which role now. */
export interface Roles {
  work: Work;
  /** A review has started, and has not ended. */
  isReviewing: boolean;
}

/** Whether who can use a tool depends on the roles. The other tools do not have them read. */
export const isByRole = (tool: string): boolean =>
  starts.has(tool) || writes.has(tool) || onlyIts.test(tool) || corrects.test(tool);

/** Why a tool is not for the one who uses it: who develops does not say that their work is right, who reviews does not correct. */
export function refusalByRole(
  tool: string,
  agent: unknown,
  ours: string,
  { work, isReviewing }: Roles,
): string | undefined {
  const isOurs = tool.startsWith(ours);
  if (agent === reviewer) {
    if (reads.has(tool) || (isOurs && its.test(tool))) return undefined;
    return 'The review reads, and changes nothing: say what you found with the tool "finding_open", and it is corrected.';
  }
  if (work === 'in-series') {
    if (starts.has(tool))
      return (
        'This project works in series: each role is played in this session, one after the other, and no other agent ' +
        'works for it. Do it here. For the review of a batch, call the tool "review_start".'
      );
    if (isReviewing && (writes.has(tool) || (isOurs && corrects.test(tool))))
      return (
        'You are the review now, and it changes nothing: say what you found with the tool "finding_open". Correct it ' +
        'after the tool "review_end".'
      );
    return undefined;
  }
  if (!isOurs || !onlyIts.test(tool)) return undefined;
  return (
    `Only the agent "${reviewer}" reviews, and says that a finding is corrected: start it. ` +
    'Say what you corrected with the tool "finding_resolve".'
  );
}

const drafted = `you can give a long text to "${nameOf('drafter')}", while you talk with the person.`;
/** The person would rather not pay for another one to read the same documents. */
const written =
  'the person wants no agent beside for the texts. Write the specs and the decision records here, between two answers ' +
  'of the person.';
/** Each of them reads the project again: a small part costs less where it is known already. */
const developed =
  `In a batch, "${nameOf('planner')}" says what to touch, "${nameOf('builder')}" writes a part that holds alone, and ` +
  `"${nameOf('tester')}" looks for what no test covers: for a big part, and not for a small one.`;

/**
 * What the person chose for these agents. Told from the start, the call has it when the agent makes it: one that is changed
 * after that can be refused once, in the mode that looks at each call.
 */
const chosenFor = (chosen: ModelsChosen['roles']): string => {
  const said = roles.flatMap((role) => {
    const { model, effort } = chosen[role] ?? {};
    const how = [...(model ? [`model "${model}"`] : []), ...(effort ? [`effort "${effort}"`] : [])];
    return how.length > 0 ? [`"${nameOf(role)}" with ${how.join(' and ')}`] : [];
  });
  return said.length > 0
    ? ` The person chose how they work, start each one with it: ${said.join(', ')}.`
    : '';
};

/**
 * The call of an agent, with what the person chose for its role, before what the call asks for. Nothing when there is nothing
 * to change: the agents that are not of this plugin are never touched.
 */
export function callFor(
  tool: unknown,
  input: Record<string, unknown>,
  chosen: ModelsChosen['roles'],
): Record<string, unknown> | undefined {
  if (tool !== 'Agent' && tool !== 'Task') return undefined;
  const role = roles.find((one) => nameOf(one) === input.subagent_type);
  const asked = { ...input, ...(role && chosen[role]) };
  return isDeepStrictEqual(asked, input) ? undefined : asked;
}

/** What the agent does otherwise from one way to the other. The boxes, the proofs and the gates are the same. */
export const wayOf = (work: Work, hasDrafters: boolean, chosen: ModelsChosen['roles'] = {}): string =>
  work === 'in-series'
    ? 'In series: you play each role in this session, one after the other, and you start no other agent. Write a long text ' +
      'here, between two answers of the person. Once the acceptance tests of a batch are green, call the tool ' +
      '"review_start": it gives you the role of the review. Play it up to "review_end" without a change to the code, then ' +
      'correct what it found, and review again.'
    : `With sub-agents: ${hasDrafters ? drafted : written} ${developed} ` +
      `Once the acceptance tests of a batch are green, start the agent "${reviewer}", and again after what you corrected: ` +
      `it reviews, and you correct.${chosenFor(chosen)}`;
