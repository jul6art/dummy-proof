// What signs a package comes from the environment, and nothing else does.

/** A secret that the repository does not have is there all the same, and empty. */
const given = ['CSC_LINK', 'CSC_KEY_PASSWORD', 'APPLE_ID', 'APPLE_APP_SPECIFIC_PASSWORD', 'APPLE_TEAM_ID'];

/** electron-builder takes an empty certificate for one that it cannot read: it is taken away before it looks. */
export function forgetEmpty(env: NodeJS.ProcessEnv): void {
  for (const name of given) if (!env[name]) delete env[name];
}
