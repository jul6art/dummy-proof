// Proves one box of the kickoff, and leaves.
import { openProject, prove } from '@dummy-proof/engine';

const [, , root = '', box = ''] = process.argv;
await prove(await openProject(root), { stage: 0 }, box);
