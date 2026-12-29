import { colored } from './coloring';
import { languageOf, runsOf } from './colors';

const kindsIn = (text: string, language: string) =>
  (colored(text, language) ?? []).flat().flatMap(([words, kind]) => (kind ? [[words, kind]] : []));

describe('the colors of a code', () => {
  it('are the ones of what each run is, line by line', () => {
    const lines = colored("/* two\nlines */\nexport const a = 'b'; // <b>1</b> &amp;\n", 'typescript');
    expect(lines).toHaveLength(4);
    expect(lines?.[0]).toEqual([['/* two', 'comment']]);
    expect(lines?.[1]).toEqual([['lines */', 'comment']]);
    expect(lines?.[2]).toEqual([
      ['export', 'keyword'],
      [' '],
      ['const', 'keyword'],
      [' a = '],
      ["'b'", 'string'],
      ['; '],
      ['// <b>1</b> &amp;', 'comment'],
    ]);
  });

  it.each([
    ['<?php\nfinal class Day { public int $n = 3; }\n', 'php', ['class', 'keyword']],
    ['{% if day %}<b class="x">{{ day }}</b>{% endif %}\n', 'twig', ['"x"', 'string']],
    ['a: "b" # c\n', 'yaml', ['# c', 'comment']],
    ['SELECT 1 FROM day;\n', 'sql', ['SELECT', 'keyword']],
    ['<p class="a">b</p>\n', 'xml', ['"a"', 'string']],
    ['def day(n):\n    return 1\n', 'python', ['day', 'title']],
  ])('know what is in %j', (text, language, run) => {
    expect(kindsIn(text, language)).toContainEqual(run);
    // Not a letter of it is another one.
    const lines = colored(text, language) ?? [];
    expect(lines.map((line) => line.map(([words]) => words).join('')).join('\n')).toBe(text);
  });

  it('are left when what comes back is not the text that was given', () => {
    expect(runsOf('<span class="hljs-string">a</span>', 'a')).toEqual([[['a', 'string']]]);
    expect(runsOf('<span class="hljs-string">b</span>', 'a')).toBeUndefined();
    expect(runsOf('<img src=x onerror=y>', 'a')).toBeUndefined();
    // A name that nobody knows is no color, and is not written on the screen.
    expect(runsOf('<span class="hljs-x onclick">a</span>', 'a')).toEqual([[['a']]]);
    expect(colored('a', 'nothing')).toBeUndefined();
  });

  it('are known by the name of a file, or by its first line', () => {
    const all = {
      'src/a.ts': 'typescript',
      'src/a.TSX': 'typescript',
      'templates/a.html.twig': 'twig',
      'src/Day.php': 'php',
      Dockerfile: 'dockerfile',
      'docker/Dockerfile.dev': 'dockerfile',
      Makefile: 'makefile',
      'composer.lock': 'json',
      'notes.txt': undefined,
      LICENSE: undefined,
      constructor: undefined,
      'a.constructor': undefined,
    };
    for (const [path, language] of Object.entries(all)) expect(languageOf(path), path).toBe(language);
    expect(languageOf('bin/console', '#!/usr/bin/env php\n<?php')).toBe('php');
    expect(languageOf('bin/start', '#!/bin/sh\n')).toBe('bash');
    expect(languageOf('bin/start', 'sh\n')).toBeUndefined();
  });
});
