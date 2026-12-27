// Where the product answers on this computer, and the accounts of demonstration to go in it. The file is in the project,
// and public when the project is: nothing real has a place there.
import { stringify } from 'yaml';
import { format } from './checklist.ts';
import { EngineError } from './errors.ts';
import { alone, readYaml, write } from './files.ts';
import { log } from './gate.ts';
import { isLocalHost } from './identity.ts';
import type { Project } from './project.ts';
import type { Step } from './screens.ts';
import { secretsIn } from './secrets.ts';

export interface DemoAddress {
  name: string;
  address: string;
}
export interface DemoAccount {
  role: string;
  login: string;
  password: string;
  /** It is one of demonstration, and the agent says so. */
  demo: true;
}
/** The page where somebody signs in, with the labels of its two fields and the words of its button. */
export interface SignIn {
  address: string;
  login: string;
  password: string;
  press: string;
}
export interface Demo {
  addresses: DemoAddress[];
  accounts: DemoAccount[];
  signIn?: SignIn;
}

const demoFile = '.dummy-proof/demo.yaml';
const most = 20;
const damaged = (message: string) => new EngineError('damaged', message);
const isLine = (value: unknown, longest = 200): value is string =>
  typeof value === 'string' && value.trim() !== '' && value.length <= longest && !/[\r\n]/.test(value);

/** The names that nobody has, kept for examples: a message to one of them goes nowhere. */
const isOfNobody = (domain: string): boolean =>
  /(^|\.)(example|test|localhost|invalid)$|(^|\.)example\.(com|org|net)$/i.test(domain);

function checkAddress(value: unknown): string {
  const url = isLine(value, 500) && URL.canParse(value) ? new URL(value) : undefined;
  if (!url || !/^https?:$/.test(url.protocol) || url.username || url.password)
    throw damaged('An address begins with http:// or https://, and has no name nor password in it');
  if (!isLocalHost(url.hostname))
    throw new EngineError(
      'outside',
      'These addresses are on this computer only: localhost, a name in ".localhost" or in ".test", or 127.0.0.1',
    );
  return url.href;
}

/**
 * What nobody has to read is not repeated in the refusal: it goes in the terminal, and in what the agent keeps. A password
 * can have any sign in it: it is the address of somebody when it is one from end to end.
 */
function checkWords({ role, login, password }: { role: string; login: string; password: string }): void {
  const domains = [role, login].flatMap((one) =>
    [...one.normalize('NFKC').matchAll(/@([\w.-]+)/g)].map(([, domain = '']) => domain),
  );
  const [, last] = /^[^\s@]+@([\w-]+(?:\.[\w-]+)*\.[a-z]{2,})$/i.exec(password.normalize('NFKC')) ?? [];
  if ([...domains, ...(last ? [last] : [])].some((domain) => !isOfNobody(domain)))
    throw new EngineError(
      'secret',
      'An account has the address of somebody: use one that nobody has, like "admin@example.test"',
    );
}

const listOf = (value: unknown, what: string): Record<string, unknown>[] => {
  if (!Array.isArray(value) || value.length > most) throw damaged(`${what} are a list of ${most} at most`);
  return value.map(Object);
};

function checkNames(names: string[], what: string): void {
  if (new Set(names).size < names.length) throw damaged(`Two ${what} have the same name`);
}

/** The whole of it, checked: what the agent gives, and what the file holds, that anybody can write. */
function checkDemo(given: { addresses?: unknown; accounts?: unknown; signIn?: unknown }): Demo {
  const addresses = listOf(given.addresses, 'The addresses').map(({ name, address }) => {
    if (!isLine(name, 80)) throw damaged('Each address has a short name');
    return { name, address: checkAddress(address) };
  });
  const accounts = listOf(given.accounts, 'The accounts').map(({ role, login, password, demo }) => {
    if (!isLine(role, 80) || !isLine(login) || !isLine(password))
      throw damaged('An account has a role, a login and a password');
    if (demo !== true)
      throw damaged('Only an account of demonstration has a place here: say so with "demo": true');
    checkWords({ role, login, password });
    return { role, login, password, demo } as const;
  });
  checkNames(
    addresses.map(({ name }) => name),
    'addresses',
  );
  checkNames(
    accounts.map(({ role }) => role),
    'accounts',
  );
  let signIn: SignIn | undefined;
  if (given.signIn !== undefined) {
    const { address, login, password, press } = Object(given.signIn);
    if (!isLine(login) || !isLine(password) || !isLine(press))
      throw damaged(
        'The page to sign in has the label of each of its two fields, and the words of its button',
      );
    signIn = { address: checkAddress(address), login, password, press };
  }
  const demo = { addresses, accounts, ...(signIn ? { signIn } : {}) };
  // As the commit reads it: a value that it would refuse is not written either.
  if (secretsIn(textOf(demo)).length > 0)
    throw new EngineError(
      'secret',
      'One of these values looks like a real key or a real password. One of demonstration says what it is, like "test-admin-1"',
    );
  return demo;
}

const textOf = (demo: Demo): string => stringify(demo, { ...format, aliasDuplicateObjects: false });

/** Says where the product answers, and who goes in it. It takes the place of what was there. */
export async function setDemo(
  project: Project,
  given: { addresses: unknown; accounts: unknown; signIn?: unknown },
): Promise<Demo> {
  const demo = checkDemo(given);
  await alone(project.root, async () => {
    await write(project.root, demoFile, textOf(demo));
    await log(project, 'demo', { addresses: demo.addresses.length, accounts: demo.accounts.length });
  });
  return demo;
}

/** What is there, or nothing yet. */
export async function demoOf({ root }: Pick<Project, 'root'>): Promise<Demo | undefined> {
  const said = await readYaml(root, demoFile);
  return said === undefined ? undefined : checkDemo(Object(said));
}

/** What is done on the page to sign in, to go in as somebody. */
export function stepsTo({ accounts, signIn }: Demo, role: string): { address: string; steps: Step[] } {
  const account = accounts.find((one) => one.role === role);
  if (!account) throw new EngineError('unknown', `There is no account of demonstration "${role}"`);
  if (!signIn)
    throw new EngineError('unknown', 'Nobody said where one signs in: say it with the tool "demo_set"');
  return {
    address: signIn.address,
    steps: [
      { fill: signIn.login, with: account.login },
      { fill: signIn.password, with: account.password },
      { press: signIn.press },
    ],
  };
}
