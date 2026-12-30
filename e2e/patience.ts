/** How many times longer the tests wait: Windows takes that much more to start each program, and a hosted runner is slow. */
export const patience: number = process.platform === 'win32' || process.env.CI ? 3 : 1;
