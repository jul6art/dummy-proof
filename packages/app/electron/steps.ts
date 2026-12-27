// What a person would do on a page of the product, by the words that they read there.
import type { Step } from '@dummy-proof/engine';
import type { WebContents } from 'electron';

/** Away from the scripts of the page: it cannot change what is looked for there. */
export const world = 907;

/** Looks for something by the words a person reads there, and does what a person would. Runs in the page. */
const reach = (label: string, isPressed: boolean, words: string) => `(() => {
  const clean = (text) => (text ?? '').replace(/\\s+/g, ' ').trim().toLowerCase();
  const wanted = clean(${JSON.stringify(label)});
  const isPressed = ${JSON.stringify(isPressed)};
  const kinds = isPressed
    ? 'button, a, summary, label, [role=button], [role=link], [role=tab], [role=menuitem], [role=option], input[type=submit], input[type=button], input[type=checkbox], input[type=radio]'
    : 'input:not([type=hidden]):not([type=submit]):not([type=button]), textarea, select, [contenteditable=true]';
  const all = [...document.querySelectorAll(kinds)].filter((one) => one.getClientRects().length > 0);
  const namesOf = (one) => [
    one.getAttribute('aria-label'),
    ...(one.getAttribute('aria-labelledby') ?? '').split(' ').map((id) => id && document.getElementById(id)?.textContent),
    ...[...(one.labels ?? [])].map((label) => label.textContent),
    ...(isPressed ? [one.innerText, one.value] : [one.placeholder, one.name]),
    one.title,
  ].map(clean).filter(Boolean);
  const found = all.find((one) => namesOf(one).includes(wanted)) ?? all.find((one) => namesOf(one).some((name) => name.includes(wanted)));
  if (!found) return 'none';
  found.scrollIntoView({ block: 'center' });
  if (isPressed) { found.click(); return 'done'; }
  if (found instanceof HTMLSelectElement) {
    const option = [...found.options].find((one) => clean(one.textContent) === clean(${JSON.stringify(words)}));
    if (!option) return 'none';
    found.value = option.value;
    for (const type of ['input', 'change']) found.dispatchEvent(new Event(type, { bubbles: true }));
    return 'done';
  }
  found.focus();
  found.select?.();
  return 'type';
})()`;

/** Does one step on the page that is there. `none`: nothing has these words. */
export async function doStep(page: WebContents, step: Step): Promise<'none' | 'filled' | 'pressed'> {
  const [label, words] = 'press' in step ? [step.press, ''] : [step.fill, step.with];
  const code = reach(label, 'press' in step, words);
  const done = await page.executeJavaScriptInIsolatedWorld(world, [{ code }], true);
  if (done === 'none') return 'none';
  if (done !== 'type') return 'press' in step ? 'pressed' : 'filled';
  await page.insertText(words);
  return 'filled';
}
