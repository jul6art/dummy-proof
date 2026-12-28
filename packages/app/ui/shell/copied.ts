/** The signs that press a key where they are pasted, but for the ends of the lines, that are in what a person selects. */
const unseen = /[^\P{Cc}\n\t]/gu;

/** The text that the agent asks the terminal to copy (OSC 52). Nothing when it asks to read what was copied before. */
export function textToCopy(asked: string): string | undefined {
  const [, targets = '', coded = ''] = /^([a-z0-7]*);([\w+/]+=*)$/.exec(asked) ?? [];
  if (!coded || (targets && !targets.includes('c'))) return undefined;
  try {
    const bytes = Uint8Array.from(atob(coded), (one) => one.charCodeAt(0));
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(unseen, '') || undefined;
  } catch {
    return undefined;
  }
}

/** The page has no other way to the clipboard, and only just after a gesture of the person. */
export function copy(text: string): void {
  const give = (event: ClipboardEvent) => {
    event.clipboardData?.setData('text/plain', text);
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  // Without a selection of its own, the page is asked whether there is something to copy.
  const say = (event: Event) => event.preventDefault();
  addEventListener('beforecopy', say, true);
  addEventListener('copy', give, true);
  document.execCommand('copy');
  removeEventListener('copy', give, true);
  removeEventListener('beforecopy', say, true);
}
