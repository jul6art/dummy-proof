// The brand assets of Dummy-Proof, generated from the mark: a yellow disc, two ink quarters, a ring.
// `npm run brand` writes assets/brand/ and .github/assets/. Nothing else writes them: change this script,
// never its output. It needs the browser of Playwright once: `npx playwright install --only-shell chromium`.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const BRAND = join(ROOT, 'assets', 'brand');
const GITHUB = join(ROOT, '.github', 'assets');
const YELLOW = '#FFC400';
const INK = '#101418';
const NIGHT = '#0F1317';

// The mark: a yellow disc, two ink quarters (top right, bottom left), a ring.
const quarters = (fill: string) =>
  `<path d="M32 32V4a28 28 0 0 1 28 28Z" fill="${fill}"/><path d="M32 32v28A28 28 0 0 1 4 32Z" fill="${fill}"/>`;
const mark = (ring: string) =>
  `<circle cx="32" cy="32" r="28" fill="${YELLOW}"/>${quarters(INK)}<circle cx="32" cy="32" r="28" fill="none" stroke="${ring}" stroke-width="4"/>`;
const svg = (inner: string, box = '0 0 64 64', extra = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}"${extra}>${inner}</svg>\n`;
const titled = (inner: string) => `<title>Dummy-Proof</title>${inner}`;

const SVG = {
  // On a light background, an ink ring; on a dark one, a yellow ring.
  logo: svg(titled(mark(INK)), '0 0 64 64', ' role="img"'),
  logoDark: svg(titled(mark(YELLOW)), '0 0 64 64', ' role="img"'),
  // One colour (currentColor): engraving, print, menu bars.
  mono: svg(
    titled(
      '<path d="M32 32H4A28 28 0 0 1 32 4Z" fill="currentColor"/><path d="M32 32h28a28 28 0 0 1-28 28Z" fill="currentColor"/>' +
        '<circle cx="32" cy="32" r="28" fill="none" stroke="currentColor" stroke-width="4"/>',
    ),
    '0 0 64 64',
    ' role="img"',
  ),
  // Favicon: the ring follows the theme of the browser.
  favicon: svg(
    '<style>.r{stroke:' +
      INK +
      '}@media (prefers-color-scheme:dark){.r{stroke:' +
      YELLOW +
      '}}</style>' +
      `<circle cx="32" cy="32" r="28" fill="${YELLOW}"/>${quarters(INK)}<circle class="r" cx="32" cy="32" r="28" fill="none" stroke-width="4"/>`,
  ),
  // Application icon: the mark on an ink tile, full bleed (Windows, Linux) and on the macOS grid (margins).
  icon: svg(
    `<rect width="1024" height="1024" rx="228" fill="${INK}"/><g transform="translate(192 192) scale(10)">${mark(YELLOW)}</g>`,
    '0 0 1024 1024',
  ),
  iconMac: svg(
    `<rect x="100" y="100" width="824" height="824" rx="185" fill="${INK}"/><g transform="translate(256 256) scale(8)">${mark(YELLOW)}</g>`,
    '0 0 1024 1024',
  ),
  // Avatar: full bleed, square corners. The platform rounds them itself.
  avatar: svg(
    `<rect width="512" height="512" fill="${INK}"/><g transform="translate(96 96) scale(5)">${mark(YELLOW)}</g>`,
    '0 0 512 512',
  ),
};

// The fonts are inlined: the output does not depend on a font server.
const require = createRequire(import.meta.url);
const face = (family: string, weight: number) => {
  const file = `@fontsource/${family.toLowerCase()}/files/${family.toLowerCase()}-latin-${weight}-normal.woff2`;
  const data = readFileSync(require.resolve(file)).toString('base64');
  return `@font-face{font-family:${family};font-weight:${weight};src:url(data:font/woff2;base64,${data}) format('woff2')}`;
};
const FONTS = `<style>${face('Archivo', 800)}${face('Inter', 400)}${face('Inter', 500)}</style>`;

function write(file: string, data: string | Uint8Array): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, data);
}

// An .ico whose entries are PNG files, which Windows has read since Vista.
function ico(pngs: { size: number; data: Buffer }[]): Buffer {
  const head = Buffer.alloc(6 + 16 * pngs.length);
  head.writeUInt16LE(0, 0);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(pngs.length, 4);
  let offset = head.length;
  pngs.forEach(({ size, data }, i) => {
    const o = 6 + 16 * i;
    head.writeUInt8(size === 256 ? 0 : size, o);
    head.writeUInt8(size === 256 ? 0 : size, o + 1);
    head.writeUInt8(0, o + 2);
    head.writeUInt8(0, o + 3);
    head.writeUInt16LE(1, o + 4);
    head.writeUInt16LE(32, o + 6);
    head.writeUInt32LE(data.length, o + 8);
    head.writeUInt32LE(offset, o + 12);
    offset += data.length;
  });
  return Buffer.concat([head, ...pngs.map((p) => p.data)]);
}

