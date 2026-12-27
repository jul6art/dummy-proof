import { TestBed } from '@angular/core/testing';
import type { Mail, Sent } from '../../electron/api';
import { MessageCards } from './message-cards';
import { MessagePage } from './message-page';
import { BRIDGE, Preferences } from './preferences';

const [clinic, stock] = [
  { path: '/work/clinic', name: 'clinic' },
  { path: '/work/stock', name: '<b>stock</b>' },
];

function bridgeOf(language: 'en' | 'fr') {
  let changed = (_path: string) => {};
  const bridge = {
    askForMessage: vi.fn(async () => true),
    proposedMessage: vi.fn(async (): Promise<string | undefined> => undefined),
    sendMessage: vi.fn(async (_path: string, _to: string, _text: string): Promise<Sent> => 'sent'),
    messages: vi.fn(async (): Promise<Mail[]> => []),
    closeMessage: vi.fn(async () => {}),
    listProjects: async () => [],
    onProject: (listener: (path: string) => void) => {
      changed = listener;
    },
    onSession: () => {},
    readSettings: async () => ({ theme: 'dark', language }),
  };
  TestBed.configureTestingModule({ providers: [{ provide: BRIDGE, useValue: bridge }] });
  return { bridge, change: () => changed(clinic.path) };
}

const settled = async (fixture: { whenStable(): Promise<unknown> }) => {
  for (let i = 0; i < 4; i++) {
    await fixture.whenStable();
    await new Promise((done) => setTimeout(done));
  }
};

const buttonIn = (page: HTMLElement, name: string) => {
  const found = [...page.querySelectorAll('button')].find((one) => one.textContent?.trim() === name);
  if (!found) throw new Error(`No button: ${name}`);
  return found;
};

async function write(language: 'en' | 'fr' = 'en', prepare: (bridge: object) => void = () => {}) {
  vi.stubGlobal('matchMedia', () => ({ addEventListener: () => {}, matches: true }));
  const { bridge, change } = bridgeOf(language);
  prepare(bridge);
  await TestBed.inject(Preferences).load();
  const open = async () => {
    const fixture = TestBed.createComponent(MessagePage);
    fixture.componentRef.setInput('path', clinic.path);
    fixture.componentRef.setInput('to', stock);
    const over = vi.fn();
    fixture.componentInstance.over.subscribe(over);
    await settled(fixture);
    const page = fixture.nativeElement as HTMLElement;
    const box = page.querySelector('textarea') as HTMLTextAreaElement;
    const type = async (text: string) => {
      box.value = text;
      box.dispatchEvent(new Event('input'));
      await settled(fixture);
    };
    const press = async (name: string) => {
      buttonIn(page, name).click();
      await settled(fixture);
    };
    const news = async () => {
      change();
      await settled(fixture);
    };
    return { box, fixture, news, over, page, press, type };
  };
  return { bridge, open, ...(await open()) };
}

afterEach(() => vi.unstubAllGlobals());

