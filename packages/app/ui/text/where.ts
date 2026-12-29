import type { Where } from '../../electron/api';
import { stages } from '../kit/stage-rail';
import type { PlainKey } from './en';
import { summaryOf, whenOf } from './proofs';
import type { Translator } from './translator';
import { drawn } from './written';

/** What the panel says, heading by heading. An empty one is not shown. */
export interface Lines {
  status: string;
  running: string[];
  done: string[];
  next: string[];
  open: string[];
}

/** The first ones, then how many more there are. */
function some(names: string[], t: Translator, most = 3): string {
  const list = names.slice(0, most).join(', ');
  return names.length > most ? t.text('where.more', { list, count: names.length - most }) : list;
}

/** What is at work: the batch during the development, otherwise the stage. */
function whatOf({ stage, place, batches, small }: Where, t: Translator): string {
  if (small) return t.text('where.small', { title: drawn(small.title) });
  if ('batch' in place) {
    const position = batches.findIndex(({ id }) => id === place.batch) + 1;
    return t.text('where.batch', { position, count: batches.length, name: place.batch });
  }
  return t.text('where.stage', { n: stage, stage: t.text(stages[stage] ?? 'stage.kickoff') });
}

const waits: Record<NonNullable<Where['for']>, PlainKey> = {
  permission: 'where.is.permission',
  answer: 'where.is.answer',
  signature: 'where.is.signature',
  batch: 'where.is.batch',
  change: 'where.is.change',
  message: 'where.is.message',
  agent: 'where.is.agent',
};

function statusOf(where: Where, now: number, t: Translator): string {
  const { status, since } = where;
  if (status === 'working') return t.text('where.is.working', { what: whatOf(where, t) });
  if (status === 'done') return t.text('where.is.done');
  const text = t.text(status === 'blocked' ? 'where.is.blocked' : waits[where.for ?? 'message']);
  return since ? `${text} (${whenOf(since, now, t)})` : text;
}

function doneOf(
  { stage, batches, boxes, repository, status, isAsIs }: Where,
  now: number,
  t: Translator,
): string[] {
  // The first four were taken as they were: nobody has done them.
  const signed = (status === 'done' ? stage + 1 : stage) - (isAsIs ? 4 : 0);
  const finished = batches.filter((one) => one.status === 'done');
  // What the person has dropped is neither done nor to be done.
  const count = batches.filter((one) => one.status !== 'dropped').length;
  const proven = boxes.filter((one) => one.status === 'ticked').length;
  const { commit, changed = 0, ahead = 0 } = repository ?? {};
  return [
    ...(isAsIs ? [t.text('where.done.as-is')] : []),
    ...(signed === 1 ? [t.text('where.done.stages.one')] : []),
    ...(signed > 1 ? [t.text('where.done.stages', { count: signed })] : []),
    ...(finished.length > 0
      ? [
          t.text('where.done.batches', {
            done: finished.length,
            count,
            name: finished.at(-1)?.id ?? '',
          }),
        ]
      : []),
    ...(proven > 0 ? [t.text('where.done.boxes', { proven, count: boxes.length })] : []),
    ...(commit
      ? [
          t.text('where.done.commit', {
            subject: drawn(commit.subject),
            id: commit.id,
            when: whenOf(commit.at, now, t),
          }),
        ]
      : []),
    ...(changed === 1 ? [t.text('where.done.changed.one')] : []),
    ...(changed > 1 ? [t.text('where.done.changed', { count: changed })] : []),
    ...(ahead === 1 ? [t.text('where.done.ahead.one')] : []),
    ...(ahead > 1 ? [t.text('where.done.ahead', { count: ahead })] : []),
  ];
}

function nextOf({ stage, place, batches, boxes, status }: Where, t: Translator): string[] {
  if (status === 'done') return [];
  const empty = boxes.filter((one) => one.status === 'empty').map((one) => drawn(t.own(one.label)));
  const left = batches.filter(
    (one) =>
      one.status !== 'done' && one.status !== 'dropped' && !('batch' in place && place.batch === one.id),
  );
  const after = stages[stage + 1];
  return [
    ...(empty.length > 0 ? [t.text('where.next.boxes', { boxes: some(empty, t) })] : []),
    ...(left.length > 0
      ? [
          t.text('where.next.batches', {
            batches: some(
              left.map(({ id }) => id),
              t,
            ),
          }),
        ]
      : []),
    ...(after && left.length === 0 && !('batch' in place)
      ? [t.text('where.next.stage', { n: stage + 1, stage: t.text(after) })]
      : []),
  ];
}

function openOf({ boxes, strays }: Where, now: number, t: Translator): string[] {
  const failed = boxes.filter((one) => one.status === 'empty' && (one.stale || one.last?.reason));
  const waived = boxes.filter((one) => one.waiver);
  return [
    ...failed.slice(0, 5).map((one) => `${drawn(t.own(one.label))} · ${summaryOf(one, now, t).text}`),
    ...(failed.length > 5 ? [t.text('where.open.failed', { count: failed.length - 5 })] : []),
    ...(strays.length === 1 ? [t.text('where.open.strays.one')] : []),
    ...(strays.length > 1 ? [t.text('where.open.strays', { count: strays.length })] : []),
    ...waived.map((one) =>
      t.text('where.open.waived', {
        box: drawn(t.own(one.label)),
        reason: drawn(one.waiver?.reason ?? ''),
      }),
    ),
  ];
}

/** Says where a project is, in the order that never changes. The state, not the story: no file, and nothing printed. */
export function linesOf(where: Where, now: number, t: Translator): Lines {
  const { running, boxes } = where;
  const label = boxes.find(({ id }) => id === running?.box)?.label ?? running?.box ?? '';
  return {
    status: statusOf(where, now, t),
    running: running
      ? [t.text('where.running.proof', { box: drawn(t.own(label)), when: whenOf(running.at, now, t) })]
      : [],
    done: doneOf(where, now, t),
    next: nextOf(where, t),
    open: openOf(where, now, t),
  };
}
