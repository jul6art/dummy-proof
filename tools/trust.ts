import type { IPty } from 'node-pty';

const wait = (time: number) => new Promise((later) => setTimeout(later, time));

/** Whether the pointer is on "Yes" in what was drawn last. */
const isOnYes = (screen: string) => screen.lastIndexOf('❯ Yes') > screen.lastIndexOf('❯ No');

/**
 * Answers "Yes" when the agent asks whether a folder is trusted. As it starts, it draws its question again and has "No"
 * chosen once more: Enter goes only when "Yes" has stayed chosen for a while. It says whether it answered.
 */
export async function chooseYes(
  terminal: Pick<IPty, 'write'>,
  screen: () => string,
  { steady = 700, tries = 12 } = {},
): Promise<boolean> {
  for (let i = 0; i < tries; i++) {
    if (!isOnYes(screen())) terminal.write('\x1b[B');
    await wait(steady / 2);
    if (!isOnYes(screen())) continue;
    await wait(steady);
    if (!isOnYes(screen())) continue;
    terminal.write('\r');
    return true;
  }
  return false;
}
