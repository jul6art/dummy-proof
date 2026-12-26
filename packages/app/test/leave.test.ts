import { expect, it } from 'vitest';
import { leaveOf } from '../electron/leave.ts';

it('names the projects whose agent is running, and stays unless the person says otherwise', () => {
  expect(leaveOf('en', ['clinic', 'stock'])).toMatchObject({
    message: 'Quit and end the open sessions?',
    detail: 'Still open: clinic, stock',
    buttons: ['Quit', 'Cancel'],
    defaultId: 1,
    cancelId: 1,
  });
  expect(leaveOf('fr', ['clinic'])).toMatchObject({
    detail: 'Encore ouvertes : clinic',
    buttons: ['Quitter', 'Annuler'],
    defaultId: 1,
    cancelId: 1,
  });
});
