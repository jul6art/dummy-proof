import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  answerTo,
  goesWith,
  isNamedHere,
  isOfWeb,
  mayBeHere,
  refusesToBeShown,
  Sites,
} from '../electron/preview-rules.ts';

const known = {
  isHere: (name: string) => isNamedHere(name) || name === 'clinic.test',
  isAllowed: (name: string) => name === 'shop.example',
};
const page = (url: string) => answerTo({ url, isPage: true }, known);
const part = (url: string, from?: string) =>
  answerTo({ url, isPage: false, ...(from === undefined ? {} : { from }) }, known);

describe('what a page can reach', () => {
  it('shows the pages of this computer, and the ones of a site that the person said yes to', () => {
    for (const url of [
      'http://localhost:3000/',
      'https://clinic.localhost/',
      'http://127.0.0.1:1/',
      'http://[::1]/',
      'http://clinic.test/',
      'https://shop.example/',
    ])
      expect(page(url), url).toBe('yes');
    for (const url of [
      'https://other.example/',
      'http://192.168.1.4/',
      'https://localhost.example/',
      // Named like this computer, and of somebody else.
      'http://127.outside.example/',
      'http://127.0.0.1.outside.example/',
      'http://notlocalhost/',
    ])
      expect(page(url), url).toBe('ask');
  });

  it('never shows a file, a program or a page of the app', () => {
    for (const url of [
      'file:///etc/hosts',
      'dummy-proof://app/index.html',
      'javascript:1',
      'data:text/html,x',
      '?',
    ])
      expect(page(url), url).toBe('no');
    for (const url of ['file:///etc/hosts', 'dummy-proof://app/index.html'])
      expect(part(url, 'http://localhost:3000'), url).toBe('no');
  });

  it('gives a page of this computer what is there, and asks for the rest', () => {
    const from = 'http://localhost:3000';
    for (const url of [
      'http://localhost:4000/api',
      'ws://localhost:3000/',
      'data:image/png,x',
      'https://shop.example/a.js',
    ])
      expect(part(url, from), url).toBe('yes');
    expect(part('https://fonts.example/a.css', from)).toBe('ask');
  });

  it('gives a page of a site what a browser gives it, and nothing of this computer', () => {
    const from = 'https://shop.example';
    expect(part('https://images.example/a.png', from)).toBe('yes');
    for (const url of ['http://localhost:3000/', 'ws://127.0.0.1:9/', 'http://clinic.test/'])
      expect(part(url, from), url).toBe('no');
  });

  it('takes what does not say where it comes from for something of elsewhere', () => {
    for (const from of [undefined, 'null', '']) {
      expect(part('http://localhost:3000/', from)).toBe('no');
      expect(part('https://images.example/a.png', from)).toBe('ask');
    }
  });
});

it('knows the address of a page from what the system would open with a program', () => {
  for (const url of ['http://localhost:3000/', 'https://shop.example/a?b'])
    expect(isOfWeb(url), url).toBe(true);
  for (const url of [
    'file:///a.command',
    'ssh://a',
    'smb://a/b',
    'dummy-proof://app/',
    'data:text/html,x',
    '',
  ])
    expect(isOfWeb(url), url).toBe(false);
});

it('looks for the names that can be the one of this computer, and for no other', () => {
  for (const name of ['clinic.test', 'my-mac.local', 'clinic', 'app.home.arpa'])
    expect(mayBeHere(name), name).toBe(true);
  for (const name of ['shop.example', 'test.example', 'clinic.dev', ''])
    expect(mayBeHere(name), name).toBe(false);
});

it('knows a site that refuses to be shown in another product', () => {
  for (const headers of [
    { 'X-Frame-Options': ['DENY'] },
    { 'x-frame-options': ['sameorigin'] },
    { 'Content-Security-Policy': ["default-src 'self'; frame-ancestors 'none'"] },
    { 'content-security-policy': ['frame-ancestors https://a.example', 'frame-ancestors *'] },
  ])
    expect(refusesToBeShown(headers), JSON.stringify(headers)).toBe(true);
  for (const headers of [
    {},
    { 'Content-Security-Policy': ["default-src 'self'"] },
    { 'Content-Security-Policy': ['frame-ancestors *'], 'X-Frame-Options': ['DENY'] },
    { 'X-Frame-Options': ['ALLOWALL'] },
  ])
    expect(refusesToBeShown(headers), JSON.stringify(headers)).toBe(false);
});

it('keeps the sites of each project apart, from one time to the next', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'dp-sites-')), 'sites.json');
  const sites = new Sites(file);
  sites.allow('/a', 'shop.example');
  sites.allow('/a', 'shop.example');
  sites.allow('/b', 'other.example');
  const again = new Sites(file);
  expect(again.isAllowed('/a', 'shop.example')).toBe(true);
  expect(again.isAllowed('/a', 'other.example')).toBe(false);
  expect(again.isAllowed('/b', 'shop.example')).toBe(false);
  expect(again.takeBack('/a', 'shop.example')).toBe(true);
  expect(again.takeBack('/a', 'shop.example')).toBe(false);
  expect(again.takeBack('/a', 'other.example')).toBe(false);
  expect([new Sites(file).of('/a'), new Sites(file).of('/b')]).toEqual([[], ['other.example']]);
  expect(new Sites(file).of('constructor')).toBeUndefined();
  again.allow('/a', 'shop.example');
  again.forget('/a');
  expect(new Sites(file).isAllowed('/a', 'shop.example')).toBe(false);
  writeFileSync(file, '{"projects": {"/a": "shop.example", "/b": [3, "x.example"]}}');
  expect(new Sites(file).isAllowed('/a', 'shop.example')).toBe(false);
  expect(new Sites(file).isAllowed('/b', 'x.example')).toBe(true);
});

it('takes a cookie away with its site, and leaves the one that another site of the domain reads', () => {
  const [gone, stay] = [['a.site.example'], ['b.site.example', 'localhost']];
  expect(goesWith('a.site.example', gone, stay)).toBe(true);
  expect(goesWith('b.site.example', gone, stay)).toBe(false);
  // Either of them can have left it.
  expect(goesWith('.site.example', gone, stay)).toBe(false);
  expect(goesWith('.site.example', gone, ['localhost', 'site.example.org', 'mysite.example'])).toBe(true);
  expect(goesWith('.site.example', gone, ['site.example'])).toBe(false);
  expect(goesWith('.a.site.example', gone, stay)).toBe(true);
  expect(goesWith('.other.example', gone, stay)).toBe(false);
});
