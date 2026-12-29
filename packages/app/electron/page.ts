import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { imageTypeOf } from '@dummy-proof/engine';

/**
 * The interface has an origin of its own. Under `file:`, the page policy would let it load any file of the
 * machine.
 */
export const scheme = 'dummy-proof';
export const origin = `${scheme}://app`;

const types: Record<string, string> = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
};

/** The file of the interface an address asks for, or nothing: another host, or a way out of the folder. */
export function fileOf(folder: string, address: string): string | undefined {
  const { host, pathname } = new URL(address);
  if (host !== 'app') return undefined;
  const names: string[] = [];
  for (const part of pathname.slice(1).split('/')) {
    let name: string;
    try {
      name = decodeURIComponent(part);
    } catch {
      return undefined;
    }
    // A name is one step down: never a separator, a drive, a parent or an end of string.
    if (name === '' || name === '.' || name === '..' || /[\\/:\0]/.test(name)) return undefined;
    names.push(name);
  }
  return join(folder, ...names);
}

/** Answers the requests of the interface with its files, and with the images the app has drawn or read in a project. */
export function serve(
  folder: string,
  drawn: (name: string) => Promise<Uint8Array | undefined> = async () => undefined,
): (request: Request) => Promise<Response> {
  return async ({ url }) => {
    const { host, pathname } = new URL(url);
    const name = host === 'app' && /^\/drawn\/([\da-f]{64})\.png$/.exec(pathname)?.[1];
    if (name) {
      const image = await drawn(name).catch((error: unknown) => console.error(error));
      // The same name can be asked for again after a change: it is never the browser that answers.
      if (!image) return new Response(null, { status: 404 });
      const headers = {
        // A drawing that is written as a text is the only one without a sign of its own.
        'content-type': imageTypeOf(Buffer.from(image)) ?? 'image/svg+xml',
        'cache-control': 'no-store',
        // A drawing of a project can hold a program and addresses: it is looked at, and does nothing.
        'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      };
      return new Response(new Uint8Array(image), { headers });
    }
    const file = fileOf(folder, url);
    if (!file) return new Response(null, { status: 404 });
    try {
      const type = types[extname(file)] ?? 'application/octet-stream';
      return new Response(new Uint8Array(await readFile(file)), { headers: { 'content-type': type } });
    } catch (error) {
      console.error(error);
      return Response.error();
    }
  };
}
