// The page of the delivery record. It has no script, it asks nothing of the network, and the same record gives the same page.
import type { Place } from './checklist.ts';
import type { DeliveredBatch, Delivery } from './delivery.ts';
import type { Count } from './junit.ts';
import { type Block, blocksOf, drawn, type Inline } from './markdown.ts';
import type { Ran } from './models.ts';

const en = {
  title: 'Delivery record',
  about:
    'What was decided, what was built, and the proof of each batch. Nobody wrote this page: it puts together what the project kept.',
  commit: 'Commit',
  'no-commit': 'This project has no repository.',
  made: 'Made on {at} by Dummy-Proof {product}, with {packs}.',
  key: 'Signed by the person who made it, with the key {key}. With this key, that they can tell you by another way, the program tools/verify.ts of Dummy-Proof says whether one letter of this folder has changed.',
  contents: 'Contents',
  specs: 'The specs',
  signed: 'Signed by the person',
  'specs.none': 'Nobody signed them.',
  look: 'Before the specs, a look at who does it already. The person answered: {answer}',
  'look.taken':
    'Before the specs, a look at who does it already. Nobody answered, and the project went on with: {answer}',
  decisions: 'The decisions',
  record: 'Record',
  status: 'Status',
  accepted: 'Accepted on',
  batch: 'Batch',
  'status.proposed': 'proposed',
  'status.accepted': 'accepted',
  'status.done': 'done',
  'status.superseded': 'superseded',
  by: 'by {records}',
  changes: 'Changes of decision',
  'changes.none': 'No decision was changed on the way.',
  reopened: 'Opened again: {names}.',
  added: 'Added: {names}.',
  dropped: 'Dropped: {names}.',
  sections: 'Sections of the specs written again: {names}.',
  batches: 'The batches',
  'batches.none': 'No batch.',
  'batch.todo': 'to do',
  'batch.in-progress': 'at work',
  'batch.gate-ready': 'at work',
  'batch.done': 'done',
  'batch.reopened': 'opened again',
  'batch.dropped': 'dropped',
  acceptance: 'Acceptance tests',
  suite: 'Whole suite',
  gone: 'Tests that no longer run ({count})',
  'gone.more': '{count} more',
  'gone.mute': 'No reason was given',
  green: '{count} green',
  skipped: '{count} skipped',
  unproven: 'not proven',
  work: 'The work',
  'work.sub-agents': 'by agents of their own',
  'work.in-series': 'each role in turn, in one session',
  agent: 'The agent',
  'agent.codex': 'Codex',
  'limits.codex':
    'Batches made with Codex: {count}. One rule was asked of it and not held: to read nothing out of the project.',
  'ran.session': 'Written with',
  'ran.quality': 'Reviewed with',
  effort: 'effort',
  finished: 'Done on',
  findings: 'What the review found',
  'findings.none': 'The review found nothing.',
  rule: 'Rule',
  seen: 'Seen in',
  corrected: 'Corrected',
  decided: 'Decided by the person',
  'decided.taken': 'Decided without the person',
  screens: 'The visual check',
  'screens.none': 'No screen was taken.',
  desktop: 'computer',
  phone: 'phone',
  light: 'light theme',
  dark: 'dark theme',
  visuals: 'The kept visuals',
  'visuals.none': 'Nothing was drawn for this project.',
  open: 'What is still open',
  before: 'What was there before',
  'before.what':
    'This project had {files} files of code when it was taken on, on {day}, at the commit {commit}. No acceptance test was written before that code.',
  'before.untouched':
    '{untouched} of them have not changed since: nothing here says more of them than the tests that describe them.',
  'before.unknown': 'That commit is not there any more: nobody can say which ones have changed since.',
  'before.as-is':
    'The person took it as it was, to work in it at once: nobody led it through the stages 0 to 3, and nothing here says that they were done.',
  small: 'A small batch: one change that the person asked for in a sentence.',
  'small.unread': 'No other agent reviewed it.',
  'before.batch':
    'This batch describes what was there before the project was taken on: its tests came after their code.',
  waivers: 'Waived boxes',
  'waivers.none': 'No box was waived.',
  'waivers.secret': 'Something in it looks like a key, and is none',
  'guard.off': 'The gate of the secrets was not active: nothing looked for keys in the commits.',
  'guard.on': 'The gate of the secrets was active: each commit of the agent was read before it was made.',
  without: 'Decided without the person',
  'without.about':
    'They had said nothing, and the project went on with what the agent recommended. They could change it at any time. Each box is proven all the same.',
  'without.kept': 'What was kept',
  'without.kit': 'The files the project starts with',
  'without.mockup': 'The look of “{name}”',
  'without.record': '{name}, accepted by default',
  'without.repair': 'What stopped the project was taken out of the field {name}: this is what it held',
  'without.screens': 'The screens of the batch {name}, that the agent looked at alone',
  'without.stage': 'The stage is over, and nobody signed it',
  workarounds: 'Workarounds still in place',
  'workarounds.none': 'No workaround is in place.',
  looked: 'Looked up',
  'looked.in-place': 'in place',
  'looked.ready': 'ready to remove',
  'looked.failed': 'the check failed, nobody knows',
  where: 'Where',
  why: 'Why',
  remove: 'How to remove it',
  check: 'Its check',
  since: 'Since',
  stage: 'Stage {stage}',
  history: 'The brief',
  tests: 'tests in the last suite',
};
type Key = keyof typeof en;
const fr: Record<Key, string> = {
  title: 'Dossier de livraison',
  about:
    "Ce qui a été décidé, ce qui a été construit, et la preuve de chaque lot. Personne n'a rédigé cette page : elle rassemble ce que le projet a gardé.",
  commit: 'Commit',
  'no-commit': "Ce projet n'a pas de dépôt.",
  made: 'Généré le {at} par Dummy-Proof {product}, avec {packs}.',
  key: "Signé par la personne qui l'a fait, avec la clé {key}. Avec cette clé, qu'elle peut vous donner par un autre moyen, le programme tools/verify.ts de Dummy-Proof dit si une seule lettre de ce dossier a changé.",
  contents: 'Sommaire',
  specs: 'Les specs',
  signed: 'Signées par la personne',
  'specs.none': 'Personne ne les a signées.',
  look: 'Avant les specs, un regard sur ceux qui le font déjà. La personne a répondu : {answer}',
  'look.taken':
    "Avant les specs, un regard sur ceux qui le font déjà. Personne n'a répondu, et le projet a continué avec : {answer}",
  decisions: 'Les décisions',
  record: 'ADR',
  status: 'Statut',
  accepted: 'Acceptée le',
  batch: 'Lot',
  'status.proposed': 'proposée',
  'status.accepted': 'acceptée',
  'status.done': 'faite',
  'status.superseded': 'remplacée',
  by: 'par {records}',
  changes: 'Changements de décision',
  'changes.none': "Aucune décision n'a changé en route.",
  reopened: 'Rouverts : {names}.',
  added: 'Ajoutés : {names}.',
  dropped: 'Retirés : {names}.',
  sections: 'Parties des specs récrites : {names}.',
  batches: 'Les lots',
  'batches.none': 'Aucun lot.',
  'batch.todo': 'à faire',
  'batch.in-progress': 'en cours',
  'batch.gate-ready': 'en cours',
  'batch.done': 'fait',
  'batch.reopened': 'rouvert',
  'batch.dropped': 'retiré',
  acceptance: "Tests d'acceptation",
  suite: 'Suite complète',
  gone: 'Tests qui ne tournent plus ({count})',
  'gone.more': '{count} de plus',
  'gone.mute': 'Aucune raison donnée',
  green: '{count} verts',
  skipped: '{count} ignorés',
  unproven: 'sans preuve',
  work: 'Le travail',
  'work.sub-agents': 'par des agents distincts',
  'work.in-series': 'chaque rôle à son tour, dans une seule session',
  agent: "L'agent",
  'agent.codex': 'Codex',
  'limits.codex':
    'Lots faits avec Codex : {count}. Une règle lui a été demandée et non tenue : ne rien lire hors du projet.',
  'ran.session': 'Écrit avec',
  'ran.quality': 'Relu avec',
  effort: 'effort',
  finished: 'Fait le',
  findings: 'Ce que la relecture a trouvé',
  'findings.none': "La relecture n'a rien trouvé.",
  rule: 'Règle',
  seen: 'Vu dans',
  corrected: 'Corrigé',
  decided: 'Décidé par la personne',
  'decided.taken': 'Décidé sans la personne',
  screens: 'Le contrôle visuel',
  'screens.none': "Aucun écran n'a été pris.",
  desktop: 'ordinateur',
  phone: 'téléphone',
  light: 'thème clair',
  dark: 'thème sombre',
  visuals: 'Les visuels retenus',
  'visuals.none': "Rien n'a été dessiné pour ce projet.",
  open: 'Ce qui reste ouvert',
  before: 'Ce qui existait avant',
  'before.what':
    "Ce projet avait {files} fichiers de code quand il a été adopté, le {day}, au commit {commit}. Aucun test d'acceptation n'a été écrit avant ce code.",
  'before.untouched':
    "{untouched} d'entre eux n'ont pas changé depuis : ce dossier n'en dit rien de plus que les tests qui les décrivent.",
  'before.unknown': "Ce commit n'est plus là : personne ne peut dire lesquels ont changé depuis.",
  'before.as-is':
    "La personne l'a pris tel quel, pour y travailler tout de suite : personne n'a conduit les étapes 0 à 3, et rien ici ne dit qu'elles ont été faites.",
  small: 'Un petit lot : un seul changement, que la personne a demandé en une phrase.',
  'small.unread': "Aucun autre agent ne l'a relu.",
  'before.batch':
    "Ce lot décrit ce qui existait avant l'adoption du projet : ses tests sont venus après leur code.",
  waivers: 'Cases levées',
  'waivers.none': "Aucune case n'a été levée.",
  'waivers.secret': "Quelque chose y ressemble à une clé, et n'en est pas une",
  'guard.off': "La porte des secrets n'était pas active : rien n'a cherché de clés dans les commits.",
  'guard.on': "La porte des secrets était active : chaque commit de l'agent a été lu avant d'être fait.",
  without: 'Décidé sans la personne',
  'without.about':
    "Elle n'avait rien dit, et le projet a continué avec ce que l'agent recommandait. Elle pouvait le changer à tout moment. Chaque case est prouvée quand même.",
  'without.kept': 'Ce qui a été retenu',
  'without.kit': 'Les fichiers de départ du projet',
  'without.mockup': "L'allure de « {name} »",
  'without.record': '{name}, acceptée par défaut',
  'without.repair': "Ce qui arrêtait le projet a été retiré du champ {name} : voici ce qu'il contenait",
  'without.screens': "Les écrans du lot {name}, que l'agent a regardés seul",
  'without.stage': "L'étape est finie, et personne ne l'a signée",
  workarounds: 'Contournements encore en place',
  'workarounds.none': "Aucun contournement n'est en place.",
  looked: 'Vérifié',
  'looked.in-place': 'en place',
  'looked.ready': 'prêt à retirer',
  'looked.failed': 'le contrôle a échoué, personne ne sait',
  where: 'Où',
  why: 'Pourquoi',
  remove: 'Comment le retirer',
  check: 'Son contrôle',
  since: 'Depuis',
  stage: 'Étape {stage}',
  history: 'Le brief',
  tests: 'tests dans la dernière suite',
};

