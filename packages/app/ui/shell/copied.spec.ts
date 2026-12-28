import { textToCopy } from './copied';

const coded = (text: string) => btoa(String.fromCharCode(...new TextEncoder().encode(text)));

describe('what the agent asks the terminal to copy', () => {
  it('is a text, whole, with its accents and its lines', () => {
    const text = 'Café, 日本\n\tdone';
    expect(textToCopy(`c;${coded(text)}`)).toBe(text);
    expect(textToCopy(`;${coded(text)}`)).toBe(text);
    expect(textToCopy(`pc;${coded(text)}`)).toBe(text);
  });

  it('is never what was copied before, another place than the clipboard, or no text', () => {
    for (const asked of ['c;?', 'c;', '', 'c', `p;${coded('a')}`, 'c;%%%', `c;${btoa('\xff\xfe')}`, 'c;A'])
      expect(textToCopy(asked), asked).toBeUndefined();
  });

  it('presses no key where it is pasted, but for the ends of its lines', () => {
    expect(textToCopy(`c;${coded('rm -rf x\r\u001b[201~\u0003y')}`)).toBe('rm -rf x[201~y');
  });
});
