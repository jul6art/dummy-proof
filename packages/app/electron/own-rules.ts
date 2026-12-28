import { OwnFile } from './own-file.ts';

/** The document that the person named for the rules of all their projects: the app keeps its place, and nothing of it. */
export class OwnRules extends OwnFile<{ path?: string }> {
  constructor(file: string) {
    super(file, 'rules', (said, isOurs) => {
      const { path } = Object(said) as { path?: unknown };
      return isOurs && typeof path === 'string' ? { path } : {};
    });
  }
}
