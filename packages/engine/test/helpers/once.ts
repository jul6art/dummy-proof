// Ticks one box of the kickoff, and leaves.
import { openProject, tick } from '@dummy-proof/engine';

const [, , root = '', box = ''] = process.argv;
const place = { stage: 0 };
await tick(await openProject(root), place, box, {
  place,
  box,
  type: 'file',
  at: new Date().toISOString(),
  passed: true,
});
