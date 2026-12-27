// What keeps somebody out of a page, as the tool of the project sees it: axe-core, that the project has among what it is
// developed with. It runs beside the scripts of the page, that cannot reach it, and the page is not on this computer.
import type { Fault } from '@dummy-proof/engine';
import type { Took } from '@dummy-proof/engine/person';
import type { WebContents } from 'electron';
import { world } from './steps.ts';

/** On a page that never ends, nothing is said: the screens are there all the same. */
const longest = 20_000;
const most = 50;

/**
 * Asks for what is wrong for sure, and takes the serious ones. What a page holds from another place is not looked at: nothing
 * answers there.
 */
const look = `(async () => {
  if (typeof axe !== 'object' || typeof axe.run !== 'function' || typeof axe.version !== 'string') return undefined;
  const { violations } = await axe.run(document, { resultTypes: ['violations'], iframes: false });
  const faults = violations.map(({ id, impact, help, nodes }) => ({ id, impact, help, count: nodes.length, where: String(nodes[0]?.target ?? '') }));
  return { version: axe.version, faults };
})()`;

const line = (value: unknown, longest: number): string =>
  String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, longest);

/** What the tool said, or nothing when it is not one, or when it said nothing in time. */
export async function faultsOn(page: WebContents, tool: string): Promise<Took['found']> {
  let clock: NodeJS.Timeout | undefined;
  const late = new Promise<undefined>((done) => {
    clock = setTimeout(() => done(undefined), longest);
  });
  const asked = (async (): Promise<unknown> => {
    // A tool that is not what it says stops here, and the page stays as it is.
    await page.executeJavaScriptInIsolatedWorld(world, [{ code: `${tool}\n;undefined` }]);
    return page.executeJavaScriptInIsolatedWorld(world, [{ code: look }]);
  })().catch(() => undefined);
  const said = await Promise.race([asked, late]).finally(() => clearTimeout(clock));
  const { version, faults: found } = Object(said) as Record<string, unknown>;
  if (!Array.isArray(found)) return undefined;
  const faults = found
    .flatMap((one: Record<string, unknown>): Fault[] => {
      const { impact, count } = one;
      if (impact !== 'serious' && impact !== 'critical') return [];
      const [rule, about, where] = [line(one.id, 80), line(one.help, 300), line(one.where, 300)];
      return [{ rule, impact, about: about || rule, count: Math.max(1, Number(count) || 1), where }];
    })
    .slice(0, most);
  return { version: line(version, 40), faults };
}
