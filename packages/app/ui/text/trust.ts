/** What is said when there is no proof, in both languages, without the accents and the marks. */
const words = [
  ...['trust me', 'believe me', 'take my word', 'it should work', 'should be fine', 'works on my machine'],
  ...['fais moi confiance', 'faites moi confiance', 'crois moi', 'croyez moi', 'ca devrait marcher'],
  ...['ca devrait passer', 'ca marche chez moi', 'ca va marcher'],
];

/** Whether a reason says nothing more than that. A longer one has something to say, and nobody laughs at it. */
export function isTrustMe(reason: string): boolean {
  const plain = reason
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z\d]+/g, ' ')
    .trim();
  return plain.length <= 40 && words.some((one) => ` ${plain} `.includes(` ${one} `));
}
