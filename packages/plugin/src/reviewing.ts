/** The agent of this plugin that reviews, as the agent it runs in names it. */
const reviewer = 'dummy-proof:quality';
/** What it can do: read, and say what it found. */
const reads = new Set(['Read', 'Glob', 'Grep', 'ToolSearch']);
const its = /__(state|review_start|finding_open|finding_confirm|review_end)$/;
/** The ones that nobody else has. */
const onlyIts = /__(review_start|finding_open|finding_confirm|review_end)$/;

/** Why a tool is not for the one who uses it: who develops does not say that their work is right, who reviews does not correct. */
export function refusalByRole(tool: string, agent: unknown, ours: string): string | undefined {
  const isOurs = tool.startsWith(ours);
  if (agent === reviewer) {
    if (reads.has(tool) || (isOurs && its.test(tool))) return undefined;
    return 'The review reads, and changes nothing: say what you found with the tool "finding_open", and it is corrected.';
  }
  if (!isOurs || !onlyIts.test(tool)) return undefined;
  return (
    `Only the agent "${reviewer}" reviews, and says that a finding is corrected: start it. ` +
    'Say what you corrected with the tool "finding_resolve".'
  );
}
