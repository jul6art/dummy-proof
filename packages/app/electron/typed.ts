// What the person typed in a terminal, read from their keys. It is in memory only, and only while the agent waits for an
// answer: it says whether the words that the agent takes for one are theirs.

const most = 4_000;
/** The keys that are no text: the arrows, the mouse, the marks of a paste, and what the terminal answers by itself. */
const escapes =
  // biome-ignore lint/suspicious/noControlCharactersInRegex: these are the marks that a terminal reads.
  /\x1b(?:\][^\x07\x1b]*(?:\x07|\x1b\\)?|\[[0-?]*[ -/]*[@-~]|O.|.)?/gs;

/** What is typed once these keys are pressed too. */
export function typedWith(before: string, keys: string): string {
  let text = [...before];
  for (const key of keys.replace(escapes, '')) {
    // Backspace, then the ones that erase a word and a line.
    if (key === '\x7f' || key === '\b') text.pop();
    else if (key === '\x17') text = [...text.join('').replace(/\S+\s*$/, '')];
    else if (key === '\x15') text = [...text.join('').replace(/[^\n]*$/, '')];
    else if (key === '\r') text.push('\n');
    else if (key >= ' ' || key === '\n' || key === '\t') text.push(key);
  }
  return text.slice(-most).join('');
}

const wordsIn = (text: string): string =>
  ` ${(
    text
      .normalize('NFKC')
      .toLowerCase()
      .match(/[\p{L}\p{M}\p{N}]+/gu) ?? []
  ).join(' ')} `;

/** Whether these words are in what was typed, one after the other: how they are written, and the signs, do not matter. */
export function isTypedIn(typed: string, words: string): boolean {
  const said = wordsIn(words);
  return said.trim() !== '' && wordsIn(typed).includes(said);
}
