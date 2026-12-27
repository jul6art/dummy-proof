import { expect, it } from 'vitest';
import { chooseYes } from '../trust.ts';

/** The question of the agent: two lines, "No" chosen, and an arrow that goes from one to the other. */
function dialog() {
  let [screen, isYes, answer] = ['', false, ''];
  const draw = () => {
    screen += isYes ? ' No, exit ❯ Yes, I trust this folder' : ' ❯ No, exit Yes, I trust this folder';
  };
  draw();
  return {
    write: (key: string | Buffer) => {
      if (answer) return;
      if (key === '\r') answer = isYes ? 'yes' : 'no';
      else isYes = !isYes;
      draw();
    },
    /** What it does as it starts. */
    again: () => {
      isYes = false;
      draw();
    },
    screen: () => screen,
    answer: () => answer,
  };
}

it('answers yes when the question is asked', async () => {
  const asked = dialog();
  expect(await chooseYes(asked, asked.screen, { steady: 40 })).toBe(true);
  expect(asked.answer()).toBe('yes');
});

it('answers yes when the question is drawn again under it', async () => {
  const asked = dialog();
  const chosen = chooseYes(asked, asked.screen, { steady: 80 });
  for (const time of [30, 90, 100]) {
    await new Promise((later) => setTimeout(later, time));
    asked.again();
  }
  expect(await chosen).toBe(true);
  expect(asked.answer()).toBe('yes');
});

it('gives up, and never says no', async () => {
  const keys: (string | Buffer)[] = [];
  const stuck = { write: (key: string | Buffer) => void keys.push(key) };
  expect(await chooseYes(stuck, () => '❯ No, exit', { steady: 4, tries: 3 })).toBe(false);
  expect(keys).not.toContain('\r');
});
