import type { BoxSeen, Expected, Failure, Reason } from '../../electron/api';
import type { BoxState } from '../kit/box';
import type { PlainKey, TextKey } from './en';
import { isField, labelOf } from './identity';
import type { Translator } from './translator';
import { commandLine, drawn } from './written';

export interface Summary {
  state: BoxState;
  text: string;
}

type Proof = NonNullable<BoxSeen['last']>;

export function whenOf(at: string, now: number, translator: Translator): string {
  const minutes = Math.floor((now - Date.parse(at)) / 60_000);
  if (minutes < 1) return translator.text('time.now');
  if (minutes < 60) return translator.text('time.minutes', { n: minutes });
  if (minutes < 24 * 60) return translator.text('time.hours', { n: Math.floor(minutes / 60) });
  return translator.date(at);
}

/** How long something took, or takes: an estimate has no seconds past the hour. */
export function durationOf(milliseconds: number, translator: Translator): string {
  const seconds = Math.max(0, Math.round(milliseconds / 1000));
  if (seconds < 60) return translator.text('time.seconds', { n: seconds });
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return translator.text('time.minutes.seconds', { m: minutes, s: seconds % 60 });
  return translator.text('time.hours.minutes', { h: Math.floor(minutes / 60), m: minutes % 60 });
}

function testsOf({ tests, failures, errors, skipped }: NonNullable<Proof['count']>, t: Translator): string {
  const passed = tests - failures - errors - skipped;
  const text = tests === 1 ? t.text('proof.tests.one', { passed }) : t.text('proof.tests', { tests, passed });
  return skipped > 0 ? t.text('proof.skipped', { text, skipped }) : text;
}

/** The tests that count, and how many wait for their batch. */
function suiteOf({ count, toCome = 0 }: Proof, t: Translator): string {
  const text = count ? testsOf(count, t) : '';
  if (!text || toCome === 0) return text;
  return toCome === 1
    ? t.text('proof.to-come.one', { text })
    : t.text('proof.to-come', { text, count: toCome });
}

/** The same, and how many of the last batch are not there any more: a suite can have as many as before without them. */
function greenSuiteOf(proof: Proof, t: Translator): string {
  const [text, count] = [suiteOf(proof, t), proof.gone?.count ?? 0];
  if (count === 0) return text;
  return count === 1 ? t.text('proof.gone.one', { text }) : t.text('proof.gone', { text, count });
}

const imagesOf = (count: number, t: Translator): string =>
  count === 1 ? t.text('proof.images.one') : t.text('proof.images', { count });

const waited = {
  proposals: 'expects.mockups.proposals',
  choices: 'expects.mockups.choices',
  images: 'expects.mockups.images',
} as const;

const planned = {
  batches: 'expects.breakdown.batches',
  records: 'expects.breakdown.records',
  tests: 'expects.breakdown.tests',
  accepted: 'expects.breakdown.accepted',
  done: 'expects.breakdown.done',
} as const;

/** The images of the screens of a batch, that wait for the person. None: it does not show any more what they saw. */
export function imagesToSee(count: number, t: Translator): string {
  if (count === 0) return t.text('ask.screens.none');
  return count === 1 ? t.text('ask.screens.one') : t.text('ask.screens', { count });
}

