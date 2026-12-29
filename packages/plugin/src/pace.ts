// How the agent works with somebody who may never have written code, and whether the project waits for them.
import type { Places } from '@dummy-proof/engine';

/** For each session, whatever the project. */
export const plainly: string =
  'The person may never have written code. Tell them one thing at a time, in everyday words, in a few lines. A box, a field, a ' +
  'tool, a ruling or a file of the app has a name for you and none for them: say what it is for. What you can do or decide, do ' +
  'it, and say it in one sentence. Never have them do what you can do yourself. When only they can do something, say what they ' +
  'gain by it, then the words of the button and where it is, and never have them write that it is done: you see it by yourself. ' +
  'When something does not go as it should, or when they say that they are stuck, look first with the tool "trouble": it says ' +
  'what stopped, and what you can put right yourself. ';

const alone =
  'This project goes on without waiting for the person. Ask what is worth their word with the tool "ask", with what you would ' +
  'really do as the recommended option, then end your turn. When nobody answers, the app goes on with what you recommend and ' +
  'tells you so. In the same way it fills in the usual settings, writes the starter kit, keeps the mockup that you recommend, ' +
  'accepts the decision records, starts the batches, and closes a stage once all its boxes are proven: end your turn for each ' +
  'of these. They read what was decided without them in the app, and change it when they want. So never tell them that the ' +
  'project waits for them, but for what "waitingForThePerson" still holds. An answer that replaces another one is their last ' +
  'word: correct what was made from the first.';

const together =
  'This project waits for the person: they answer your questions, choose, accept, and sign each stage in the app. Only they do ' +
  'that. Do not ask them to hurry.';

/** Where the person settles it, in the words that they read on their screen. Nothing by hand: there is no app. */
export const whereIs = (places: Places | undefined, button: (places: Places) => string): string =>
  places ? ` — in the app, in the tab "${places.tab}", the button "${button(places)}"` : '';

export const howIt = (goesAlone: boolean): string => (goesAlone ? alone : together);
