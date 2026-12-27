import type { IdentityField, NothingToDraw, Question } from '../../electron/api';
import type { PlainKey } from './en';
import type { Translator } from './translator';
import { commandLine, drawn, spelled } from './written';

const labels: Record<IdentityField, PlainKey> = {
  name: 'field.name',
  purpose: 'field.purpose',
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
  reads: 'field.reads',
  code: 'field.code',
  testCommand: 'field.testCommand',
  testReport: 'field.testReport',
  localStack: 'field.localStack',
  localAddress: 'field.localAddress',
  themes: 'field.themes',
  acceptance: 'field.acceptance',
  testFiles: 'field.testFiles',
  goesOnline: 'field.goesOnline',
  siteCheck: 'field.siteCheck',
  deploymentFiles: 'field.deploymentFiles',
  variablesCheck: 'field.variablesCheck',
  deployCommand: 'field.deployCommand',
  gates: 'field.gates',
};
/** What has its own place, or waits for the stack. */
const elsewhere: IdentityField[] = [
  'reads',
  'code',
  'testCommand',
  'testReport',
  'localStack',
  'localAddress',
  'themes',
  'acceptance',
  'testFiles',
  'siteCheck',
  'deploymentFiles',
  'variablesCheck',
  'deployCommand',
];
/** The steps of the go-live. `none`: the person does it, and signs. */
const online: IdentityField[] = ['siteCheck', 'deploymentFiles', 'variablesCheck', 'deployCommand'];
/** Choosing one is agreeing that it runs. */
const commands: IdentityField[] = [
  'testCommand',
  'localStack',
  'siteCheck',
  'variablesCheck',
  'deployCommand',
];
export const isField = (name: string): name is IdentityField => Object.hasOwn(labels, name);
/** The fields of the identity sheet that the kickoff fills, in the order they are shown. */
export const fields: readonly IdentityField[] = (Object.keys(labels) as IdentityField[]).filter(
  (field) => !elsewhere.includes(field),
);

/** What a pack can say is usual for its stack. Shown once one says it, or once it is filled. */
export const ofStack: readonly IdentityField[] = [
  'code',
  'testFiles',
  'acceptance',
  'testCommand',
  'testReport',
  'localStack',
  'localAddress',
];

/** What is so for a field that nobody has to answer. */
export const ordinary: Partial<Record<IdentityField, string>> = { goesOnline: 'yes', gates: 'secrets' };

const often: Record<string, PlainKey> = {
  'on-request': 'value.on-request',
  'each-batch': 'value.each-batch',
  never: 'value.never',
};
/** The fields that hold one of a few values, and how each one reads. The others are names, the same everywhere. */
const known: Partial<Record<IdentityField, Record<string, PlainKey | undefined>>> = {
  purpose: {
    sell: 'value.purpose.sell',
    publish: 'value.purpose.publish',
    internal: 'value.purpose.internal',
    learn: 'value.purpose.learn',
  },
  visibility: { private: 'value.private', public: 'value.public' },
  documents: { repository: 'value.repository', local: 'value.local' },
  license: {
    MIT: undefined,
    'Apache-2.0': undefined,
    'GPL-3.0': undefined,
    'AGPL-3.0': undefined,
    'MPL-2.0': undefined,
    'all-rights-reserved': 'value.all-rights-reserved',
    own: 'value.own',
  },
  goesOnline: { yes: 'value.online.yes', no: 'value.online.no' },
  push: often,
  tag: often,
  work: { 'sub-agents': 'value.sub-agents', 'in-series': 'value.in-series' },
  gates: { secrets: 'value.gates.secrets', none: 'value.gates.none' },
  reads: { none: 'value.reads.none', rules: 'value.reads.rules', model: 'value.reads.model' },
};

/** What a value means, where its name does not say it. No license is better than the others: it is for the person to say. */
const abouts: Partial<Record<IdentityField, Record<string, PlainKey>>> = {
  license: {
    MIT: 'about.MIT',
    'Apache-2.0': 'about.Apache-2.0',
    'GPL-3.0': 'about.GPL-3.0',
    'AGPL-3.0': 'about.AGPL-3.0',
    'MPL-2.0': 'about.MPL-2.0',
    'all-rights-reserved': 'about.all-rights-reserved',
    own: 'about.own',
  },
  purpose: { sell: 'about.purpose.others', publish: 'about.purpose.others' },
  goesOnline: { no: 'about.online.no' },
  work: { 'sub-agents': 'about.sub-agents', 'in-series': 'about.in-series' },
  gates: { secrets: 'about.gates.secrets', none: 'about.gates.none' },
  reads: { none: 'about.reads.none', rules: 'about.reads.rules', model: 'about.reads.model' },
};

/** What an answer means, or what it brings. */
export function aboutOf(
  { field, about }: Pick<Question, 'field' | 'about'>,
  value: string,
  t: Translator,
): string | undefined {
  if (about === 'mockups') return value === nothing ? t.text('about.nothing') : undefined;
  const meanings = (field && abouts[field]) ?? {};
  const key = Object.hasOwn(meanings, value) ? meanings[value] : undefined;
  return key && t.text(key);
}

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
  if (field === 'packs') return 'identity.packs';
  if (field === 'interfaceLanguages') return 'identity.commas';
  if (field === 'work') return 'identity.work';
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
  if (words === 'none' && online.includes(field)) return t.text('value.by-hand');
  if (commands.includes(field)) return Array.isArray(value) ? commandLine(value.map(String)) : spelled(words);
  if (!languages.includes(field)) return drawn(words);
  return words
    .split(',')
    .map((one) => t.language(one.trim()))
    .join(', ');
}

/** The person can always say it of the mockups, whatever the agent named. */
const nothing: NothingToDraw = 'nothing';

/** What the person picks from: each value of a field that has only a few, whatever the agent named. */
export function optionsFor({ field, about, options }: Question): readonly string[] {
  if (about === 'mockups') return [...options.filter((one) => one !== nothing), nothing];
  return (field && choicesOf(field)) || options;
}

/** Whether an answer in other words can be one. */
export const takesOwnWords = ({ field }: Question): boolean => !field || !choicesOf(field);

/** An option of a question, as the person reads it. */
export const optionText = ({ field, about }: Question, option: string, t: Translator): string =>
  about === 'mockups' && option === nothing
    ? t.text('value.nothing')
    : field
      ? valueText(field, option, t)
      : drawn(option);
