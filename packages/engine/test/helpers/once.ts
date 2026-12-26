// Proves one box of the kickoff, and leaves.
import { openProject, prove } from '@dummy-proof/engine';

const [, , root = '', box = '', agreements = ''] = process.argv;
await prove(await openProject(root, { agreements }), { stage: 0 }, box);
