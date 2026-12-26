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
  /** What was given is not a proof of this box. */
  | 'unproven'
  /** A box of the gate is empty. */
  | 'closed'
  /** The gate is not the one the person has in front of them. */
  | 'changed'
  /** The person has not signed the gate as it is. */
  | 'unsigned'
  /** Something else comes first. */
  | 'too-soon'
  /** Another program is writing and does not finish, or took over. */
  | 'busy';

export class EngineError extends Error {
  readonly code: Refusal;

  constructor(code: Refusal, message: string) {
    super(message);
    this.name = 'EngineError';
    this.code = code;
  }
}
