import { open } from 'node:fs/promises';
import { basename } from 'node:path';
import type { Piece } from '@dummy-proof/engine/person';
import type { Language } from './api.ts';

/** Past it, a text could not be read again, and a file weighs on every copy of the project. */
const longest = { text: 900_000, file: 32 * 1024 * 1024 };

const typed: Record<Language, string> = {
  en: 'Typed on the launch screen',
  fr: "Saisi sur l'écran de lancement",
};

/** What a file that the person chose holds. Nothing when it is not one, or when it is too heavy. */
export async function bytesOf(path: string): Promise<Buffer | undefined> {
  const file = await open(path);
  try {
    const found = await file.stat();
    return found.isFile() && found.size <= longest.file ? await file.readFile() : undefined;
  } finally {
    await file.close();
  }
}

/** The text of a file, to the last character, or a PDF as it is. Nothing when it is neither. */
export async function contentOf(path: string): Promise<string | Uint8Array | undefined> {
  const content = await bytesOf(path);
  if (!content) return undefined;
  try {
    if (content.subarray(0, 5).toString('latin1') === '%PDF-') return content;
    if (content.length > longest.text) return undefined;
    // The mark at the start of some files is a character of theirs.
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(content);
    return text.includes('\0') ? undefined : text;
  } catch (error) {
    if (error instanceof TypeError) return undefined;
    throw error;
  }
}

/** What the person came with, each piece as they gave it. Nothing at all when their file cannot be kept. */
export async function piecesOf(
  idea: string,
  brief: string | undefined,
  language: Language,
): Promise<Piece[] | undefined> {
  const pieces: Piece[] = idea.trim() ? [{ from: typed[language], text: idea }] : [];
  if (!brief) return pieces;
  const text = await contentOf(brief);
  if (text === undefined) return undefined;
  // An empty file brings nothing. Its name can hold what a title cannot.
  const isEmpty = typeof text === 'string' && !text.trim();
  return isEmpty ? pieces : [...pieces, { from: basename(brief).replace(/\p{Cc}/gu, ' '), text }];
}
