import { Component, signal, type Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BRIDGE, Preferences } from '../shell/preferences';
import { Box, type BoxState } from './box';
import { Button } from './button';
import { Choices, Field, Slider, Toggle } from './inputs';
import { Meter } from './meter';
import { Shut } from './shut';
import { railOf, StageRail } from './stage-rail';
import { Badge, Card, Chip } from './surfaces';
import { Tabs } from './tabs';

function show<T>(host: Type<T>): { element: HTMLElement; host: T; settle: () => Promise<unknown> } {
  TestBed.configureTestingModule({
    providers: [{ provide: BRIDGE, useValue: { readSettings: vi.fn(), saveSettings: vi.fn() } }],
  });
  const fixture = TestBed.createComponent(host);
  fixture.detectChanges();
  return {
    element: fixture.nativeElement,
    host: fixture.componentInstance,
    settle: () => fixture.whenStable(),
  };
}
const all = <E extends Element = HTMLElement>(root: Element, selector: string) => [
  ...root.querySelectorAll<E>(selector),
];
const one = <E extends Element = HTMLElement>(root: Element, selector: string): E => {
  const [found, ...others] = all<E>(root, selector);
  if (!found || others.length > 0)
    throw new Error(`${others.length + (found ? 1 : 0)} elements: ${selector}`);
  return found;
};

