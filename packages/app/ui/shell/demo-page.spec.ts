import { TestBed } from '@angular/core/testing';
import type { DemoSeen } from '../../electron/api';
import { DemoPage } from './demo-page';
import { BRIDGE, Preferences } from './preferences';

const all: DemoSeen = {
  isUp: true,
  addresses: [
    { name: 'The site', address: 'http://localhost:3000/' },
    { name: '<b>Admin</b>', address: 'http://localhost:3000/admin' },
  ],
  accounts: [
    { role: 'Administrator', login: 'admin@example.test' },
    { role: 'Patient', login: 'patient@example.test' },
  ],
  canSignIn: true,
};

async function show(some: Partial<DemoSeen> = {}, language: 'en' | 'fr' = 'en') {
  const bridge = {
    actOnDemo: vi.fn(async (_path: string, _act: string, _name: string) => true),
    readSettings: async () => ({ theme: 'dark', language }),
  };
  TestBed.configureTestingModule({ providers: [{ provide: BRIDGE, useValue: bridge }] });
  await TestBed.inject(Preferences).load();
  const fixture = TestBed.createComponent(DemoPage);
  fixture.componentRef.setInput('path', '/work/clinic');
  fixture.componentRef.setInput('seen', { ...all, ...some });
  const [preview, signedIn] = [vi.fn(), vi.fn()];
  fixture.componentInstance.preview.subscribe(preview);
  fixture.componentInstance.signedIn.subscribe(signedIn);
  const page = fixture.nativeElement as HTMLElement;
  await fixture.whenStable();
  const press = async (row: string, name: string) => {
    const group = [...page.querySelectorAll('[role=group]')].find(
      (one) => one.ariaLabel === row || one.getAttribute('aria-label') === row,
    );
    const button = [...(group?.querySelectorAll('button') ?? [])].find(
      (one) => one.getAttribute('aria-label') === name || one.textContent?.trim() === name,
    );
    if (!button) throw new Error(`No button: ${row}, ${name}`);
    button.click();
    await new Promise((done) => setTimeout(done));
    await fixture.whenStable();
  };
  return { bridge, page, preview, press, signedIn };
}

describe('the addresses and the accounts at hand', () => {
  it('are in two cards, as text, with what is done with each', async () => {
    const { bridge, page, preview, press } = await show();
    expect([...page.querySelectorAll('h3')].map((one) => one.textContent)).toEqual([
      'Project addresses',
      'Demo accounts',
    ]);
    expect([...page.querySelectorAll('strong')].map((one) => one.textContent)).toEqual([
      'The site',
      '<b>Admin</b>',
      'Administrator',
      'Patient',
    ]);
    expect(page.textContent).toContain('Demo accounts only, never a real credential.');
    await press('The site', 'Preview');
    expect(preview).toHaveBeenCalledExactlyOnceWith('http://localhost:3000/');
    await press('<b>Admin</b>', 'Open in the browser');
    await press('<b>Admin</b>', 'Copy the address');
    await press('Patient', 'Copy the login');
    await press('Patient', 'Copy the password');
    expect(bridge.actOnDemo.mock.calls.map(([, act, name]) => [act, name])).toEqual([
      ['outside', '<b>Admin</b>'],
      ['copy-address', '<b>Admin</b>'],
      ['copy-login', 'Patient'],
      ['copy-password', 'Patient'],
    ]);
    expect(page.querySelector('.unseen')?.textContent).toBe('Copied: Patient');
  });

  it('go in the product as somebody, or say that it could not be done', async () => {
    const { bridge, page, press, signedIn } = await show();
    bridge.actOnDemo.mockResolvedValueOnce(false);
    await press('Administrator', 'Sign in');
    expect(page.querySelector('[role=alert]')?.textContent).toContain('“Administrator”');
    expect(signedIn).not.toHaveBeenCalled();
    await press('Administrator', 'Sign in');
    expect(page.querySelector('[role=alert]')).toBeNull();
    expect(signedIn).toHaveBeenCalledOnce();
  });

  it('say when the product has stopped, and what the agent has not given', async () => {
    const { page } = await show({ isUp: false, addresses: [], accounts: [] }, 'fr');
    expect(page.textContent).toContain('Plus rien ne répond');
    expect(page.textContent).toContain('L’agent n’a donné aucune adresse.');
    expect(page.textContent).toContain('L’agent n’a donné aucun compte.');
    TestBed.resetTestingModule();
    const { page: other } = await show({ canSignIn: false });
    expect(other.textContent).not.toContain('Sign in');
  });
});
