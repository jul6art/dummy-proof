/** How many times longer these wait on Windows, where each program that is started takes that much more. */
export const patience: number = process.platform === 'win32' ? 4 : 1;
