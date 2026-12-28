import { TestBed } from '@angular/core/testing';
import type { AwaySeen, ChannelChosen, Outcome } from '../../electron/api';
import { AwayPage } from './away-page';
import { BRIDGE, Preferences } from './preferences';

const phone = {
  id: 'phone',
  label: { en: 'Phone notification', fr: 'Notification sur le téléphone' },
  command: ['notify', '--title', '{project}', '{text}'],
};
const seen: AwaySeen = {
  channels: [phone, { ...phone, id: 'chat', label: { en: 'A chat channel', fr: 'Un salon' } }],
  sample: {
    en: 'The agent is waiting for an answer: 2 questions in the queue.',
    fr: 'L’agent attend une réponse : 2 questions.',
  },
};

async function open(what: Partial<AwaySeen> = {}, language: 'en' | 'fr' = 'en') {
  vi.stubGlobal('matchMedia', () => ({ addEventListener: () => {}, matches: true }));
  const stepAway = vi.fn(async (_path: string, _channel?: ChannelChosen): Promise<Outcome> => 'kept');
  const readSettings = async () => ({ theme: 'dark', language });
  TestBed.configureTestingModule({
    providers: [
      { provide: BRIDGE, useValue: { stepAway, readSettings, saveSettings: async (all: object) => all } },
    ],
  });
  await TestBed.inject(Preferences).load();
  const fixture = TestBed.createComponent(AwayPage);
  fixture.componentRef.setInput('path', '/work/clinic');
  fixture.componentRef.setInput('name', 'Clinic bookings');
  fixture.componentRef.setInput('seen', { ...seen, ...what });
  const over = vi.fn();
  fixture.componentInstance.over.subscribe(over);
  await fixture.whenStable();
  const page = fixture.nativeElement as HTMLElement;
  const press = async (name: string) => {
    [...page.querySelectorAll('button')].find((one) => one.textContent?.trim() === name)?.click();
    await fixture.whenStable();
    await new Promise((done) => setTimeout(done));
    await fixture.whenStable();
  };
  const choose = async (at: number) => {
    page.querySelectorAll<HTMLInputElement>('input[type=radio]')[at]?.click();
    await fixture.whenStable();
  };
  const move = async () => {
    fixture.componentRef.setInput('seen', { ...seen, ...what });
    await fixture.whenStable();
  };
  return { choose, move, over, page, press, stepAway };
}

afterEach(() => vi.unstubAllGlobals());

it('has them choose how they are told, and read what runs and what leaves', async () => {
  const { choose, move, over, page, press, stepAway } = await open();
  expect(page.querySelector('.leaving-notice')?.textContent).toContain('Clinic bookings');
  const notice = () => page.querySelector('.leaving-notice')?.textContent;
  expect(notice()).toContain(seen.sample.en);
  // It would leave in the language of the app, that they can change meanwhile.
  await TestBed.inject(Preferences).change({ language: 'fr' });
  await move();
  expect(notice()).toContain(seen.sample.fr);
  await TestBed.inject(Preferences).change({ language: 'en' });
  await move();
  // Nothing leaves unless they say so.
  expect(page.textContent).toContain('No notification will leave.');
  expect(page.querySelector('code')).toBeNull();
  await choose(0);
  expect(page.textContent).toContain('This leaves your computer');
  expect(page.querySelector('code')?.textContent).toBe('notify --title "{project}" "{text}"');
  // The project moves while they read: what they chose stays.
  await move();
  await press('Step away');
  expect(stepAway).toHaveBeenCalledExactlyOnceWith('/work/clinic', { id: 'phone', command: phone.command });
  expect(over).toHaveBeenCalledOnce();
});

it('works without a channel, and says that no notification will leave', async () => {
  const { over, page, press, stepAway } = await open({ channels: [] });
  expect(page.textContent).toContain('No pack brings a channel here: no notification will leave.');
  expect(page.querySelector('input')).toBeNull();
  await press('Step away');
  expect(stepAway).toHaveBeenCalledExactlyOnceWith('/work/clinic', undefined);
  expect(over).toHaveBeenCalledOnce();
});

it('has the last one chosen, says when it is another one, and stays there when nothing was kept', async () => {
  const { over, page, press, stepAway } = await open({ channel: 'chat' });
  expect(page.querySelectorAll<HTMLInputElement>('input')[1]?.checked).toBe(true);
  stepAway.mockResolvedValueOnce('changed');
  await press('Step away');
  expect(page.querySelector('[role=alert]')?.textContent?.trim()).toBeTruthy();
  stepAway.mockRejectedValueOnce(new Error('disk full'));
  await press('Step away');
  expect(page.querySelector('[role=alert]')?.textContent?.trim()).toBeTruthy();
  expect(over).not.toHaveBeenCalled();
  await press('Cancel');
  expect(over).toHaveBeenCalledOnce();
});

it('speaks French, and has the words of the pack in French', async () => {
  const { page } = await open({ isGone: true }, 'fr');
  expect(page.textContent).toContain('Notification sur le téléphone');
  expect(page.textContent).toContain("Le canal que vous aviez choisi n'est plus le même");
  expect(page.textContent).toContain('Sur votre téléphone');
  expect(page.textContent).toContain("Le canal vient d'un paquet");
});
