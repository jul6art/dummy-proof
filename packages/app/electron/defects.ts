// A defect of Dummy-Proof, on its way to its repository. The app opens the page there, filled in, in the browser of the person:
// they send it, with their account, or they do not.
import { areas, type DefectGiven, defectTexts, looksSecret } from '@dummy-proof/engine';

export const home = 'https://github.com/jul6art/dummy-proof';

/** What the form asks of the computer. */
export interface Versions {
  version: string;
  system: string;
  agent: string;
}

export interface ToOpen {
  url: string;
  /** What the page could not take in its address: it is for the person to paste. */
  toPaste?: string;
}

/** Windows gives an address of 2 081 characters at most to a browser, and GitHub refuses one that is far longer. */
const longestFor = (platform: string): number => (platform === 'win32' ? 2_000 : 7_500);

const textOf = (report: DefectGiven, { version, system, agent }: Versions): string =>
  [
    report.title,
    `Dummy-Proof ${version} · ${system} · ${agent}`,
    ...(report.stage ? [report.stage] : []),
    `What happened:\n${report.happened}`,
    `What was expected:\n${report.expected}`,
    `Steps:\n${report.steps}`,
  ].join('\n\n');

/** The page that takes this report. One that could be used against somebody goes where only the maintainers read it. */
export function pageOf(report: DefectGiven, versions: Versions, platform: string = process.platform): ToOpen {
  if (report.isSecurity) return { url: `${home}/security/advisories/new`, toPaste: textOf(report, versions) };
  const short = {
    template: 'bug_report.yml',
    title: report.title,
    ...versions,
    area: report.area,
    ...(report.stage ? { stage: report.stage } : {}),
  };
  const addressOf = (fields: Record<string, string>) => `${home}/issues/new?${new URLSearchParams(fields)}`;
  const whole = addressOf({
    ...short,
    expected: report.expected,
    actual: report.happened,
    reproduction: report.steps,
  });
  return whole.length <= longestFor(platform)
    ? { url: whole }
    : { url: addressOf(short), toPaste: textOf(report, versions) };
}

const systems: Partial<Record<string, string>> = { darwin: 'macOS', win32: 'Windows', linux: 'Linux' };
export const systemOf = (platform: string, version: string): string =>
  `${systems[platform] ?? platform} ${version}`;

const longest = { title: 120, stage: 160, text: 5_000 };

/** The report as the person corrected it. Their words are theirs: only what looks like a key goes nowhere. */
export function checkReport(message: unknown): DefectGiven | 'secret' | 'damaged' {
  const said = Object(message) as Record<string, unknown>;
  const area = areas.find((one) => one === said.area);
  const textIn = (name: string, most: number) => {
    const text = said[name];
    return typeof text === 'string' && text.trim() && text.length <= most ? text.trim() : undefined;
  };
  const texts = defectTexts.map((name) => textIn(name, name === 'title' ? longest.title : longest.text));
  if (!area || texts.some((one) => one === undefined)) return 'damaged';
  const stage = textIn('stage', longest.stage);
  if ([...texts, stage].some((one) => one !== undefined && looksSecret(one))) return 'secret';
  return {
    ...(Object.fromEntries(defectTexts.map((name, i) => [name, texts[i]])) as Pick<
      DefectGiven,
      (typeof defectTexts)[number]
    >),
    area,
    ...(stage ? { stage } : {}),
    ...(said.isSecurity === true ? { isSecurity: true } : {}),
  };
}