const signs: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
/** Every word of the project is a text: it closes no tag, and hides nothing. */
const esc = (text: string): string => drawn(text).replace(/[&<>"']/g, (sign) => signs[sign] ?? sign);
/** The same day for everybody who reads it, wherever they are. */
const day = (at: string): string => esc(at.slice(0, 10));
const minute = (at: string): string => `${day(at)} ${esc(at.slice(11, 16))} UTC`;

const inline = (all: Inline[]): string =>
  all
    .map((one) => {
      if ('text' in one) return one.kind === 'code' ? `<code>${esc(one.text)}</code>` : esc(one.text);
      if (one.kind === 'link')
        return `${inline(one.inlines)} <span class="quiet">(${esc(one.address)})</span>`;
      const tag = one.kind === 'strike' ? 's' : one.kind;
      return `<${tag}>${inline(one.inlines)}</${tag}>`;
    })
    .join('');

/** A document in Markdown, under the titles of the page. */
const document = (blocks: Block[]): string =>
  blocks
    .map((one) => {
      if (one.kind === 'title') {
        const tag = `h${Math.min(one.level + 2, 6)}`;
        return `<${tag}>${inline(one.inlines)}</${tag}>`;
      }
      if (one.kind === 'text') return `<p>${inline(one.inlines)}</p>`;
      if (one.kind === 'code') return `<pre>${esc(one.text)}</pre>`;
      if (one.kind === 'quote') return `<blockquote>${document(one.blocks)}</blockquote>`;
      if (one.kind === 'rule') return '<hr>';
      if (one.kind === 'list') {
        const items = one.items.map((item) => `<li>${document(item)}</li>`).join('');
        return one.start === undefined ? `<ul>${items}</ul>` : `<ol start="${one.start}">${items}</ol>`;
      }
      return table(
        one.head.map(inline),
        one.rows.map((row) => row.map(inline)),
      );
    })
    .join('\n');

const table = (head: string[], rows: string[][]): string => {
  const cells = (tag: string, all: string[]) => all.map((one) => `<${tag}>${one}</${tag}>`).join('');
  const lines = rows.map((row) => `<tr>${cells('td', row)}</tr>`).join('\n');
  return `<table><thead><tr>${cells('th', head)}</tr></thead><tbody>${lines}</tbody></table>`;
};

const style = `
:root { color-scheme: light; --ink: #101418; --quiet: #56606b; --line: #d5dae0; --soft: #f5f6f8; --accent: #ffc400; }
@page { size: A4; margin: 18mm 15mm 20mm; }
* { box-sizing: border-box; }
body { margin: 0 auto; max-width: 960px; padding: 40px 28px 80px; background: #fff; color: var(--ink);
  font: 15px/1.55 Inter, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif; }
h1 { margin: 0; font-size: 34px; line-height: 1.2; }
h2 { margin: 0 0 16px; padding-top: 14px; border-top: 4px solid var(--accent); font-size: 24px; }
h3 { margin: 26px 0 8px; font-size: 18px; }
h4, h5, h6 { margin: 18px 0 6px; font-size: 15px; }
p { margin: 8px 0; overflow-wrap: anywhere; }
section { margin-top: 48px; }
code, pre { font: 13px/1.5 "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; overflow-wrap: anywhere; }
pre { padding: 12px 14px; border: 1px solid var(--line); border-radius: 8px; background: var(--soft); white-space: pre-wrap; }
blockquote { margin: 8px 0; padding-left: 14px; border-left: 3px solid var(--line); }
table { width: 100%; margin: 10px 0; border-collapse: collapse; font-size: 14px; }
th, td { padding: 7px 10px 7px 0; border-bottom: 1px solid var(--line); text-align: left; vertical-align: top; overflow-wrap: anywhere; }
th { color: var(--quiet); font-weight: 600; }
dl { display: grid; grid-template-columns: minmax(130px, auto) 1fr; gap: 4px 18px; margin: 8px 0; }
dt { color: var(--quiet); }
dd { margin: 0; overflow-wrap: anywhere; }
nav ol { margin: 6px 0; padding-left: 22px; }
a { color: inherit; }
.quiet { color: var(--quiet); }
.overline { margin: 0 0 6px; color: var(--quiet); font-size: 13px; font-weight: 600; letter-spacing: .06em; text-transform: uppercase; }
.totals { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; margin: 24px 0; padding: 0; list-style: none; }
.totals li { padding: 14px 16px; border: 1px solid var(--line); border-radius: 10px; }
.totals strong { display: block; font-size: 24px; line-height: 1.2; }
.card { margin: 14px 0; padding: 14px 18px; border: 1px solid var(--line); border-radius: 10px; }
.card > :first-child { margin-top: 0; }
.images { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 18px; align-items: start; }
figure { margin: 0; }
figure img { display: block; max-width: 100%; max-height: 230mm; border: 1px solid var(--line); border-radius: 8px; }
figcaption { margin-top: 6px; color: var(--quiet); font-size: 13px; }
.dropped h3 { text-decoration: line-through; }
@media print {
  /* A border on the very edge of the page is cut. */
  body { max-width: none; padding: 0 1px; font-size: 10.5pt; }
  section { margin-top: 36px; }
  #specs, #batches, #screens, #brief { margin-top: 0; break-before: page; }
  h2, h3, h4 { break-after: avoid; }
  tr, figure, .totals li { break-inside: avoid; }
  .images { grid-template-columns: repeat(2, 1fr); }
}
`;

export function pageOf(delivery: Delivery): string {
  const words = delivery.language === 'fr' ? fr : en;
  /** The words of this page alone can hold a tag: what they are filled with is a text. */
  const t = (key: Key, values: Record<string, string | number> = {}): string =>
    esc(words[key]).replace(/\{(\w+)\}/g, (whole, name: string) =>
      name in values ? esc(String(values[name])) : whole,
    );
  const colon = delivery.language === 'fr' ? ' :' : ':';
  const quoted = (text: string) => (delivery.language === 'fr' ? `« ${esc(text)} »` : `“${esc(text)}”`);
  const own = (label: string | Record<string, string>): string =>
    esc(
      typeof label === 'string'
        ? label
        : (label[delivery.language] ?? label.en ?? Object.values(label)[0] ?? ''),
    );
  const {
    before,
    batches,
    commit,
    waivers,
    workarounds,
    visuals,
    records,
    changes,
    specs,
    look,
    history,
    without = [],
  } = delivery;
  const live = batches.filter(({ status }) => status !== 'dropped');
  const done = batches.filter(({ status }) => status === 'done');
  const last = done.toSorted((a, b) => ((a.finishedAt ?? '') < (b.finishedAt ?? '') ? -1 : 1)).at(-1);
  const numberOf = (id: string) => batches.findIndex((one) => one.id === id) + 1;
  const nameOf = (id: string) => {
    const batch = batches.find((one) => one.id === id);
    return batch ? `${numberOf(id)} · ${batch.title}` : id;
  };
  const names = (ids: string[]) => ({ names: ids.map(nameOf).join(', ') });

  const countOf = (count: Count | undefined): string => {
    if (!count) return `<span class="quiet">${t('unproven')}</span>`;
    const green = t('green', { count: count.tests - count.failures - count.errors - count.skipped });
    return count.skipped > 0 ? `${green}, ${t('skipped', { count: count.skipped })}` : green;
  };
  const facts = (all: [string, string][]): string =>
    `<dl>${all.map(([name, value]) => `<dt>${name}</dt><dd>${value}</dd>`).join('')}</dl>`;
  const ran = (all: Ran[]): string =>
    all
      .map(({ model, effort }) =>
        effort ? `<code>${esc(model)}</code> (${t('effort')} ${esc(effort)})` : `<code>${esc(model)}</code>`,
      )
      .join(', ');
  const places = (place: Place): string =>
    'batch' in place ? `${t('batch')} ${esc(nameOf(place.batch))}` : t('stage', { stage: place.stage });
  const picture = (src: string, about: string): string => {
    const address = esc(src.split('/').map(encodeURIComponent).join('/'));
    return `<figure><img src="${address}" alt="${about}"><figcaption>${about}</figcaption></figure>`;
  };
  const goneOf = (gone: DeliveredBatch['gone']): string => {
    if (!gone) return '';
    const { count, tests } = gone;
    const items = tests.map(
      ({ name, why }) =>
        `<li><code>${esc(name)}</code><br>${why ? esc(why) : `<span class="quiet">${t('gone.mute')}</span>`}</li>`,
    );
    if (count > tests.length)
      items.push(`<li class="quiet">${t('gone.more', { count: count - tests.length })}</li>`);
    return `<h4>${t('gone', { count })}</h4>\n<ul>${items.join('')}</ul>`;
  };
  const batch = (one: DeliveredBatch): string => {
    const findings = one.findings.map((found) =>
      facts([
        [t('rule'), `${quoted(found.rule.words)} <span class="quiet">(${esc(found.rule.from)})</span>`],
        [t('seen'), `<code>${esc(found.seen)}</code>`],
        ...(found.corrected ? [[t('corrected'), esc(found.corrected)] as [string, string]] : []),
        ...(found.decided
          ? [[t(found.isTaken ? 'decided.taken' : 'decided'), esc(found.decided)] as [string, string]]
          : []),
      ]),
    );
    const isOver = one.status === 'done';
    const its = changes.filter(({ reopened }) => reopened.includes(one.id));
    return [
      `<div class="card${one.status === 'dropped' ? ' dropped' : ''}">`,
      `<h3>${esc(nameOf(one.id))} <span class="quiet">${t(`batch.${one.status}`)}</span></h3>`,
      one.isBefore ? `<p>${t('before.batch')}</p>` : '',
      one.isSmall ? `<p>${t('small')}${one.isReviewed ? '' : ` ${t('small.unread')}`}</p>` : '',
      isOver
        ? facts([
            ...(one.finishedAt ? [[t('finished'), minute(one.finishedAt)] as [string, string]] : []),
            [
              t('commit'),
              one.commit ? `<code>${esc(one.commit)}</code>` : `<span class="quiet">${t('unproven')}</span>`,
            ],
            [t('acceptance'), countOf(one.acceptance)],
            [t('suite'), countOf(one.suite)],
            ...(one.work ? [[t('work'), t(`work.${one.work}`)] as [string, string]] : []),
            ...(one.agent ? [[t('agent'), t(`agent.${one.agent}`)] as [string, string]] : []),
            ...(['session', 'quality'] as const).flatMap((who): [string, string][] =>
              one.models?.[who] ? [[t(`ran.${who}`), ran(one.models[who])]] : [],
            ),
          ])
        : '',
      ...its.map(({ number, at }) => `<p>${t('batch.reopened')} ${day(at)} (ADR ${esc(number)})</p>`),
      isOver ? goneOf(one.gone) : '',
      isOver && (!one.isSmall || one.isReviewed)
        ? `<h4>${t('findings')}</h4>${findings.join('\n') || `<p>${t('findings.none')}</p>`}`
        : '',
      '</div>',
    ].join('\n');
  };

  const signed = specs.signed.map(({ at, label }) => `<li>${own(label)}${colon} ${minute(at)}</li>`).join('');
  const decided = look
    ? `\n<p>${t(look.isTaken ? 'look.taken' : 'look', { answer: look.answer })} (${day(look.at)})</p>`
    : '';
  const byCodex = batches.filter(({ agent }) => agent === 'codex').length;
  const shots = batches.filter(({ screens }) => screens.length > 0);
  const sections: [string, string, string][] = [
    [
      'specs',
      t('specs'),
      `<h3>${t('signed')}</h3>${signed ? `<ul>${signed}</ul>` : `<p>${t('specs.none')}</p>`}${decided}\n${document(blocksOf(specs.text ?? ''))}`,
    ],
    [
      'decisions',
      t('decisions'),
      [
        table(
          [t('record'), '', t('status'), t('accepted'), t('batch')],
          records.map(({ number, title, status, acceptedAt, batch: its, replacedBy }) => [
            esc(number),
            esc(title),
            t(`status.${status as 'proposed' | 'accepted' | 'done' | 'superseded'}`) +
              (replacedBy.length > 0 ? ` ${t('by', { records: replacedBy.join(', ') })}` : ''),
            acceptedAt ? day(acceptedAt) : '',
            its ? String(its) : '',
          ]),
        ),
        `<h3>${t('changes')}</h3>`,
        changes.length === 0 ? `<p>${t('changes.none')}</p>` : '',
        ...changes.map(({ number, title, at, reopened, added, dropped, sections }) =>
          [
            `<div class="card"><h4>ADR ${esc(number)} · ${esc(title)} <span class="quiet">${day(at)}</span></h4>`,
            reopened.length > 0 ? `<p>${t('reopened', names(reopened))}</p>` : '',
            added.length > 0 ? `<p>${t('added', names(added))}</p>` : '',
            dropped.length > 0 ? `<p>${t('dropped', names(dropped))}</p>` : '',
            sections.length > 0 ? `<p>${t('sections', { names: sections.join(', ') })}</p>` : '',
            '</div>',
          ].join(''),
        ),
      ].join('\n'),
    ],
    ['batches', t('batches'), batches.map(batch).join('\n') || `<p>${t('batches.none')}</p>`],
    [
      'screens',
      t('screens'),
      shots
        .map(({ id, screens }) => {
          const all = screens.map(({ to, name, device, theme }) =>
            picture(to, [esc(name), t(device), ...(theme ? [t(theme)] : [])].join(' · ')),
          );
          return `<h3>${esc(nameOf(id))}</h3><div class="images">${all.join('\n')}</div>`;
        })
        .join('\n') || `<p>${t('screens.none')}</p>`,
    ],
    [
      'visuals',
      t('visuals'),
      visuals.length > 0
        ? `<div class="images">${visuals
            .map(({ to, element, title, theme }) =>
              picture(to, `${esc(element)} · ${esc(title)} · ${t(theme)}`),
            )
            .join('\n')}</div>`
        : `<p>${t('visuals.none')}</p>`,
    ],
    [
      'open',
      t('open'),
      [
        ...(before
          ? [
              `<div class="card"><h3>${t('before')}</h3><p>${t('before.what', {
                files: before.files,
                day: day(before.at),
                commit: before.commit.slice(0, 7),
              })}</p><p>${before.untouched === undefined ? t('before.unknown') : t('before.untouched', { untouched: before.untouched })}</p>${before.isAsIs ? `<p>${t('before.as-is')}</p>` : ''}</div>`,
            ]
          : []),
        ...(without.length > 0
          ? [
              `<h3>${t('without')}</h3><p>${t('without.about')}</p>`,
              table(
                [t('where'), '', t('without.kept')],
                without.map(({ stage, what, name, kept }) => [
                  t('stage', { stage }),
                  what === 'answer' ? esc(name) : t(`without.${what}`, { name: nameOf(name) }),
                  esc(kept),
                ]),
              ),
            ]
          : []),
        `<h3>${t('waivers')}</h3>`,
        waivers.length === 0 ? `<p>${t('waivers.none')}</p>` : '',
        ...waivers.map(
          ({ at, place, label, what, reason, secret }) =>
            `<div class="card"><h4>${label === undefined ? `<code>${esc(what)}</code>` : own(label)}</h4>` +
            `${facts([
              [t('where'), places(place)],
              [t('since'), minute(at)],
              ...(secret ? [[t('about'), t('waivers.secret')] as [string, string]] : []),
              [t('why'), esc(reason)],
            ])}</div>`,
        ),
        `<p>${t(delivery.isGuarded ? 'guard.on' : 'guard.off')}</p>`,
        ...(byCodex > 0 ? [`<p>${t('limits.codex', { count: byCodex })}</p>`] : []),
        `<h3>${t('workarounds')}</h3>`,
        workarounds.length === 0 ? `<p>${t('workarounds.none')}</p>` : '',
        ...workarounds.map(
          ({ id, what, files, why, remove, check, at, batch: its, looked }) =>
            `<div class="card"><h4>${esc(id)} · ${esc(what)}</h4>${facts([
              [t('where'), files.map((file) => `<code>${esc(file)}</code>`).join(', ')],
              [t('why'), esc(why)],
              [t('remove'), esc(remove)],
              [t('check'), esc(check)],
              ...(looked
                ? [
                    [
                      t('looked'),
                      `${minute(looked.at)}, ${t(`looked.${looked.state}`)}${looked.said ? ` (${esc(looked.said)})` : ''}`,
                    ] as [string, string],
                  ]
                : []),
              [t('since'), day(at) + (its ? ` (${t('batch')} ${esc(nameOf(its))})` : '')],
            ])}</div>`,
        ),
      ].join('\n'),
    ],
    ...(history === undefined
      ? []
      : [['brief', t('history'), document(blocksOf(history))] as [string, string, string]]),
  ];

  const packs = delivery.packs.map(({ name, version }) => `${name} ${version}`).join(', ');
  const totals: [string | number, string][] = [
    [`${done.length} / ${live.length}`, t('batches')],
    [last?.suite ? last.suite.tests - last.suite.skipped : '—', t('tests')],
    [waivers.length, t('waivers')],
    [workarounds.length, t('workarounds')],
  ];
  const id = commit?.id ?? '';
  return `<!doctype html>
<html lang="${delivery.language === 'fr' ? 'fr' : 'en'}">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' file:; style-src 'unsafe-inline'">
<meta name="viewport" content="width=device-width">
<title>${t('title')} · ${esc(delivery.name)}${id ? ` · ${esc(id.slice(0, 10))}` : ''}</title>
<style>${style}</style>
</head>
<body>
<header>
<p class="overline">${t('title')}</p>
<h1>${esc(delivery.name)}</h1>
<p>${t('about')}</p>
<p>${commit ? `${t('commit')} <code>${esc(id)}</code> · ${esc(commit.subject)} · ${minute(commit.at)}` : t('no-commit')}</p>
<p class="quiet">${t('made', { at: `${delivery.at.slice(0, 10)} ${delivery.at.slice(11, 16)} UTC`, product: delivery.product, packs })}</p>
${delivery.key ? `<p class="quiet">${t('key', { key: delivery.key })}</p>\n` : ''}<ul class="totals">${totals.map(([count, name]) => `<li><strong>${count}</strong> ${name}</li>`).join('')}</ul>
</header>
<nav><h3>${t('contents')}</h3><ol>${sections.map(([key, name]) => `<li><a href="#${key}">${name}</a></li>`).join('')}</ol></nav>
${sections.map(([key, name, inside]) => `<section id="${key}">\n<h2>${name}</h2>\n${inside}\n</section>`).join('\n')}
</body>
</html>
`;
}
