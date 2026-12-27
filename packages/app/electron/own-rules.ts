import { readJson, writeJson } from './files.ts';

/** The document that the person named for the rules of all their projects: the app keeps its place, and nothing of it. */
export class OwnRules {
  private readonly file: string;

  constructor(file: string) {
    this.file = file;
  }

  get(): string | undefined {
    const { path } = Object(readJson(this.file)) as { path?: unknown };
    return typeof path === 'string' ? path : undefined;
  }

  set(path: string): void {
    writeJson(this.file, { path });
  }
}
