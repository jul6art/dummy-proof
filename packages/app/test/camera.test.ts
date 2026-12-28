// Where the app takes the screens of a product: on this computer, whatever a name says. The pictures are in the end-to-end tests.
import { beforeEach, expect, it, vi } from 'vitest';

const { lookup, setProxy, its } = vi.hoisted(() => ({
  lookup: vi.fn(),
  setProxy: vi.fn(),
  its: {} as { verify?: (asked: { hostname: string }, decide: (code: number) => void) => void },
}));
vi.mock('node:dns/promises', () => ({ lookup }));
vi.mock('electron', () => {
  const own = {
    webRequest: { onBeforeRequest: vi.fn(), onCompleted: vi.fn(), onErrorOccurred: vi.fn() },
    // What says whether a machine can be believed: it is set once, for all the pages.
    setCertificateVerifyProc: (verify: typeof its.verify) => Object.assign(its, { verify }),
    setPermissionRequestHandler: vi.fn(),
    setPermissionCheckHandler: vi.fn(),
    on: vi.fn(),
    setProxy,
    closeAllConnections: vi.fn(),
  };
  // It is the last thing done before a page is opened: nothing is drawn here.
  const BrowserWindow = vi.fn(function open() {
    throw new Error('a page opens');
  });
  return { BrowserWindow, session: { fromPartition: () => own } };
});

const { take } = await import('../electron/camera.ts');

const places: Record<string, string[]> = {
  'clinic.test': ['127.0.0.1', '::1'],
  'api.clinic.test': ['127.0.0.1'],
  'far.test': ['192.0.2.7'],
  '192.0.2.7': ['192.0.2.7'],
  // One of the two would do for the browser.
  'both.test': ['127.0.0.1', '192.0.2.7'],
};
beforeEach(() => {
  setProxy.mockReset();
  lookup.mockReset().mockImplementation(async (name: string) => {
    const found = places[name];
    if (!found) throw new Error('ENOTFOUND');
    return found.map((address) => ({ address }));
  });
});
const at = (address: string, more: object = {}) =>
  take({ address, steps: [], device: 'phone', origins: [new URL(address).origin], ...more });

it('opens a page of this computer, and none of another one, whatever its name says', async () => {
  for (const address of [
    'http://clinic.test:3000/',
    'http://localhost/',
    'http://a.localhost/',
    'http://[::1]:80/',
  ])
    await expect(at(address), address).rejects.toThrow('a page opens');
  setProxy.mockReset();
  for (const address of ['http://far.test/', 'http://both.test/', 'http://192.0.2.7/'])
    await expect(at(address), address).rejects.toMatchObject({
      why: 'elsewhere',
      about: new URL(address).origin,
    });
  await expect(at('http://nobody.test:81/')).rejects.toMatchObject({
    why: 'no-answer',
    about: 'http://nobody.test:81',
  });
  const signIn = { address: 'http://far.test/in', steps: [] };
  await expect(at('http://localhost/', { signIn })).rejects.toMatchObject({ why: 'elsewhere' });
  expect(setProxy).not.toHaveBeenCalled();
});

it('opens the site of the person where it is, and nothing beside it', async () => {
  const site = { origins: ['http://clinic.test:3000'], isOnline: true };
  await expect(at('https://far.test/clinic', site)).rejects.toThrow('a page opens');
  expect(setProxy).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ proxyBypassRules: '<-loopback>;far.test:443' }),
  );
  // One that the system does not find is for the browser to say.
  await expect(at('https://nobody.test/', site)).rejects.toThrow('a page opens');
  setProxy.mockReset();
  for (const address of ['https://clinic.test/', 'https://both.test/clinic'])
    await expect(at(address, site), address).rejects.toMatchObject({
      why: 'here',
      about: new URL(address).origin,
    });
  expect(setProxy).not.toHaveBeenCalled();
  const said = (hostname: string) => {
    const decide = vi.fn();
    its.verify?.({ hostname }, decide);
    return decide.mock.calls[0]?.[0];
  };
  expect(said('far.test')).toBe(-3);
  // The product under work signs its own certificate, and only it.
  await expect(at('https://clinic.test/')).rejects.toThrow('a page opens');
  expect(['far.test', 'clinic.test'].map(said)).toEqual([-3, 0]);
});

it('lets the page reach the other addresses of the product, when they are on this computer', async () => {
  const origins = ['http://clinic.test', 'https://api.clinic.test', 'http://far.test', 'http://nobody.test'];
  await expect(at('http://clinic.test/', { origins })).rejects.toThrow('a page opens');
  expect(setProxy).toHaveBeenCalledWith(
    expect.objectContaining({ proxyBypassRules: '<-loopback>;clinic.test:80;api.clinic.test:443' }),
  );
});