/** What a box waits for. */
function expectedText(expects: Expected, t: Translator): string {
  switch (expects.type) {
    case 'tests':
      if (expects.atLeast === 'last-batch') return t.text('expects.tests.last');
      return expects.atLeast
        ? t.text('expects.tests.floor', { count: expects.atLeast })
        : t.text('expects.tests');
    case 'coverage':
      return t.text('expects.coverage');
    case 'command':
      return t.text('expects.command', { command: commandLine(expects.command) });
    case 'filled':
      return t.text('expects.filled', { command: commandLine(expects.command) });
    case 'version':
      return t.text('expects.version');
    case 'score':
      if (expects.atLeast !== undefined && expects.atMost !== undefined)
        return t.text('expects.score.both', {
          atLeast: expects.atLeast,
          atMost: expects.atMost,
          file: expects.file,
        });
      return expects.atLeast === undefined
        ? t.text('expects.score.most', { atMost: expects.atMost ?? 0, file: expects.file })
        : t.text('expects.score', { atLeast: expects.atLeast, file: expects.file });
    case 'file':
      if (expects.during) return t.text('expects.file.during', { path: expects.path });
      if (expects.version) return t.text('expects.file.version', { path: expects.path });
      return t.text(expects.images ? 'expects.file.images' : 'expects.file', { path: expects.path });
    case 'capture':
      return t.text('expects.images');
    // It comes here as what the project has for it, or as a signature.
    case 'step':
      return t.text('expects.signature');
    case 'signature':
      if (expects.joined) return t.text('expects.signature.joined');
      return expects.of?.length
        ? t.text('expects.signature.of', { files: expects.of.join(', ') })
        : t.text('expects.signature');
    case 'rulings':
      return expects.in
        ? t.text('expects.rulings', { files: expects.in.join(', ') })
        : t.text('expects.decision');
    case 'mockups':
      return t.text(waited[expects.holds]);
    case 'brand':
      return t.text('expects.brand');
    case 'breakdown':
      return t.text(planned[expects.holds]);
    case 'acceptance':
      if (expects.holds === 'there') return t.text('expects.acceptance.there');
      return t.text(expects.holds === 'red' ? 'expects.acceptance.red' : 'expects.acceptance.green');
    case 'identity':
      return expects.of
        ? t.text('expects.identity.of', {
            fields: expects.of
              .filter(isField)
              .map((one) => labelOf(one, t))
              .join(', '),
          })
        : t.text('expects.identity');
    case 'review':
      return t.text('expects.review');
    case 'screens':
      return t.text('expects.screens');
    case 'faults':
      return t.text('expects.faults', { file: expects.tool });
    case 'workarounds':
      return t.text('expects.workarounds');
    case 'lookups':
      return t.text('expects.lookups');
    case 'secrets':
      return t.text('expects.secrets');
    case 'commit':
      return t.text('expects.commit');
    case 'delivery':
      return t.text('expects.delivery');
    case 'questions':
      return t.text('expects.questions');
    case 'kit':
      return t.text('expects.kit');
    case 'license':
      return t.text('expects.license');
  }
}

/** What ticked a box. */
function provenText(proof: Proof, t: Translator): string {
  const {
    expected,
    at,
    redAt,
    count,
    score,
    files,
    rulings = [],
    elements = [],
    batches = [],
    findings = [],
    screens = [],
    workarounds = [],
    commit = '',
    tree,
    fields,
    filled = { done: 0, of: 0 },
    version = '',
  } = proof;
  switch (expected.type) {
    case 'tests':
      return greenSuiteOf(proof, t);
    case 'coverage':
      if (!files?.length) return t.text('proof.coverage.none');
      return files.length === 1
        ? t.text('proof.coverage.one')
        : t.text('proof.coverage', { count: files.length });
    case 'command':
      return t.text(expected.prints === undefined ? 'proof.command' : 'proof.printed');
    case 'filled':
      return t.text('proof.filled', filled);
    case 'version':
      return t.text('proof.version', { version });
    case 'score':
      if (expected.atLeast !== undefined && expected.atMost !== undefined)
        return t.text('proof.score.both', {
          score: score ?? 0,
          atLeast: expected.atLeast,
          atMost: expected.atMost,
        });
      return expected.atLeast === undefined
        ? t.text('proof.score.most', { score: score ?? 0, atMost: expected.atMost ?? 0 })
        : t.text('proof.score', { score: score ?? 0, atLeast: expected.atLeast });
    case 'file':
      if (version) return t.text('proof.file.version', { path: expected.path, version });
      return t.text(expected.images ? 'proof.file.images' : 'proof.file', {
        path: files?.join(', ') ?? expected.path,
      });
    case 'capture':
      return imagesOf(expected.images.length, t);
    case 'mockups':
      if (elements.length === 0 && !files) return t.text('proof.nothing-drawn');
      if (expected.holds === 'images') return imagesOf(files?.length ?? 0, t);
      return t.text(expected.holds === 'choices' ? 'proof.mockups.choices' : 'proof.mockups.proposals', {
        elements: elements.join(', '),
      });
    case 'brand':
      return t.text(files ? 'proof.brand' : 'proof.brand.none');
    case 'breakdown':
      if (expected.holds === 'accepted') return t.text('proof.breakdown.accepted');
      if (expected.holds === 'records') return t.text('proof.breakdown.records');
      if (expected.holds === 'done') return t.text('proof.breakdown.done');
      if (expected.holds === 'batches')
        return batches.length === 1
          ? t.text('proof.breakdown.batches.one')
          : t.text('proof.breakdown.batches', { count: batches.length });
      return count
        ? t.text('proof.breakdown.tests', { red: count.failures + count.errors })
        : t.text('proof.breakdown.tests.later');
    case 'acceptance': {
      const { tests = 0 } = count ?? {};
      if (expected.holds === 'there') return t.text('proof.acceptance.there', { at: t.time(at) });
      if (expected.holds === 'red') return t.text('proof.acceptance.red', { tests, red: t.time(at) });
      return redAt
        ? t.text('proof.acceptance.green', { tests, red: t.time(redAt, at), green: t.time(at) })
        : t.text('proof.acceptance.green.only', { tests, green: t.time(at) });
    }
    case 'step':
      return t.text('proof.signed');
    case 'signature':
      if (expected.joined) return t.text('proof.signed.joined');
      return t.text(tree ? 'proof.signed' : 'proof.nothing-drawn');
    case 'identity':
      if (fields?.length === 0) return t.text('proof.nothing-drawn');
      return expected.of ? t.text('proof.identity.of') : t.text('proof.identity');
    case 'review': {
      const { length } = findings;
      if (length === 0) return t.text('proof.review.none');
      return length === 1 ? t.text('proof.review.one') : t.text('proof.review', { count: length });
    }
    case 'lookups':
      return workarounds.length === 0
        ? t.text('proof.lookups.none')
        : t.text('proof.lookups', { count: workarounds.length });
    case 'workarounds':
      if (workarounds.length === 0) return t.text('proof.workarounds.none');
      return workarounds.length === 1
        ? t.text('proof.workarounds.one')
        : t.text('proof.workarounds', { count: workarounds.length });
    case 'screens':
      if (screens.length === 0) return t.text('proof.screens.none');
      return screens.length === 1
        ? t.text('proof.screens.one')
        : t.text('proof.screens', { count: screens.length });
    case 'faults':
      if (screens.length === 0) return t.text('proof.screens.none');
      return screens.length === 1
        ? t.text('proof.faults.one', { version })
        : t.text('proof.faults', { count: screens.length, version });
    case 'secrets':
      return t.text('proof.secrets');
    case 'commit':
      return t.text('proof.commit', { commit: commit.slice(0, 7) });
    case 'delivery':
      return commit
        ? t.text('proof.delivery', { commit: commit.slice(0, 7) })
        : t.text('proof.delivery.alone');
    case 'questions':
      return t.text('proof.questions');
    case 'kit':
      return t.text('proof.kit', { files: files?.join(', ') ?? '' });
    case 'license':
      return t.text('proof.license', { file: files?.join(', ') ?? '' });
    case 'rulings': {
      const { length } = rulings;
      if (!expected.in) return t.text('proof.decision');
      if (length === 0) return t.text('proof.rulings.none');
      return length === 1 ? t.text('proof.rulings.one') : t.text('proof.rulings', { count: length });
    }
  }
}

