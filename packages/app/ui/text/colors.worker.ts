import { colored } from './coloring';

/** One text after the other, each one with its number. */
addEventListener('message', ({ data }: MessageEvent<{ id: number; text: string; language: string }>) => {
  const { id, text, language } = data;
  postMessage({ id, lines: colored(text, language) });
});
