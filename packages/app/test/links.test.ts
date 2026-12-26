import { expect, it } from 'vitest';
import { opensOutside } from '../electron/links.ts';

it('opens https links outside the app, and nothing else', () => {
  expect(opensOutside('https://devinthehood.com/')).toBe(true);
  for (const url of [
    'http://devinthehood.com/',
    'file:///etc/passwd',
    'javascript:alert(1)',
    'data:text/html,x',
    'smb://host/share',
    'https:',
    '',
  ]) {
    expect(opensOutside(url), url).toBe(false);
  }
});