/** The reasons that say it all, and the ones that name a file. */
const plain = {
  'no-command': 'reason.no-command',
  'no-repository': 'reason.no-repository',
  'covers-nothing': 'reason.covers-nothing',
  'not-started': 'reason.not-started',
  'too-long': 'reason.too-long',
  'too-much': 'reason.too-much',
  cancelled: 'reason.cancelled',
  'files-changed': 'reason.files-changed',
  'report-is-code': 'reason.report-is-code',
  'report-is-link': 'reason.report-is-link',
  'no-report': 'reason.no-report',
  'unreadable-report': 'reason.unreadable-report',
  'no-test': 'reason.no-test',
  'not-printed': 'reason.not-printed',
  'no-count': 'reason.no-count',
  'no-version': 'reason.no-version',
  'no-ruling': 'reason.no-ruling',
  'not-planned': 'reason.not-planned',
  'no-license': 'reason.no-license',
  'no-license-at-first': 'reason.no-license-at-first',
  'no-screens': 'reason.no-screens',
  'not-taken': 'reason.not-taken',
  'not-pushed': 'reason.not-pushed',
  'no-delivery': 'reason.no-delivery',
  'delivery-changed': 'reason.delivery-changed',
  'delivery-old': 'reason.delivery-old',
} as const satisfies Partial<Record<Reason, PlainKey>>;
const ofFiles = {
  'no-file': 'reason.no-file',
  'empty-file': 'reason.empty-file',
  'not-in-file': 'reason.not-in-file',
  'not-rewritten': 'reason.not-rewritten',
  'no-number': 'reason.no-number',
  'not-an-image': 'reason.not-an-image',
  'wrong-size': 'reason.wrong-size',
  'no-image': 'reason.no-image',
  'not-seen-image': 'reason.not-seen-image',
  'unread-image': 'reason.unread-image',
  'not-committed': 'reason.not-committed',
  'code-changed': 'reason.code-changed',
  'not-exercised': 'reason.not-exercised',
} as const satisfies Partial<Record<Reason, TextKey>>;

