/** The keys that send the target into the wall, for whoever knows them. */
const code = [
  ...['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown'],
  ...['ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a'],
];

/** Follows the keys as they come. It takes none of them, and says when the whole code was pressed. */
export function codeReader(): (event: KeyboardEvent) => boolean {
  let reached = 0;
  return ({ key, ctrlKey, metaKey, altKey, isComposing }) => {
    if (ctrlKey || metaKey || altKey || isComposing) reached = 0;
    // The browser sends some without a key, when it fills a field by itself.
    else if (key?.toLowerCase() === code[reached]?.toLowerCase()) reached++;
    // One arrow too many at the beginning is still its beginning.
    else if (key === 'ArrowUp') reached = reached === 2 ? 2 : 1;
    // A modifier alone is no key of a code, nor the end of one.
    else if (key !== 'Shift') reached = 0;
    if (reached < code.length) return false;
    reached = 0;
    return true;
  };
}

/** How long it lasts, and how long the sentence stays that takes its place. */
export const lasts = { crash: 1_500, sentence: 5_000 };