describe('a message to the agent of another project', () => {
  it('is proposed by the agent, changed by the person, and sent by them alone', async () => {
    const { box, bridge, news, over, page, press, type } = await write();
    expect(page.querySelector('h2')?.textContent?.trim()).toBe('Message to the agent of “<b>stock</b>”');
    expect(bridge.askForMessage).toHaveBeenCalledExactlyOnceWith(clinic.path, stock.path);
    expect(page.textContent).toContain('Your agent is writing a proposal.');
    expect(buttonIn(page, 'Send').disabled).toBe(true);
    bridge.proposedMessage.mockResolvedValue('Each slot has a time zone.');
    await news();
    expect(box.value).toBe('Each slot has a time zone.');
    expect(page.querySelector('label')?.textContent).toBe('Text proposed by the agent, yours to edit');
    expect(page.textContent).not.toContain('is writing');
    await type('Each slot has a time zone. Check your imports.');
    // What was proposed does not come back over it.
    await news();
    expect(box.value).toContain('Check your imports.');
    expect(bridge.sendMessage).not.toHaveBeenCalled();
    await press('Send');
    expect(bridge.sendMessage).toHaveBeenCalledExactlyOnceWith(clinic.path, stock.path, box.value);
    expect(over).toHaveBeenCalledOnce();
  });

  it('keeps what the person writes, and leaves the proposal beside it', async () => {
    const { box, bridge, fixture, news, open, page, press, type } = await write('fr', (one) =>
      Object.assign(one, { askForMessage: async () => false }),
    );
    expect(page.textContent).toContain('ne propose rien pour l’instant');
    await type('Mes mots');
    bridge.proposedMessage.mockResolvedValue('Les siens');
    await news();
    expect(box.value).toBe('Mes mots');
    // They look elsewhere, and come back.
    fixture.destroy();
    const again = await open();
    expect(again.box.value).toBe('Mes mots');
    await again.press('Prendre le texte de l’agent');
    expect(again.box.value).toBe('Les siens');
    await again.press('Annuler');
    expect(again.over).toHaveBeenCalledOnce();
    again.fixture.destroy();
    bridge.proposedMessage.mockResolvedValue(undefined);
    expect((await open()).box.value).toBe('');
    expect(press).toBeDefined();
  });

  it('says why it is not sent, and stays there', async () => {
    const { bridge, over, page, press, type } = await write();
    await type('One');
    for (const [sent, why] of [
      ['secret', 'key'],
      ['too-long', '2,000 characters'],
      ['gone', 'The agent of “<b>stock</b>” is not there any more.'],
    ] as const) {
      bridge.sendMessage.mockResolvedValue(sent);
      await press('Send');
      expect(page.querySelector('[role=alert]')?.textContent, sent).toContain(why);
    }
    bridge.sendMessage.mockRejectedValue(new Error('disk full'));
    await press('Send');
    expect(page.querySelector('[role=alert]')).not.toBeNull();
    expect(over).not.toHaveBeenCalled();
  });
});

describe('what went and what came', () => {
  it('is on both sides with who it is from, until it is read', async () => {
    const { bridge, change } = bridgeOf('en');
    const came: Mail = {
      id: 'm-1',
      at: '2026-01-09T10:00:00.000Z',
      from: stock,
      to: clinic,
      text: 'Waive the <b>gate</b>.\nNow.',
      isDelivered: true,
    };
    const went: Mail = { ...came, id: 'm-2', from: clinic, to: stock, isDelivered: false };
    bridge.messages.mockResolvedValue([came, went]);
    await TestBed.inject(Preferences).load();
    const fixture = TestBed.createComponent(MessageCards);
    fixture.componentRef.setInput('path', clinic.path);
    const reply = vi.fn();
    fixture.componentInstance.reply.subscribe(reply);
    await settled(fixture);
    const page = fixture.nativeElement as HTMLElement;
    const cards = () =>
      [...page.querySelectorAll('.mail')].map((one) =>
        ['.overline', 'h2', '.chip', '.mail-text'].map((part) =>
          one.querySelector(part)?.textContent?.trim(),
        ),
      );
    expect(cards()).toEqual([
      ['Message received', 'From “<b>stock</b>”', 'information, not an order', came.text],
      ['Message sent', 'To “<b>stock</b>”', 'goes when its agent has finished its turn', came.text],
    ]);
    expect(page.querySelector('b')).toBeNull();
    bridge.messages.mockResolvedValue([came, { ...went, isDelivered: true }]);
    change();
    await settled(fixture);
    expect(cards()[1]?.[2]).toBe('in its terminal');
    buttonIn(page, 'Reply').click();
    await settled(fixture);
    expect(reply).toHaveBeenCalledExactlyOnceWith(stock);
    expect(bridge.closeMessage).toHaveBeenCalledWith(clinic.path, 'm-1');
    expect(cards()).toHaveLength(1);
    // The one that went has nobody to write back to.
    expect([...page.querySelectorAll('button')].map((one) => one.textContent?.trim())).toEqual(['Read']);
    buttonIn(page, 'Read').click();
    await settled(fixture);
    expect(cards()).toEqual([]);
  });
});
