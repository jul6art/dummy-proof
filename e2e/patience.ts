/** How many times longer the tests wait on Windows, where each program that is started takes that much more. */
export const patience: number = process.platform === 'win32' ? 3 : 1;
