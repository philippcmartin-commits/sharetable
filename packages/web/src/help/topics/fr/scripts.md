# Scripts

Une étape de type **Exécuter un script** exécute du JavaScript. Les noms sont ceux des scripts pour les tables : `base`, `input.config()`, `input.secret()`, `output.set()`, `console` et `fetch`. Le code est le corps d’une fonction async : `await` et `return` fonctionnent donc au premier niveau. Le fuseau horaire est toujours UTC, pour qu’un script fasse la même chose sur tous les ordinateurs.

Un script peut lire et modifier les enregistrements de sa base, jusqu’à 50 à la fois, tous ou aucun. Il écrit par le même chemin que tout le monde : cela déclenche des automatisations et figure dans l’historique. Il peut lire des fichiers de la base et appeler des adresses sur Internet — 50 par exécution, 30 secondes chacune, avec des limites pour ce qui sort et ce qui entre. Cet ordinateur et le réseau local sont refusés ; seule une personne qui gère les paramètres de l’installation peut faire une exception.

Les secrets appartiennent à une base : des mots de passe et des clés pour ses scripts, chiffrés, jamais montrés à nouveau, d’au moins 8 caractères. Dans la console, dans les erreurs et dans les résultats enregistrés, un secret est remplacé par son nom.

La personne qui crée un secret décide qui peut l’utiliser : elle seule, des personnes et des groupes choisis, ou toutes les personnes qui peuvent écrire des scripts dans la base. L’utiliser ne veut jamais dire le voir. Il faut pouvoir utiliser les secrets d’un script pour le modifier, le tester ou publier la modification.

Si un secret est partagé avec moins de personnes, les automatisations continuent. « Secrets pour les scripts », au-dessus de la liste des automatisations, les montre, et **Arrêter l’utilisation** y met fin. Quand un script ne peut pas encore utiliser un secret, par exemple après l’import d’une base, quelqu’un doit regarder son code et choisir **Autoriser**.

Un script est arrêté après 180 secondes et à 512 Mo ; ce sont deux paramètres de l’installation. Après un plantage, un script n’est jamais relancé de lui-même.

## Qui devrait en écrire

Écrire des scripts est un droit à part, réservé au départ aux personnes qui ont le contrôle total d’une base. Avec ce droit, on peut lire et modifier **chaque** enregistrement de la base, même ce que des règles cachent, et envoyer ce qu’on lit n’importe où sur Internet.

Ni les limites ni le processus séparé dans lequel le script s’exécute ne garantissent rien contre une personne malveillante : ils protègent l’ordinateur, pas la base. Ne donnez donc ce droit qu’à des personnes de confiance.

<!-- from d12bb9cff062 -->
