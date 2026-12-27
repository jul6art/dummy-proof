import { isTrustMe } from './trust';

it('knows a reason that says nothing, in both languages, however it is written', () => {
  for (const reason of [
    'trust me',
    'Trust me, I tested it.',
    'It should work…',
    'works on my machine',
    'Fais-moi confiance',
    'FAITES-MOI CONFIANCE !',
    'Ça devrait marcher',
    'ça marche chez moi :)',
  ])
    expect(isTrustMe(reason), reason).toBe(true);
  for (const reason of [
    '',
    'I checked by hand',
    'The client does not want it',
    'I do not trust metrics here',
    'Personne ne lit cette page',
    // It says why.
    'It should work without it once the server of the client is back, on Monday',
  ])
    expect(isTrustMe(reason), reason).toBe(false);
});
