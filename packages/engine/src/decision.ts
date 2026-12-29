// What the person does with the findings of a review: the plugin has no way here.
import { findingsOf } from './findings.ts';
import type { Project } from './project.ts';
import type { Question } from './questions.ts';
import { keepFindings } from './review.ts';

/** What the person decided of the findings they were asked about, in their words. The caller holds the project. */
export async function decide(
  project: Project,
  { batch, ids, leave }: NonNullable<Question['findings']>,
  answer: string,
  /** They had not answered: it went on with what the agent recommends. */
  isTaken = false,
): Promise<void> {
  const all = await findingsOf(project, batch);
  for (const one of all.findings.filter(({ id, status }) => ids.includes(id) && status === 'asked')) {
    one.turns.push({
      at: new Date().toISOString(),
      by: 'person',
      said: answer,
      ...(isTaken ? { isTaken } : {}),
    });
    one.status = answer === leave ? 'closed' : 'open';
  }
  await keepFindings(project, batch, all);
}
