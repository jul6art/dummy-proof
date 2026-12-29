import { TestBed } from '@angular/core/testing';
import { Colors } from './colors';

/** The program that is beside the page: it answers when the test says so. */
class Beside extends EventTarget {
  static readonly all: Beside[] = [];
  readonly asked: { id: number; text: string; language: string }[] = [];
  terminate = vi.fn();

  constructor() {
    super();
    Beside.all.push(this);
  }

  postMessage(one: { id: number; text: string; language: string }): void {
    this.asked.push(one);
  }

  answer(id: number, lines: unknown): void {
    this.dispatchEvent(new MessageEvent('message', { data: { id, lines } }));
  }
}

beforeEach(() => {
  Beside.all.length = 0;
  vi.stubGlobal('Worker', Beside);
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('the colors of a code, found beside the page', () => {
  it('are the ones of the text that asked for them', async () => {
    const colors = TestBed.inject(Colors);
    const both = [colors.of('one', 'typescript'), colors.of('two', 'php')];
    const [beside] = Beside.all;
    expect(beside?.asked.map(({ text, language }) => [text, language])).toEqual([
      ['one', 'typescript'],
      ['two', 'php'],
    ]);
    const [one, two] = beside?.asked.map(({ id }) => id) ?? [];
    beside?.answer(two as number, [[['two', 'keyword']]]);
    beside?.answer(one as number, [[['one']]]);
    expect(await Promise.all(both)).toEqual([[[['one']]], [[['two', 'keyword']]]]);
    expect(Beside.all).toHaveLength(1);
  });

  it('are left when they take too long or break, and the next text has another try', async () => {
    const colors = TestBed.inject(Colors);
    const slow = colors.of('slow', 'typescript');
    await vi.advanceTimersByTimeAsync(5_000);
    expect(await slow).toBeUndefined();
    expect(Beside.all[0]?.terminate).toHaveBeenCalledOnce();

    const broken = colors.of('broken', 'typescript');
    Beside.all[1]?.dispatchEvent(new Event('error'));
    expect(await broken).toBeUndefined();

    const next = colors.of('next', 'typescript');
    Beside.all[2]?.answer(Beside.all[2].asked[0]?.id as number, [[['next']]]);
    expect(await next).toEqual([[['next']]]);
    // Nothing more waits: it is not ended for the ones that were.
    await vi.advanceTimersByTimeAsync(20_000);
    expect(Beside.all[2]?.terminate).not.toHaveBeenCalled();
  });

  it('are not looked for in a text that is long, or whose language nobody knows', async () => {
    const colors = TestBed.inject(Colors);
    expect(await colors.of('a'.repeat(600_000), 'typescript')).toBeUndefined();
    expect(await colors.of('a', undefined)).toBeUndefined();
    expect(Beside.all).toHaveLength(0);
  });
});