const browser = await chromium.launch();
const png = async (markup: string, w: number, h = w, opaque = false) => {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  await page.setContent(
    '<!doctype html><html><head><meta charset="utf-8">' +
      FONTS +
      '<style>html,body{margin:0;background:transparent}' +
      'svg{display:block}</style></head><body>' +
      markup +
      '</body></html>',
    { waitUntil: 'networkidle' },
  );
  await page.evaluate(() => document.fonts.ready);
  const data = await page.screenshot({ omitBackground: !opaque, clip: { x: 0, y: 0, width: w, height: h } });
  await page.close();
  return data;
};
const sized = (s: string, n: number) => s.replace('<svg ', `<svg width="${n}" height="${n}" `);
const count = { svg: 0, png: 0 };
const putSvg = (file: string, s: string) => {
  write(file, s);
  count.svg++;
};
const putPng = (file: string, data: Buffer) => {
  write(file, data);
  count.png++;
};

// 1. The vectors.
putSvg(join(BRAND, 'logo.svg'), SVG.logo);
putSvg(join(BRAND, 'logo-dark.svg'), SVG.logoDark);
putSvg(join(BRAND, 'logo-mono.svg'), SVG.mono);
putSvg(join(BRAND, 'app', 'icon.svg'), SVG.icon);
putSvg(join(BRAND, 'app', 'icon-macos.svg'), SVG.iconMac);
putSvg(join(BRAND, 'favicon', 'favicon.svg'), SVG.favicon);
putSvg(join(GITHUB, 'logo.svg'), SVG.logo);
putSvg(join(GITHUB, 'logo-dark.svg'), SVG.logoDark);
putSvg(join(GITHUB, 'avatar.svg'), SVG.avatar);

// 2. The mark in PNG, transparent, for what does not read SVG.
for (const n of [64, 128, 256, 512, 1024]) {
  putPng(join(BRAND, 'png', `logo-${n}.png`), await png(sized(SVG.logo, n), n));
  putPng(join(BRAND, 'png', `logo-dark-${n}.png`), await png(sized(SVG.logoDark, n), n));
}

// 3. The application icons: Linux (one PNG per size), Windows (.ico), macOS (.icns).
const linux: Record<number, Buffer> = {};
for (const n of [16, 24, 32, 48, 64, 128, 256, 512, 1024]) {
  linux[n] = await png(sized(SVG.icon, n), n);
  putPng(join(BRAND, 'app', 'icons', `${n}x${n}.png`), linux[n] as Buffer);
}
putPng(join(BRAND, 'app', 'icon.png'), linux[1024] as Buffer);
write(
  join(BRAND, 'app', 'icon.ico'),
  ico([16, 24, 32, 48, 64, 128, 256].map((size) => ({ size, data: linux[size] as Buffer }))),
);
const set = join(mkdtempSync(join(tmpdir(), 'dummy-proof-')), 'icon.iconset');
mkdirSync(set);
for (const [n, name] of [
  [16, '16x16'],
  [32, '16x16@2x'],
  [32, '32x32'],
  [64, '32x32@2x'],
  [128, '128x128'],
  [256, '128x128@2x'],
  [256, '256x256'],
  [512, '256x256@2x'],
  [512, '512x512'],
  [1024, '512x512@2x'],
] as const) {
  writeFileSync(join(set, `icon_${name}.png`), await png(sized(SVG.iconMac, n), n));
}
let icns = 'left as it is (iconutil exists on macOS only)';
try {
  execFileSync('iconutil', ['-c', 'icns', set, '-o', join(BRAND, 'app', 'icon.icns')]);
  icns = 'ok';
} catch (error) {
  if (process.platform === 'darwin') throw error;
}
rmSync(dirname(set), { recursive: true, force: true });

// 4. The favicon and the page icons.
const fav: Record<number, Buffer> = {};
for (const n of [16, 32, 48]) fav[n] = await png(sized(SVG.logo, n), n);
write(
  join(BRAND, 'favicon', 'favicon.ico'),
  ico([16, 32, 48].map((size) => ({ size, data: fav[size] as Buffer }))),
);
putPng(join(BRAND, 'favicon', 'apple-touch-icon.png'), await png(sized(SVG.avatar, 180), 180, 180, true));
putPng(join(BRAND, 'favicon', 'icon-192.png'), await png(sized(SVG.icon, 192), 192));
putPng(join(BRAND, 'favicon', 'icon-512.png'), await png(sized(SVG.icon, 512), 512));

