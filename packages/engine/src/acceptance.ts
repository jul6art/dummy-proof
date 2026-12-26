// What the person does with the decision records: the plugin has no way here.
import { settle } from './approval.ts';
import { recordsOf, statusLine } from './breakdown.ts';
import { EngineError } from './errors.ts';
import { alone, append, write } from './files.ts';
import { log } from './gate.ts';
import type { Project } from './project.ts';
import { readState } from './state.ts';
import { treeOf } from './tree.ts';
import { personFile } from './words.ts';

/**
 * Accepts decision records, as the person had them in front of them: `seen` is the mark of each one. The engine writes the
 * status in the file, then keeps the mark of what is there. All of them, or none.
 */
export async function acceptRecords(project: Project, seen: Record<string, string>): Promise<void> {
  const { root } = project;
  const paths = Object.keys(Object(seen));
  if (paths.length === 0) throw new EngineError('damaged', 'No decision record is accepted');
  await alone(root, async () => {
    if ((await readState(project)).stage !== 3)
      throw new EngineError('not-at-work', 'The decision records are accepted at the stage 3');
    const all = new Map((await recordsOf(project)).map((one) => [one.path, one]));
    const day = new Date().toISOString().slice(0, 10);
    const texts = paths.map((path): [string, string] => {
      const record = all.get(path);
      if (!record || record.print !== seen[path])
        throw new EngineError('changed', `${path} has changed since it was read`);
      if (record.status !== 'proposed')
        throw new EngineError('changed', `${path} is ${record.status} already`);
      const isFrench = /statut/i.test(statusLine.exec(record.text)?.[2] ?? '');
      const word = `${isFrench ? 'Acceptée' : 'Accepted'} — ${day}`;
      const text = record.text.replace(statusLine, (_, before: string) => before + word);
      if (!statusLine.test(record.text))
        throw new EngineError('damaged', `${path} has no line that says its status`);
      return [path, text];
    });
    for (const [path, text] of texts) await write(root, path, text);
    const records = Object.fromEntries(await treeOf(root, paths));
    await append(root, personFile, {
      at: new Date().toISOString(),
      by: 'the person',
      act: 'accept',
      records,
    });
    await log(project, 'accepted', { records: paths });
  });
  await settle(project, { stage: 3 });
}
