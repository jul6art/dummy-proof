import type { Work } from '@dummy-proof/engine';

/** The agent of this plugin that reviews, as the agent it runs in names it. */
const reviewer = 'dummy-proof:quality';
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

const drafted =
  'you can give one a part that goes on by itself, like a long text, while you talk with the person.';
/** The person would rather not pay for another one to read the same documents. */
const written =
  'the person wants no agent beside for the texts. Write the specs and the decision records here, between two answers ' +
  'of the person.';

/** What the agent does otherwise from one way to the other. The boxes, the proofs and the gates are the same. */
export const wayOf = (work: Work, hasDrafters: boolean): string =>
  work === 'in-series'
    ? 'In series: you play each role in this session, one after the other, and you start no other agent. Write a long text ' +
      'here, between two answers of the person. Once the acceptance tests of a batch are green, call the tool ' +
      '"review_start": it gives you the role of the review. Play it up to "review_end" without a change to the code, then ' +
      'correct what it found, and review again.'
    : `With sub-agents: ${hasDrafters ? drafted : written} ` +
      `Once the acceptance tests of a batch are green, start the agent "${reviewer}", and again after what you corrected: ` +
      'it reviews, and you correct.';