// 5. The menu bar and the notification area. A "Template" is black and alpha: macOS tints it.
const black = SVG.mono.replace(/currentColor/g, '#000');
putPng(join(BRAND, 'tray', 'trayTemplate.png'), await png(sized(black, 16), 16));
putPng(join(BRAND, 'tray', 'trayTemplate@2x.png'), await png(sized(black, 32), 32));
putPng(join(BRAND, 'tray', 'tray.png'), await png(sized(SVG.logoDark, 16), 16));
putPng(join(BRAND, 'tray', 'tray@2x.png'), await png(sized(SVG.logoDark, 32), 32));

// 6. The wordmark (the mark and the name, Archivo 800), transparent, 2x.
const word = (color: string, ring: string) =>
  `<div style="display:inline-flex;align-items:center;gap:20px;padding:8px 12px 8px 8px;font:800 64px/1 Archivo,sans-serif;` +
  `letter-spacing:-0.01em;color:${color}">${sized(svg(mark(ring)), 80)}<span>Dummy-Proof</span></div>`;
for (const [name, color, ring] of [
  ['wordmark', INK, INK],
  ['wordmark-dark', '#F2F4F7', YELLOW],
] as const) {
  const page = await browser.newPage({ viewport: { width: 900, height: 200 }, deviceScaleFactor: 2 });
  await page.setContent(
    '<!doctype html><html><head><meta charset="utf-8">' +
      FONTS +
      '<style>html,body{margin:0;background:transparent}</style></head><body>' +
      word(color, ring) +
      '</body></html>',
    { waitUntil: 'networkidle' },
  );
  await page.evaluate(() => document.fonts.ready);
  putPng(join(BRAND, `${name}.png`), await page.locator('div').screenshot({ omitBackground: true }));
  await page.close();
}

// 7. The numbers that the task bar of Windows shows on the icon of the app: from 1 to 9, then what is over, in one strip.
const numbers = [1, 2, 3, 4, 5, 6, 7, 8, 9, '9+'].map(
  (n) =>
    `<span style="width:32px;height:32px;border-radius:16px;background:#C42B1C;color:#fff;font:800 ${n === '9+' ? 19 : 23}px/32px Archivo,` +
    `sans-serif;text-align:center">${n}</span>`,
);
const strip = await png(`<div style="display:flex">${numbers.join('')}</div>`, 320, 32);
const lines = strip.toString('base64').match(/.{1,96}/g) ?? [];
write(
  join(ROOT, 'packages', 'app', 'electron', 'numbers.ts'),
  '// Written by `npm run brand`: change tools/brand/generate.ts, never this file.\n' +
    '/** A PNG of ten images of 32 points, one beside the other: from 1 to 9, then what is over. */\n' +
    `export const numbers: string = [\n${lines.map((line) => `  '${line}',\n`).join('')}].join('');\n`,
);
count.png++;

// 8. GitHub: the avatar and the social preview (1280 x 640).
putPng(join(GITHUB, 'avatar.png'), await png(sized(SVG.avatar, 512), 512, 512, true));
const rail = [1, 1, 1, 1, 2, 0, 0, 0]
  .map(
    (s) =>
      `<span style="flex:1;height:8px;border-radius:4px;background:${s === 1 ? YELLOW : s === 2 ? '#8A6C0A' : '#2A3340'}"></span>`,
  )
  .join('');
const social =
  `<div style="box-sizing:border-box;width:1280px;height:640px;background:${NIGHT};color:#F2F4F7;display:flex;flex-direction:column;` +
  `justify-content:center;padding:0 120px;font-family:Inter,sans-serif"><div style="display:flex;align-items:center;gap:32px">` +
  sized(svg(mark(YELLOW)), 128) +
  `<div style="font:800 104px/1 Archivo,sans-serif;letter-spacing:-0.01em">Dummy-Proof</div></div>` +
  `<div style="margin-top:40px;font-size:40px;line-height:1.3;color:#B4BDC9">Quality by default for vibe coding.</div>` +
  `<div style="margin-top:16px;font-size:28px;line-height:1.4;color:#9AA4B2">Stages your agent cannot skip. Boxes ticked by proof. Gates that really block.</div>` +
  `<div style="margin-top:56px;display:flex;gap:12px;width:640px">${rail}</div></div>`;
putPng(join(GITHUB, 'social-preview.png'), await png(social, 1280, 640, true));

await browser.close();
console.log(`svg: ${count.svg} | png: ${count.png} | ico: 2 | icns: ${icns}`);