describe('a button', () => {
  it('has a kind, an icon that is not read, and never submits a form', () => {
    @Component({
      imports: [Button],
      template: '<button dpButton="danger" icon="stop">Stop</button><button dpButton>Ok</button>',
    })
    class Host {}
    const [stop, ok] = all<HTMLButtonElement>(show(Host).element, 'button');
    expect(stop?.className).toBe('button button-danger');
    expect(stop?.type).toBe('button');
    expect(stop?.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    expect(stop?.textContent?.trim()).toBe('Stop');
    expect(ok?.className).toBe('button');
    expect(ok?.querySelector('svg')).toBeNull();
  });
});

describe('a chip, a badge and a card', () => {
  it('carry their content and their tone', () => {
    @Component({
      imports: [Badge, Card, Chip],
      template: '<dp-card><dp-chip tone="ok">3 of 3</dp-chip><dp-badge>New</dp-badge></dp-card>',
    })
    class Host {}
    const { element } = show(Host);
    expect(one(element, '.card .chip').className).toBe('chip chip-ok');
    expect(one(element, '.card .badge').textContent).toBe('New');
  });
});

describe('a box', () => {
  it.each([
    ['ok', 'Proven'],
    ['current', 'Waiting for you'],
    ['failed', 'Failed'],
    ['todo', 'Not proven yet'],
  ] as [BoxState, string][])('says its state in words too: %s', (state, words) => {
    @Component({ imports: [Box], template: '<dp-box [state]="state" title="Tests" proof="12 passed" />' })
    class Host {
      state = state;
    }
    const { element } = show(Host);
    expect(one(element, '.unseen').textContent).toBe(words);
    expect(one(element, 'strong').textContent).toBe('Tests');
    expect(one(element, `.box-proof-${state}`).textContent).toBe('12 passed');
  });
});

describe('a field', () => {
  it('is named by its label and gives back what is typed', () => {
    @Component({
      imports: [Field],
      template: '<dp-field label="Name" [(value)]="name" /><dp-field label="Path" />',
    })
    class Host {
      name = signal('Clinic');
    }
    const { element, host } = show(Host);
    const [name, path] = all<HTMLInputElement>(element, 'input');
    expect(name?.labels?.[0]?.textContent).toBe('Name');
    expect(path?.labels?.[0]?.textContent).toBe('Path');
    expect(name?.value).toBe('Clinic');
    if (name) name.value = 'Stock';
    name?.dispatchEvent(new Event('input'));
    expect(host.name()).toBe('Stock');
  });
});

describe('a list of choices', () => {
  it('is a named group of radio buttons that marks the recommended one', () => {
    @Component({
      imports: [Choices],
      template: '<dp-choices label="Theme" [options]="options" [(value)]="value" />',
    })
    class Host {
      options = [
        { value: 'a', label: 'First' },
        { value: 'b', label: 'Second', recommended: true },
      ];
      value = signal('a');
    }
    const { element, host } = show(Host);
    expect(one(element, 'fieldset legend').textContent).toBe('Theme');
    const [first, second] = all<HTMLInputElement>(element, 'input[type=radio]');
    expect(first?.checked).toBe(true);
    expect(first?.name).toBe(second?.name);
    expect(second?.labels?.[0]?.textContent).toContain('Recommended');
    expect(first?.labels?.[0]?.textContent).not.toContain('Recommended');
    second?.click();
    expect(host.value()).toBe('b');
  });
});

describe('a toggle', () => {
  it('is a switch with its label and its hint', () => {
    @Component({
      imports: [Toggle],
      template: '<dp-toggle label="Sounds" hint="On every event" [(on)]="on" />',
    })
    class Host {
      on = signal(true);
    }
    const { element, host } = show(Host);
    const input = one<HTMLInputElement>(element, 'input[role=switch]');
    expect(input.checked).toBe(true);
    expect(input.labels?.[0]?.textContent).toContain('Sounds');
    expect(element.textContent).toContain('On every event');
    input.click();
    expect(host.on()).toBe(false);
  });
});

describe('a slider', () => {
  it('shows its value and gives it back as a number', async () => {
    @Component({ imports: [Slider], template: '<dp-slider label="Volume" [(value)]="volume" />' })
    class Host {
      volume = signal(60);
    }
    const { element, host, settle } = show(Host);
    const input = one<HTMLInputElement>(element, 'input[type=range]');
    expect(input.labels?.[0]?.textContent).toBe('Volume');
    input.value = '25';
    input.dispatchEvent(new Event('input'));
    await settle();
    expect(host.volume()).toBe(25);
    expect(one(element, '.slider-value').textContent).toBe('25%');
    await TestBed.inject(Preferences).changeLanguage();
    await settle();
    expect(one(element, '.slider-value').textContent).toMatch(/^25\s%$/);
  });
});

describe('tabs', () => {
  it('move with the arrow keys, one stop for the Tab key', async () => {
    @Component({
      imports: [Tabs],
      template: '<dp-tabs label="Settings" [tabs]="tabs" [(active)]="active" />',
    })
    class Host {
      tabs = [
        { id: 'a', label: 'Sounds' },
        { id: 'b', label: 'Costs' },
      ];
      active = signal('a');
    }
    const { element, host, settle } = show(Host);
    document.body.append(element);
    const [sounds, costs] = all<HTMLButtonElement>(one(element, '[role=tablist]'), '[role=tab]');
    expect([sounds?.tabIndex, costs?.tabIndex]).toEqual([0, -1]);
    const press = async (tab: HTMLElement | undefined, key: string) => {
      tab?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      await settle();
    };
    await press(sounds, 'ArrowLeft');
    expect(document.activeElement).toBe(costs);
    // Its panel can take the focus: it opens when it is asked for, not on the way to another tab.
    expect(host.active()).toBe('a');
    costs?.click();
    await settle();
    expect(host.active()).toBe('b');
    expect(costs?.getAttribute('aria-selected')).toBe('true');
    await press(costs, 'ArrowRight');
    expect(document.activeElement).toBe(sounds);
  });
});

describe('the rail of the eight stages', () => {
  it('names the stages, and says which are done and which one is current', () => {
    @Component({ imports: [StageRail], template: '<dp-stage-rail [current]="4" />' })
    class Host {}
    const { element } = show(Host);
    const stages = all(element, 'li');
    expect(stages).toHaveLength(8);
    expect(all(element, '[aria-current=step]')).toEqual([stages[4]]);
    expect(stages[4]?.textContent).toContain('Development');
    expect(stages.filter((stage) => stage.querySelector('.unseen')?.textContent === 'Done')).toHaveLength(4);
  });

  it('has a short form of eight segments, read as one sentence', () => {
    @Component({ imports: [StageRail], template: '<dp-stage-rail short [current]="2" />' })
    class Host {}
    const { element } = show(Host);
    expect(one(element, '[role=img]').getAttribute('aria-label')).toBe('Stage 2 · Mockups');
    expect(all(element, '.segment')).toHaveLength(8);
    expect(all(element, '.segment-done')).toHaveLength(2);
    expect(all(element, '.segment-current')).toHaveLength(1);
  });

  it('says apart the stages of a project that was taken as it is', () => {
    @Component({
      imports: [StageRail],
      template: '<dp-stage-rail [current]="5" asIs /><dp-stage-rail short [current]="5" asIs />',
    })
    class Host {}
    const { element } = show(Host);
    const first = all(element, '.stage-as-is');
    expect(first).toHaveLength(4);
    expect(first.map((stage) => stage.querySelector('.stage-said')?.textContent)).toEqual(
      Array(4).fill('as it is'),
    );
    expect(first.some((stage) => stage.querySelector('dp-icon'))).toBe(false);
    expect(all(element, '.stage-done')).toHaveLength(1);
    expect([all(element, '.segment-as-is').length, all(element, '.segment-done').length]).toEqual([4, 1]);
  });

  it('has nothing left to do once the project is delivered', () => {
    @Component({
      imports: [StageRail],
      template: '<dp-stage-rail short [current]="current" /><dp-stage-rail [current]="current" />',
    })
    class Host {
      protected readonly current = railOf({ stage: 7, isDelivered: true });
    }
    const { element } = show(Host);
    expect(one(element, '[role=img]').getAttribute('aria-label')).toBe('Delivered');
    expect(all(element, '.segment-done')).toHaveLength(8);
    expect(all(element, '.unseen').map((word) => word.textContent)).toEqual(Array(8).fill('Done'));
    expect(element.querySelector('[aria-current=step]')).toBeNull();
    expect(railOf({ stage: 7 })).toBe(7);
  });
});

describe('what opens over the rest', () => {
  it('closes with Escape, or when the person goes on elsewhere, and not from within', () => {
    @Component({
      imports: [Shut],
      template: '<div (dpShut)="closed()"><input id="within" /></div><input id="elsewhere" />',
    })
    class Host {
      readonly closed = vi.fn();
    }
    const { element, host } = show(Host);
    const on = (id: string, event: Event) => one(element, id).dispatchEvent(event);
    document.body.append(element);
    for (const type of ['pointerdown', 'focusin']) {
      on('#within', new Event(type, { bubbles: true }));
      expect(host.closed).not.toHaveBeenCalled();
      on('#elsewhere', new Event(type, { bubbles: true }));
      expect(host.closed).toHaveBeenCalledOnce();
      host.closed.mockClear();
    }
    on('#within', new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
    expect(host.closed).not.toHaveBeenCalled();
    on('#within', new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(host.closed).toHaveBeenCalledOnce();
    element.remove();
  });
});

describe('a meter', () => {
  it.each([
    [38, '38', '38%'],
    [130, '100', '100%'],
    [-5, '0', '0%'],
  ])('stays between 0 and 100: %d', (value, read, width) => {
    @Component({ imports: [Meter], template: '<dp-meter label="Plan" [value]="value" />' })
    class Host {
      value = value;
    }
    const meter = one(show(Host).element, '[role=meter]');
    expect(meter.getAttribute('aria-label')).toBe('Plan');
    expect(meter.getAttribute('aria-valuenow')).toBe(read);
    expect(one(meter, '.meter-value').style.width).toBe(width);
  });
});