const ofBatches = {
  'no-acceptance-test': 'reason.no-acceptance-test',
  'not-seen': 'reason.not-seen',
  'green-tests': 'reason.green-tests',
  'batches-left': 'reason.batches-left',
} as const satisfies Partial<Record<Reason, TextKey>>;

/** Why the app could not take a screen. `about`: the address, or the words that are not on the page. */
export const failures = {
  'no-answer': 'screens.failure.no-answer',
  elsewhere: 'screens.failure.elsewhere',
  here: 'screens.failure.here',
  'error-page': 'screens.failure.error-page',
  'no-step': 'screens.failure.no-step',
  'too-slow': 'screens.failure.too-slow',
  'too-heavy': 'screens.failure.too-heavy',
  'not-drawn': 'screens.failure.not-drawn',
} as const satisfies Record<Failure, TextKey>;

/** Why the last proof did not tick the box. */
function refusedText(proof: Proof, t: Translator): string {
  const { reason, count, atLeast = 0, score = 0, exitCode, files = [], expected } = proof;
  const text = suiteOf(proof, t);
  switch (reason) {
    case undefined:
    case 'not-signed':
      return expectedText(expected, t);
    case 'not-agreed':
      return t.text('expects.agreement', { command: commandLine(proof.command ?? []) });
    case 'red-tests':
      return t.text('reason.red-tests', { text, red: (count?.failures ?? 0) + (count?.errors ?? 0) });
    case 'fewer-tests':
      return count?.skipped
        ? t.text('reason.fewer-tests.ran', { text, atLeast, ran: count.tests - count.skipped })
        : t.text('reason.fewer-tests', { text, atLeast });
    case 'skipped-tests':
      return t.text('reason.skipped-tests', { text });
    case 'not-approved':
      return files.length > 0
        ? t.text('reason.not-approved', { files: files.join(', ') })
        : t.text('expects.kit');
    case 'secret-found': {
      const places = (proof.found ?? []).map(({ path, line, commit }) => {
        const place = line ? `${path}:${line}` : path;
        return commit ? t.text('reason.secret-found.commit', { place, commit }) : place;
      });
      return t.text('reason.secret-found', { places: drawn(places.join(', ')) });
    }
    case 'below':
      return t.text('reason.below', {
        score,
        atLeast: expected.type === 'score' ? (expected.atLeast ?? 0) : atLeast,
      });
    case 'above':
      return t.text('reason.above', {
        score,
        atMost: expected.type === 'score' ? (expected.atMost ?? 0) : 0,
      });
    case 'exit-code':
      return t.text('reason.exit-code', { code: exitCode ?? '?' });
    case 'not-filled':
      return t.text('reason.not-filled', proof.filled ?? { done: 0, of: 0 });
    case 'other-version':
      return t.text('reason.other-version', { files: files.join(', '), version: proof.version ?? '' });
    case 'few-sources':
      return t.text('reason.few-sources', {
        files: files.join(', '),
        ...(proof.filled ?? { done: 0, of: 0 }),
      });
    case 'no-section':
      return t.text('reason.no-section', {
        files: files.join(', '),
        titles: (proof.sections ?? []).map((one) => t.own(one)).join(', '),
      });
    case 'not-answered':
      return proof.questions === 1
        ? t.text('reason.not-answered.one')
        : t.text('reason.not-answered', { count: proof.questions ?? 0 });
    case 'not-enough':
      return t.text('reason.not-enough', { elements: proof.elements?.join(', ') ?? '' });
    case 'not-chosen':
      return t.text('reason.not-chosen', { elements: proof.elements?.join(', ') ?? '' });
    case 'not-accepted':
      return files.length === 1
        ? t.text('reason.not-accepted.one')
        : t.text('reason.not-accepted', { count: files.length });
    case 'no-acceptance-test':
    case 'not-seen':
    case 'green-tests':
    case 'batches-left':
      return t.text(ofBatches[reason], { batches: proof.batches?.join(', ') ?? '' });
    case 'points-not-tested':
      return t.text('reason.points-not-tested', { points: proof.points?.join(', ') ?? '' });
    case 'batch-not-named': {
      const batches = proof.batches?.join(', ') ?? '';
      return files.length > 0
        ? t.text('reason.batch-not-named', { files: files.join(', '), batches })
        : t.text('reason.commit-not-named', { batches });
    }
    case 'no-commit':
      return t.text(expected.type === 'commit' ? 'reason.no-commit.batch' : 'reason.no-commit');
    case 'not-reviewed':
      return t.text('reason.not-reviewed');
    case 'open-findings': {
      const { findings = [] } = proof;
      return findings.length === 1
        ? t.text('reason.open-findings.one', { ids: findings.join(', ') })
        : t.text('reason.open-findings', { count: findings.length, ids: findings.join(', ') });
    }
    case 'take-failed':
      return [
        t.text('screens.failed', { name: proof.screens?.join(', ') ?? '' }),
        t.text(failures[proof.failure ?? 'not-drawn'], { about: proof.about ?? '' }),
      ].join(' ');
    case 'not-seen-yet':
      return imagesToSee(files.length, t);
    case 'not-looked-up':
    case 'lookup-failed':
      return t.text(reason === 'lookup-failed' ? 'reason.lookup-failed' : 'reason.not-looked-up', {
        ids: (proof.workarounds ?? []).join(', '),
      });
    case 'no-workarounds': {
      if (files.length > 0) return t.text('reason.register', { files: files.join(', ') });
      const { workarounds = [] } = proof;
      return workarounds.length > 0
        ? t.text('reason.workarounds-differ', { ids: workarounds.join(', ') })
        : t.text('reason.no-workarounds');
    }
    case 'to-redo':
      return t.text('reason.to-redo', { screens: proof.screens?.join(', ') ?? '' });
    case 'no-tool':
    case 'not-measured':
      return t.text(reason === 'no-tool' ? 'reason.no-tool' : 'reason.not-measured', {
        file: files[0] ?? '',
      });
    case 'faults-found':
      return t.text('reason.faults-found', {
        rules: [...new Set((proof.faults ?? []).map(({ rule }) => rule))].join(', '),
        screens: proof.screens?.join(', ') ?? '',
      });
    case 'not-written-down':
      return t.text('reason.not-written-down', { ids: proof.rulings?.join(', ') ?? '' });
    case 'field-missing': {
      const missing = proof.fields?.filter(isField).map((name) => labelOf(name, t)) ?? [];
      return t.text('reason.field-missing', { fields: missing.join(', ') });
    }
    case 'no-file':
    case 'empty-file':
    case 'not-in-file':
    case 'not-rewritten':
    case 'code-changed':
    case 'not-exercised':
    case 'not-committed':
    case 'no-number':
    case 'not-an-image':
    case 'wrong-size':
    case 'no-image':
    case 'not-seen-image':
    case 'unread-image':
      return t.text(ofFiles[reason], { files: files.join(', ') });
    default:
      return t.text(plain[reason]);
  }
}

