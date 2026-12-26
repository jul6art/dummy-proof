import type { IdentityField, Question } from '../../electron/api';
import type { PlainKey } from './en';
import type { Translator } from './translator';
import { commandLine, drawn } from './written';

const labels: Record<IdentityField, PlainKey> = {
  name: 'field.name',
  remote: 'field.remote',
  branch: 'field.branch',
  url: 'field.url',
  domain: 'field.domain',
  codeLanguage: 'field.codeLanguage',
  documentsLanguage: 'field.documentsLanguage',
  conversation: 'field.conversation',
  interfaceLanguages: 'field.interfaceLanguages',
  license: 'field.license',
  visibility: 'field.visibility',
  documents: 'field.documents',
  commit: 'field.commit',
  push: 'field.push',
  tag: 'field.tag',
  brand: 'field.brand',
  packs: 'field.packs',
  work: 'field.work',
};
/** The fields of the identity sheet, in the order they are shown. */
export const fields: readonly IdentityField[] = Object.keys(labels) as IdentityField[];

const often: Record<string, PlainKey> = {
  'on-request': 'value.on-request',
  'each-batch': 'value.each-batch',
  never: 'value.never',
};
/** The fields that hold one of a few values, and how each one reads. */
const known: Partial<Record<IdentityField, Record<string, PlainKey>>> = {
  visibility: { private: 'value.private', public: 'value.public' },
  documents: { repository: 'value.repository', local: 'value.local' },
  push: often,
  tag: often,
  work: { 'sub-agents': 'value.sub-agents', 'in-series': 'value.in-series' },
};

/** The values of a field that has only a few. */
export function choicesOf(field: IdentityField): string[] | undefined {
  const values = known[field];
  return values && Object.keys(values);
}

const languages: readonly IdentityField[] = [
  'codeLanguage',
  'documentsLanguage',
  'conversation',
  'interfaceLanguages',
];

export const hintOf = (field: IdentityField): PlainKey | undefined => {
  if (field === 'interfaceLanguages' || field === 'packs') return 'identity.commas';
  return languages.includes(field) ? 'identity.languages' : undefined;
};

export const labelOf = (field: IdentityField, t: Translator): string => t.text(labels[field]);

/** The words that write a value, as they are typed. */
export const wordsOf = (value: unknown): string => [value ?? ''].flat().map(String).join(', ');

/** A value of the sheet as the person reads it. It says the same thing, and never more. */
export function valueText(field: IdentityField, value: unknown, t: Translator): string {
  const words = wordsOf(value);
  const read = Object.hasOwn(known[field] ?? {}, words) ? known[field]?.[words] : undefined;
  if (read) return t.text(read);
  // A letter that looks like another one leads elsewhere.
  if (words && ['remote', 'url', 'domain'].includes(field)) return commandLine([words]);
  if (!languages.includes(field)) return drawn(words);
  return words
    .split(',')
    .map((one) => t.language(one.trim()))
    .join(', ');
}

/** An option of a question, as the person reads it. */
export const optionText = ({ field }: Question, option: string, t: Translator): string =>
  field ? valueText(field, option, t) : drawn(option);
