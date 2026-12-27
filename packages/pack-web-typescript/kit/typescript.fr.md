# Le code, en TypeScript

Les versions de `package.json` sont celles du 2026-12-27, chacune au numéro exact. `npm outdated` dit ce qui est venu
depuis : une version plus récente est un changement comme un autre, avec la suite verte après.

## Les commandes

| Commande           | Ce qu'elle fait                                                          |
| ------------------ | ------------------------------------------------------------------------ |
| `npm install`      | Installe ce que `package.json` nomme. Rien d'autre ne télécharge         |
| `npm run dev`      | Démarre `src/main.ts`, et recommence quand un fichier change             |
| `npm test`         | Joue la suite complète, et écrit `var/junit.xml`                         |
| `npm run coverage` | Pareil, et écrit quelles lignes ont tourné dans `var/coverage/lcov.info` |
| `npm run types`    | Lit les types du code et de ses tests                                    |
| `npm run lint`     | Lit le code et son format, sans rien changer                             |
| `npm run format`   | Remet le format en ordre, et ce qui se corrige tout seul                 |

## Les règles

- Node exécute le TypeScript tel quel : un import nomme son fichier avec son `.ts`, et il n'y a ni `enum` ni `namespace`.
- `src/main.ts` démarre le produit, à l'adresse `http://localhost:3000`, et ne fait rien d'autre : aucun test ne l'exécute.
- Un test est à côté de son fichier, `src/<nom>.test.ts`, ou dans `tests/`. Les tests d'acceptation sont dans
  `tests/acceptance/`, dans un dossier par lot.
- Chaque fichier de code changé par un lot est exécuté par un test. Un fichier qui n'a que des types n'a aucune ligne à
  exécuter.
- Pas de `any`, pas de `as` pour faire taire une erreur, pas de ligne qui détourne un outil sans sa raison à côté.
- La personne accepte les tests d'acceptation avant que leur code existe : ni les types ni le format ne demandent de les
  changer.
- Une bibliothèque est une décision : elle se demande, avec ce qu'elle coûte et ce qu'il faudrait faire sans elle.
