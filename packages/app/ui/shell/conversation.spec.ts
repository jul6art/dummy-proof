import { Conversation } from './conversation';

const keys = { open: '\x0f', previous: '{', next: '}', shows: /transcript/i, names: 'Ctrl+O' };

/** An agent with its conversation, and what reaches the field of the person. `opens`: what its key really does. */
function agent({ opens = true, label = 'Showing the transcript', said = ['PONG'] } = {}) {
  const real = { isOpen: false, isSearching: false, at: 0, field: '', pressed: [] as string[] };
  const rows = () => (real.isOpen ? [...said, label] : [...said, `> ${real.field}`]);
  const takes = (key: string) => {
    real.pressed.push(key);
    if (key === '\x0f') {
      if (opens) Object.assign(real, { isOpen: !real.isOpen, isSearching: false, at: 0 });
    } else if (!real.isOpen) {
      if (key !== '\x1b') real.field += key;
    } else if (real.isSearching) {
      if (key === '\r' || key === '\x1b') real.isSearching = false;
    } else if (key === '/') real.isSearching = true;
    else if (['q', '\x1b', '\x03'].includes(key)) real.isOpen = false;
    else if (key === '{') real.at += 1;
    else if (key === '}') real.at -= 1;
  };
  const conversation = new Conversation(rows, (key) => type(key));
  conversation.keys = keys;
  /** The person and the app go by the same place. */
  function type(key: string) {
    conversation.typed(key);
    takes(key);
    conversation.printed();
  }
  return { real, type, conversation, said };
}

describe('the conversation that the agent keeps', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const go = async (one: Conversation, step: 'previous' | 'next') => {
    const gone = one.go(step);
    await vi.runAllTimersAsync();
    return gone;
  };

  it('opens it at the first step, and goes from one message to the other then', async () => {
    const { real, conversation } = agent();
    expect(conversation.isOpen()).toBe(false);
    expect(await go(conversation, 'previous')).toBe(true);
    expect(conversation.isOpen()).toBe(true);
    await go(conversation, 'previous');
    await go(conversation, 'next');
    expect(real.pressed).toEqual(['\x0f', '{', '{', '}']);
    expect(real).toMatchObject({ at: 1, field: '' });
  });

  it.each([
    ['Escape', '\x1b'],
    ['q', 'q'],
    ['Ctrl and C', '\x03'],
    ['Ctrl and O', '\x0f'],
  ])('knows that the person left it by %s, and writes nothing in their message', async (_name, key) => {
    const { real, type, conversation } = agent();
    await go(conversation, 'previous');
    type(key);
    expect(conversation.isOpen()).toBe(false);
    // Nothing is after the last one: there is nothing to open for that.
    expect(await go(conversation, 'next')).toBe(false);
    await go(conversation, 'previous');
    expect(real).toMatchObject({ isOpen: true, at: 1, field: '' });
  });

  it('knows that the person opened it by themselves', async () => {
    const { real, type, conversation } = agent();
    type('\x0f');
    expect(conversation.isOpen()).toBe(true);
    await go(conversation, 'previous');
    expect(real.pressed).toEqual(['\x0f', '{']);
  });

  it('ends the search that is open in it first', async () => {
    const { real, type, conversation } = agent();
    for (const key of ['\x0f', '/', 'q', '{']) type(key);
    expect(conversation.isOpen()).toBe(true);
    await go(conversation, 'previous');
    expect(real).toMatchObject({ isOpen: true, isSearching: false, at: 1, field: '' });
    // Escape ends a search, and not the conversation: it is opened again where that is not sure.
    for (const key of ['/', 'a', '\x1b']) type(key);
    await go(conversation, 'previous');
    expect(real).toMatchObject({ isOpen: true, field: '' });
  });

  it('presses nothing more when the agent does not open it', async () => {
    const { real, conversation } = agent({ opens: false });
    expect(await go(conversation, 'previous')).toBe(false);
    expect(real.pressed).toEqual(['\x0f']);
    expect(real.field).toBe('');
  });

  it('does not take the words of a message for the ones of the agent', async () => {
    const { real, conversation, said, type } = agent({ opens: false });
    said.push('Here is the transcript of the meeting');
    type('\x0f');
    expect(conversation.isOpen()).toBe(false);
    await go(conversation, 'previous');
    expect(real.field).toBe('');
  });

  it('opens it again when it was open and nobody here knew', async () => {
    const { real, conversation } = agent();
    real.isOpen = true;
    expect(await go(conversation, 'previous')).toBe(true);
    expect(real.pressed).toEqual(['\x0f', '\x0f', '{']);
    expect(real).toMatchObject({ isOpen: true, at: 1, field: '' });
  });

  it('takes two quick presses one after the other', async () => {
    const { real, conversation } = agent();
    const both = [conversation.go('previous'), conversation.go('previous')];
    await vi.runAllTimersAsync();
    expect(await Promise.all(both)).toEqual([true, true]);
    expect(real.pressed).toEqual(['\x0f', '{', '{']);
  });

  it('never presses two keys at the same instant: the agent would read one text', async () => {
    const { real, conversation } = agent();
    await go(conversation, 'previous');
    const both = [conversation.go('previous'), conversation.go('previous')];
    await vi.advanceTimersByTimeAsync(50);
    expect(real.pressed).toEqual(['\x0f', '{', '{']);
    await vi.runAllTimersAsync();
    await Promise.all(both);
    expect(real.pressed).toEqual(['\x0f', '{', '{', '{']);
  });

  it('does nothing with an agent that has no key for it', async () => {
    const { real, conversation, type } = agent();
    conversation.keys = undefined;
    type('\x0f');
    expect(conversation.isOpen()).toBe(false);
    expect(await go(conversation, 'previous')).toBe(false);
    expect(real.pressed).toEqual(['\x0f']);
  });

  it('forgets it when the agent leaves', async () => {
    const { conversation } = agent();
    await go(conversation, 'previous');
    conversation.forget();
    expect(conversation.isOpen()).toBe(false);
  });
});
