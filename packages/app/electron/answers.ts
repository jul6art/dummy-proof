import type { Answer, Workaround } from '@dummy-proof/engine';
import type { Speech } from './speech.ts';

const texts = {
  en: {
    answers: 'My answers:',
    waived: (what: string, reason: string) => `I let "${what}" go: ${reason}`,
    kept: (what: string) => `I do not let "${what}" go. It is still expected.`,
    write: (ids: string) => `Write each ruling down where it applies, with its id (${ids}).`,
    chosen: (element: string, kept: string) => `For "${element}", I keep: ${kept}`,
    notChosen: (element: string) => `For "${element}", I keep none.`,
    right: (batch: string) => `I looked at the screens of the batch "${batch}": they are right.`,
    wrong: (batch: string) => `I looked at the screens of the batch "${batch}", and this is wrong:`,
    again: 'Correct it, and have it reviewed again: I look at the new images after that.',
    check: ({ id, what, check }: Workaround) =>
      `Look whether the check of the workaround ${id} holds now. ${what}: ${check}`,
    checked:
      'Say what you saw. When it holds, say how you would remove it. When it does not, use the tool "workaround_mark".',
    kit: 'A change in the starter kit, that you propose with the tool "kit_propose":',
  },
  fr: {
    answers: 'Mes réponses :',
    waived: (what: string, reason: string) => `Je lève « ${what} » : ${reason}`,
    kept: (what: string) => `Je ne lève pas « ${what} ». C'est toujours attendu.`,
    write: (ids: string) => `Inscris chaque arbitrage là où il s'applique, avec sa référence (${ids}).`,
    chosen: (element: string, kept: string) => `Pour « ${element} », je retiens : ${kept}`,
    notChosen: (element: string) => `Pour « ${element} », je n'en retiens aucune.`,
    right: (batch: string) => `J'ai regardé les écrans du lot « ${batch} » : ils sont bons.`,
    wrong: (batch: string) => `J'ai regardé les écrans du lot « ${batch} », et voici ce qui ne va pas :`,
    again: 'Corrige, et fais relire : je regarde les nouvelles images après.',
    check: ({ id, what, check }: Workaround) =>
      `Regarde si le contrôle du contournement ${id} tient maintenant. ${what} : ${check}`,
    checked:
      "Dis ce que tu as vu. S'il tient, dis comment tu le retirerais. Sinon, utilise l'outil « workaround_mark ».",
    kit: "Une retouche du kit de départ, à proposer avec l'outil « kit_propose » :",
  },
};

/** What the person answered, as the message they would have typed. The words of the answers are theirs. */
export function messageOf({ language, answer }: Speech, answers: Answer[]): string {
  const text = texts[language];
  const rulings = answers.flatMap((one) => ('ruling' in one ? [one.ruling] : []));
  const parts = [
    ...(rulings.length > 0 ? [text.answers] : []),
    ...rulings.map((one) => `${one.id} · ${one.text}\n→ ${one.answer}`),
    ...answers.flatMap((one) => {
      if ('mockup' in one) {
        const { element, kept, remark } = one.mockup;
        const what = kept.length > 0 ? text.chosen(element, kept.join(', ')) : text.notChosen(element);
        return [remark ? `${what}\n→ ${remark}` : what];
      }
      if ('screens' in one) {
        const { batch, remarks } = one.screens;
        if (remarks.length === 0) return [text.right(batch)];
        const each = remarks.map(({ name, text: said }) => `${name}\n→ ${said}`);
        return [[text.wrong(batch), ...each, text.again].join('\n\n')];
      }
      if (!('waiver' in one)) return [];
      const { reason, ...waived } = one.waiver;
      const what = 'box' in waived ? waived.box : waived.file;
      return [reason === undefined ? text.kept(what) : text.waived(what, reason)];
    }),
    ...(rulings.length > 0 ? [text.write(rulings.map(({ id }) => id).join(', '))] : []),
    ...(answer ? [answer] : []),
  ];
  return parts.join('\n\n');
}

/** What the person wants otherwise in the starter kit. The words are theirs. */
export const changeOf = ({ language, answer }: Speech, words: string): string =>
  [texts[language].kit, words, ...(answer ? [answer] : [])].join('\n\n');

/** What the person wants to know of a workaround, as the message they would have typed. */
export const lookOf = ({ language, answer }: Speech, one: Workaround): string =>
  [texts[language].check(one), texts[language].checked, ...(answer ? [answer] : [])].join('\n\n');
