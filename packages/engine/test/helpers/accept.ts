// Accepts decision records as the person does, and leaves.
import { openProject } from '@dummy-proof/engine';
import { acceptRecords } from '@dummy-proof/engine/person';

const [, , root = '', seen = ''] = process.argv;
await acceptRecords(await openProject(root), JSON.parse(seen));
