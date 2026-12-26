// Loaded before a program: it stops itself once its first proof is written, until somebody wakes it up.
import { promises } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';

const { rename } = promises;
promises.rename = async (from, to) => {
  await rename(from, to);
  if (String(to).includes('proofs')) process.kill(process.pid, 'SIGSTOP');
};
syncBuiltinESMExports();
