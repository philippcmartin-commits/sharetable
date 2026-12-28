# Enregistrements liés

Un champ de type **Lien vers des enregistrements** relie chaque enregistrement d’une table à des enregistrements d’une autre table, ou de la même. Une cellule peut contenir **Autant d’enregistrements que voulu** ou **Un enregistrement au plus**. Dans la cellule, vous cherchez par nom dans l’autre table et ajoutez ce que vous trouvez ; un clic retire un enregistrement lié de la cellule, sans jamais le supprimer.

Si l’enregistrement n’existe pas encore, écrivez son nom et choisissez la dernière ligne de la liste : il est créé dans l’autre table et aussitôt lié, et **Annuler** défait les deux. Il vous faut le droit de créer des enregistrements dans cette table, et son premier champ doit être un champ de texte. La liste d’un champ de choix fonctionne de la même façon pour une nouvelle option, si vous avez le droit de modifier le champ.

Quand vous créez le lien, vous pouvez aussi ajouter un champ à l’autre table : il montre les mêmes liens depuis l’autre côté. On y voit quels enregistrements de votre table pointent vers les siens.

Trois autres champs lisent ce qui se trouve derrière un lien :

- **Recherche** montre un champ des enregistrements liés. Il ressemble au champ qu’il lit : une date comme une date, un choix comme un choix.
- **Cumul** calcule quelque chose sur les enregistrements liés, écrit comme une formule sur `values`, par exemple `SUM(values)` ou `MAX(values)`.
- **Nombre d’éléments** compte les enregistrements liés.

Une adresse web affichée par une recherche ou une formule est un lien quand elle constitue tout le texte et commence par `https:`, `http:` ou `mailto:`.

Tous les trois sont calculés par le serveur ; vous ne pouvez rien y écrire. Si un lien est vide, ils sont vides aussi.

Dans un filtre, une condition sur un lien demande quels enregistrements sont liés ; une condition sur une recherche porte sur ses éléments, et un enregistrement compte si au moins l’un d’eux convient.

Les enregistrements liés permettent de construire une vraie structure : une table de clients, une table de factures, et chaque facture liée à son client.

<!-- from 7b3985e1aa0f -->
