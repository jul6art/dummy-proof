// What git runs before a commit that is made by hand: the same look as the one at the commits of the agent.
import { resolve } from 'node:path';
import { refusalAtCommit } from '@dummy-proof/engine';
import { findProject } from './project.ts';

const index = process.env.GIT_INDEX_FILE;
try {
  const project = await findProject(process.cwd());
  const refused = project && (await refusalAtCommit(project, index ? resolve(index) : undefined));
  if (refused) {
    process.stderr.write(refused);
    process.exitCode = 1;
  }
} catch (error) {
  // What cannot be read stops nobody: it says so, and git goes on.
  process.stderr.write(`Dummy-Proof could not look for keys in this commit. ${String(error)}\n`);
}
