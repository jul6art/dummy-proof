import type { IdentityField } from '../../electron/api';
import type { PlainKey } from './en';
import type { Translator } from './translator';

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

export const labelOf = (field: IdentityField, t: Translator): string => t.text(labels[field]);
