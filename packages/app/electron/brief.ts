import { type FileHandle, open } from 'node:fs/promises';
import { basename } from 'node:path';
import type { Piece } from '@dummy-proof/engine/person';
import type { Language } from './api.ts';

/** Past it, the file of the brief could not be read again. */
const longest = 900_000;

const typed: Record<Language, string> = {
  en: 'Typed on the launch screen',
  fr: "Saisi sur l'écran de lancement",
};

/** The text of a file, to the last character, or nothing when it is not one. */
async function textOf(path: string): Promise<string | undefined> {
  let file: FileHandle | undefined;
  try {
    file = await open(path);
    const found = await file.stat();
    if (!found.isFile() || found.size > longest) return undefined;
    // The mark at the start of some files is a character of theirs.
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await file.readFile());
    return text.includes('\0') ? undefined : text;
  } catch (error) {
    if (error instanceof TypeError) return undefined;
    throw error;
  } finally {
    await file?.close();
  }
}

/** What the person came with, each piece as they gave it. Nothing at all when their file is not a text. */
export async function piecesOf(
  idea: string,
  brief: string | undefined,
  language: Language,
): Promise<Piece[] | undefined> {
  const pieces = idea.trim() ? [{ from: typed[language], text: idea }] : [];
  if (!brief) return pieces;
  const text = await textOf(brief);
  if (text === undefined) return undefined;
  // An empty file brings nothing. Its name can hold what a title cannot.
  return text.trim() ? [...pieces, { from: basename(brief).replace(/\p{Cc}/gu, ' '), text }] : pieces;
}
