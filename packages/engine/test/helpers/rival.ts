// Another program at work on the same project. Each message names a box of the kickoff, which it ticks at once.
import { openProject, tick } from '@dummy-proof/engine';

const project = await openProject(process.argv[2] ?? '');
const place = { stage: 0 };
process.on('message', (box: string) => {
  const proof = { place, box, type: 'file' as const, at: new Date().toISOString(), passed: true };
  tick(project, place, box, proof).then(
    () => process.send?.('done'),
    (error: Error) => process.send?.(`failed: ${error.message}`),
  );
});
process.send?.('ready');
