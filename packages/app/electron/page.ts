import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';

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

/** Answers the requests of the interface with its files. */
export function serve(folder: string): (request: Request) => Promise<Response> {
  return async ({ url }) => {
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
