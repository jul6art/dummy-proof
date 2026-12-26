// Another program at work on the same project. Each message names a box of the kickoff, which it proves at once.
import { openProject, prove } from '@dummy-proof/engine';

const project = await openProject(process.argv[2] ?? '', { agreements: process.argv[3] ?? '' });
process.on('message', (box: string) => {
  prove(project, { stage: 0 }, box).then(
    ({ passed }) => process.send?.(passed ? 'done' : 'refused'),
    (error: Error) => process.send?.(`failed: ${error.message}`),
  );
});
process.send?.('ready');
