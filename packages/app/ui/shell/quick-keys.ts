/** The key of macOS that the agent never receives. Elsewhere, two keys that no program of a terminal can read as one. */
export const isMac: boolean = /mac/i.test(navigator.platform);

/** The rank of the button that these keys press, from 1 to 5. By the place of the key: a digit can need Shift. */
export function rankOf(event: KeyboardEvent, onMac: boolean = isMac): number | undefined {
  const { metaKey, ctrlKey, shiftKey, altKey } = event;
  const holds = onMac ? metaKey && !ctrlKey && !shiftKey : ctrlKey && shiftKey && !metaKey;
  const [, digit] = /^Digit([1-5])$/.exec(event.code) ?? [];
  return holds && !altKey && digit ? Number(digit) : undefined;
}
