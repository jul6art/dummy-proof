// What crosses between the main process and the interface. Types only: the interface imports nothing else.
import type { Progress } from '@dummy-proof/engine';

export type { Progress };
export type Theme = 'system' | 'dark' | 'light';
export type Language = 'en' | 'fr';

export interface Settings {
  theme: Theme;
  language: Language;
}

/** The agent on this machine. Its version is missing when it would not say it. */
export type Agent = { found: false } | { found: true; version?: string };

export interface Project {
  path: string;
  name: string;
  /** Missing when the folder is gone or its state cannot be read. */
  progress?: Progress;
}

/** A pack that came with a project, and that adds nothing until the person takes it. */
export interface WaitingPack {
  name: string;
  version: string;
  description: Record<string, string>;
  /** All the programs it would have run, each with its arguments. */
  commands: string[][];
  /** The mark of what is shown. */
  print: string;
}

/** How a session begins: the one that is running or a first one, the same conversation again, another one. */
export type Start = 'open' | 'resume' | 'new';

export interface Size {
  columns: number;
  rows: number;
}

/** What the agent of a project prints, then its end. */
export type SessionEvent = { path: string; data: string } | { path: string; ended: true };

/** What the preload script gives the interface, under `window.dummyProof`. */
export interface Bridge {
  readSettings(): Promise<Settings>;
  saveSettings(settings: Settings): Promise<void>;
  detectAgent(): Promise<Agent>;
  listProjects(): Promise<Project[]>;
  /** Opens the picker of the system. Nothing comes back when the person closes it. */
  chooseFolder(): Promise<string | undefined>;
  chooseBrief(): Promise<string | undefined>;
  /** Opens a folder the person chose, now or before. */
  openProject(path: string): Promise<Project>;
  forgetProject(path: string): Promise<void>;
  /** The pack this project brings, when the person has not taken it. */
  waitingPack(path: string): Promise<WaitingPack | undefined>;
  /** Takes the pack that was shown. Says no when it is not the same any more. */
  takePack(path: string, print: string): Promise<boolean>;
  /** Says whether there is an agent to start. */
  startSession(path: string, how: Start, size: Size): Promise<boolean>;
  resizeSession(path: string, size: Size): Promise<void>;
  /** The keys of the person, as they press them. */
  typeInSession(path: string, keys: string): Promise<void>;
  /** Types a text for the person and validates it, as one message. Says whether the agent was reading one. */
  sendToSession(path: string, text: string): Promise<boolean>;
  /** Interrupts the turn of the agent. Its session goes on. */
  stopSession(path: string): Promise<void>;
  onSession(listener: (event: SessionEvent) => void): void;
}
