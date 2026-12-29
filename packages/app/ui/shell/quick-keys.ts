/** The key of macOS that the agent never receives. Elsewhere, two keys that no program of a terminal can read as one. */
export const isMac: boolean = /mac/i.test(navigator.platform);

/** The rank of the button that these keys press, from 1 to 6. By the place of the key: a digit can need Shift. */
export function rankOf(event: KeyboardEvent, onMac: boolean = isMac): number | undefined {
  const [, digit] = /^Digit([1-6])$/.exec(event.code) ?? [];
  return holds(event, onMac) && digit ? Number(digit) : undefined;
}

/** Where these keys go among the messages of the person: up, or down. */
export function stepOf(event: KeyboardEvent, onMac: boolean = isMac): 'previous' | 'next' | undefined {
  if (!holds(event, onMac)) return undefined;
  return event.code === 'ArrowUp' ? 'previous' : event.code === 'ArrowDown' ? 'next' : undefined;
}

function holds({ metaKey, ctrlKey, shiftKey, altKey }: KeyboardEvent, onMac: boolean): boolean {
  return !altKey && (onMac ? metaKey && !ctrlKey && !shiftKey : ctrlKey && shiftKey && !metaKey);
}
