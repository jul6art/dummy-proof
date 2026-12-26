import { createHash } from 'node:crypto';

type Make = () => Promise<Uint8Array | undefined>;

/** More of them, the oldest are drawn again when they are asked for. */
const mostKept = 80;
const mostKnown = 2_000;

const nameOf = (about: readonly string[]): string =>
  createHash('sha256').update(JSON.stringify(about)).digest('hex');

function trim(some: Map<string, unknown>, most: number): void {
  for (const [name] of some) {
    if (some.size <= most) return;
    some.delete(name);
  }
}

/** The images the interface can ask for by a name. Nothing else is behind these names. */
export class Images {
  private readonly known = new Map<string, Make>();
  private readonly kept = new Map<string, Promise<Uint8Array>>();

  /** Gives an image a name, made from all that it depends on. It is made each time it is asked for. */
  add(about: readonly string[], make: Make): string {
    const name = nameOf(about);
    this.known.delete(name);
    this.known.set(name, make);
    trim(this.known, mostKnown);
    return `drawn/${name}.png`;
  }

  async read(name: string): Promise<Uint8Array | undefined> {
    return this.known.get(name)?.();
  }

  /** Draws once what is asked for again and again: what the person kept is the image they saw. */
  once(about: string, draw: () => Promise<Uint8Array>): Promise<Uint8Array> {
    const name = nameOf([about]);
    const image = this.kept.get(name) ?? draw();
    this.kept.delete(name);
    this.kept.set(name, image);
    trim(this.kept, mostKept);
    // What failed is tried again the next time.
    image.catch(() => this.kept.delete(name));
    return image;
  }
}
