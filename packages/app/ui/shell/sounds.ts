import { Injectable } from '@angular/core';
import type { Signal } from '../../electron/api';

/** A note: when it begins and how long it lasts, in seconds, and its pitch in hertz. */
export type Note = readonly [at: number, lasts: number, pitch: number];

/** Each event by its shape: it goes up, it is short, it says the same twice, it goes down. */
export const tunes: Readonly<Record<Signal, readonly Note[]>> = {
  done: [
    [0, 0.16, 523.25],
    [0.15, 0.34, 783.99],
  ],
  turn: [[0, 0.22, 659.25]],
  waits: [
    [0, 0.13, 587.33],
    [0.2, 0.2, 587.33],
  ],
  blocked: [
    [0, 0.2, 392],
    [0.2, 0.42, 261.63],
  ],
};

/** Makes the sounds as they are played: there is no file of them anywhere. */
@Injectable({ providedIn: 'root' })
export class Sounds {
  private context: AudioContext | undefined;

  /** `volume`: from 0 to 100. */
  play(signal: Signal, volume: number): void {
    if (volume <= 0) return;
    // One for all of them: a page can only have a few.
    this.context ??= new AudioContext();
    const { context } = this;
    // Stopped by the system while the computer slept.
    if (context.state === 'suspended') context.resume().catch(console.error);
    const start = context.currentTime + 0.02;
    // The ear hears the half of a sound well below the half of its strength.
    const loudest = 0.5 * (volume / 100) ** 2;
    for (const [at, lasts, pitch] of tunes[signal]) {
      const [from, until] = [start + at, start + at + lasts];
      const note = new OscillatorNode(context, { type: 'triangle', frequency: pitch });
      const strength = new GainNode(context, { gain: 0 });
      // Without a slope at both ends, it clicks.
      strength.gain.setValueAtTime(0, from);
      strength.gain.linearRampToValueAtTime(loudest, from + 0.015);
      strength.gain.exponentialRampToValueAtTime(loudest / 100, until);
      note.connect(strength).connect(context.destination);
      note.start(from);
      note.stop(until);
    }
  }
}
