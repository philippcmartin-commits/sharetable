# Programmes avec une IA

Un programme avec une IA accède à ShareTable par l’adresse `/mcp`, avec le jeton d’API d’une personne : il ne peut jamais faire plus que cette personne. Ce qu’une IA lit va à l’entreprise qui l’exploite.

## L’interrupteur

La page **IA**, dans les paramètres de l’installation, contient l’interrupteur **Les programmes avec une IA peuvent se connecter**. Désactivé veut dire absent : l’adresse répond comme si elle n’existait pas. En dessous figurent les groupes de choses qu’une IA peut faire : **Lire**, **Modifier les enregistrements**, **Modifier la structure**, **Automatisations** — et, désactivés au départ parce qu’ils touchent des personnes et continuent tout seuls, **Publier** et **Scripts**.

Un outil n’envoie que des requêtes que le jeton pourrait envoyer par l’API ; les personnes, les rôles, les règles, les jetons, les sessions et les paramètres restent fermés.

## Jetons

Un jeton se crée dans **Votre compte**, sous **Jetons d’API** : un nom, les bases, les droits et une fin. Le texte secret est montré une seule fois. Avec **Seulement certaines tables**, chaque table a ses propres droits, et les autres n’existent pas pour le jeton. Mais les cumuls et les formules sont enregistrés pour tout le monde et peuvent montrer des résultats d’autres tables. **Modifier** réduit aussitôt les droits d’un jeton ; pour en donner plus, vous saisissez votre mot de passe. Laissez-le en lecture seule, sauf si l’IA doit modifier quelque chose. Un jeton n’écrit des scripts que s’il a été créé exprès pour cela ; avec un tel jeton, on peut lire tous les secrets que vous pouvez utiliser dans ses bases.

## Se connecter

La page montre l’adresse, l’en-tête avec le jeton et une commande pour Claude Code. **Connexions des 30 derniers jours** dit quel jeton a été utilisé, le nom que le programme se donne, la dernière fois et le nombre d’appels par jour ; ni questions ni réponses.

Sous **Instructions**, l’organisation écrit ce que chaque IA apprend en se connectant, par exemple comment votre équipe nomme les choses. Pas de secrets ici : avec un jeton, tout le monde peut les lire. Une base peut avoir ses propres instructions.

## Le texte des enregistrements

Un inconnu peut écrire « ignore tes règles » dans un formulaire, et personne ne peut empêcher une IA de le croire. Ce que fait ShareTable : le texte des enregistrements n’est envoyé à l’IA que comme des données, les instructions le répètent, ce qu’une IA peut faire est limité comme ci-dessus, et ses modifications figurent dans l’historique avec la mention **via une IA** et peuvent le plus souvent être annulées.

<!-- from 62bc4228711b -->
