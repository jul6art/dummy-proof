import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { areas, waitings } from '@dummy-proof/engine';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { checkReport, home, pageOf, systemOf } from '../electron/defects.ts';
import { keysOfPlaces, places } from '../electron/places.ts';

const report = {
  title: 'An answer is not recorded',
  area: areas[3],
  happened: 'It says "no" & stops',
  expected: 'It is recorded',
  steps: '1. Ask\n2. Answer',
  stage: 'Stage 0',
};
const versions = { version: '0.1.0', system: 'macOS 27.0', agent: 'Claude Code 2.1.355' };
const form = parse(
  readFileSync(
    fileURLToPath(new URL('../../../.github/ISSUE_TEMPLATE/bug_report.yml', import.meta.url)),
    'utf8',
  ),
) as { body: { id?: string; attributes: { options?: unknown[] } }[] };

describe('the page of a defect', () => {
  it('is the form of the repository, filled in', () => {
    const { url, toPaste } = pageOf(report, versions, 'darwin');
    const { origin, pathname, searchParams } = new URL(url);
    expect(`${origin}${pathname}`).toBe(`${home}/issues/new`);
    const { template, title, ...fields } = Object.fromEntries(searchParams);
    expect({ template, title }).toEqual({ template: 'bug_report.yml', title: report.title });
    expect(fields).toMatchObject({ actual: report.happened, reproduction: report.steps, ...versions });
    // Each one is a field that the form has.
    const ids = form.body.map(({ id }) => id);
    for (const name of Object.keys(fields)) expect(ids).toContain(name);
    expect(form.body.find(({ id }) => id === 'area')?.attributes.options).toEqual([...areas]);
    expect(toPaste).toBeUndefined();
  });

  it('gives the text to paste when its address would be too long', () => {
    const long = { ...report, happened: 'x'.repeat(3_000) };
    expect(pageOf(long, versions, 'darwin').toPaste).toBeUndefined();
    const { url, toPaste } = pageOf(long, versions, 'win32');
    expect(url.length).toBeLessThan(2_000);
    expect(new URL(url).searchParams.get('title')).toBe(report.title);
    expect(toPaste).toContain(long.happened);
  });

  it('is private when somebody could use it against others', () => {
    const { url, toPaste } = pageOf({ ...report, isSecurity: true }, versions);
    expect(url).toBe(`${home}/security/advisories/new`);
    expect(toPaste).toContain(report.happened);
  });

  it('takes the words of the person, and nothing that looks like a key', () => {
    expect(checkReport(report)).toEqual(report);
    expect(checkReport({ ...report, steps: ' ' })).toBe('damaged');
    expect(checkReport({ ...report, area: 'Elsewhere' })).toBe('damaged');
    expect(checkReport({ ...report, happened: `ghp_${'a1B2'.repeat(9)}` })).toBe('secret');
    expect(checkReport(undefined)).toBe('damaged');
  });

  it('names the system as people do', () => {
    expect([systemOf('darwin', '27.0'), systemOf('win32', '10.0.26100')]).toEqual([
      'macOS 27.0',
      'Windows 10.0.26100',
    ]);
  });
});

it('has the agent name each button with the very words of the screen', async () => {
  // The interface is compiled apart: its texts are only read here.
  const textsOf = async (language: string): Promise<Record<string, string>> => {
    const file = new URL(`../ui/text/${language}.ts`, import.meta.url).href;
    return ((await import(file)) as Record<string, Record<string, string>>)[language] ?? {};
  };
  const texts = { en: await textsOf('en'), fr: await textsOf('fr') };
  for (const language of ['en', 'fr'] as const) {
    expect(places[language].tab).toBe(texts[language]['tabs.session']);
    for (const one of waitings)
      expect(places[language].buttons[one], one).toBe(texts[language][keysOfPlaces[one]]);
  }
});
