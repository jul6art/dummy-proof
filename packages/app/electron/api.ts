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
}
