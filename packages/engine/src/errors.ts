/** Why the engine refuses, for the program that has to say it in the language of the person. */
export type Refusal =
  /** The path or the name leaves the project. */
  | 'outside'
  /** There is no project in this folder. */
  | 'no-project'
  /** There is one already, or files of the person in its place. */
  | 'exists'
  /** The files were written by a newer engine. */
  | 'newer'
  /** A file, or what the caller gives, does not have the form it should. */
  | 'damaged'
  /** The box, the batch or the stage does not exist. */
  | 'unknown'
  /** It looks like a key or a password, and it would be committed. */
  | 'secret'
  /** Another kind of proof is expected here. */
  | 'unproven'
  /** The stage or the batch is over, or has not started. */
  | 'not-at-work'
  /** A box of the gate is empty. */
  | 'closed'
  /** It is not what the person, or the proof, had in front of them. */
  | 'changed'
  /** The person has not signed the gate as it is. */
  | 'unsigned'
  /** Something else comes first. */
  | 'too-soon'
  /** A pack asks for less than the ones before it. */
  | 'weaker'
  /** It would be lost: git does not have it. */
  | 'not-committed'
  /** Git was asked, and did not do it. */
  | 'git'
  /** Git made no repository: it may not be on this computer. */
  | 'no-git'
  /** Another program is writing and does not finish, or took over. */
  | 'busy';

export class EngineError extends Error {
  readonly code: Refusal;
  /** Where it is in the file, when that says something to the person. */
  readonly line: number | undefined;
  /** The question whose answer is refused, among several. */
  question: string | undefined;

  constructor(code: Refusal, message: string, line?: number) {
    super(message);
    this.name = 'EngineError';
    this.code = code;
    this.line = line;
  }
}

/** For a `catch`: what is out of the project is not there, for the one who reads it. */
export function unlessOutside(error: unknown): undefined {
  if (!(error instanceof EngineError) || error.code !== 'outside') throw error;
}