/** A box in one line: the proof that ticked it and when, who let it go and why, or what it waits for. */
export function summaryOf(seen: BoxSeen, now: number, t: Translator): Summary {
  const { state, text } = lineOf(seen, now, t);
  // The names of files, and the words of a checklist, come from the project.
  return { state, text: drawn(text) };
}

function lineOf(
  { status, expects, last, stale, waiver, unsigned, goesOn }: BoxSeen,
  now: number,
  t: Translator,
): Summary {
  const dated = (text: string, at: string) => t.text('proof.when', { text, when: whenOf(at, now, t) });
  if (status === 'waived' && waiver) {
    // The engine writes no name: the files of a project can be public.
    const by = waiver.by === 'the person' ? t.text('proof.person') : waiver.by;
    return {
      state: 'waived',
      text: dated(t.text('proof.waived', { by, reason: waiver.reason }), waiver.at),
    };
  }
  if (status === 'ticked' && last) return { state: 'ok', text: dated(provenText(last, t), last.at) };
  if (unsigned) return { state: 'todo', text: t.text('expects.unsigned') };
  if (goesOn) return { state: 'todo', text: t.text('expects.goes-on') };
  if (stale) return { state: 'todo', text: t.text('proof.stale') };
  const theirs: (Reason | undefined)[] = [
    'not-agreed',
    'not-answered',
    'not-chosen',
    'not-accepted',
    'not-seen-yet',
    'no-delivery',
    'delivery-changed',
    'delivery-old',
  ];
  // Nothing failed: it is on its way.
  const early: (Reason | undefined)[] = ['no-commit', 'no-screens', 'not-taken', 'to-redo', 'batches-left'];
  if (last?.reason && theirs.includes(last.reason)) return { state: 'current', text: refusedText(last, t) };
  if (expects.type === 'signature' && (!last || last.reason === 'not-signed')) {
    return { state: 'current', text: expectedText(expects, t) };
  }
  // It is for the person, and nothing failed: they read it, and approve it or not.
  if (expects.type === 'kit')
    return { state: 'current', text: last ? refusedText(last, t) : expectedText(expects, t) };
  if (!last) return { state: 'todo', text: expectedText(expects, t) };
  if (early.includes(last.reason)) return { state: 'todo', text: refusedText(last, t) };
  return { state: 'failed', text: dated(refusedText(last, t), last.at) };
}
