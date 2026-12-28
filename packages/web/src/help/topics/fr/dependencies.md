# Ce qui utilise un champ

Avant de modifier ou de supprimer un champ, vous voulez peut-être savoir ce qui en dépend. **Afficher les dépendances**, dans le menu d’une colonne, ouvre une liste à côté de la table. Les fenêtres **Modifier le champ** et **Supprimer le champ** ont le même bouton.

## Les deux moitiés

- **Utilisé par :** les autres champs, les vues et les formulaires qui filtrent, trient ou regroupent selon ce champ, les pages d’interfaces, les automatisations avec chaque étape, les synchronisations, les extensions et les règles d’accès. Une vue qui montre seulement le champ comme colonne n’y figure pas.
- **Utilise :** ce dont le champ est fait, par exemple les champs de sa formule, ou le champ d’une autre base qu’une synchronisation copie.

Chaque ligne dit ce qui est fait du champ, et son nom y mène. Pour les pages et les automatisations, il est précisé si cela vaut pour la version publiée, pour le brouillon ou pour les deux.

Une ligne précédée d’une flèche peut être dépliée. Vous suivez ainsi un champ pas à pas, même dans d’autres tables. Si un chemin revient à un champ qui figure déjà plus haut, le cercle s’arrête là.

La liste reste ouverte quand vous passez à une autre vue, et elle suit ce que les autres modifient.

## Sûr et peut-être

Un script peut nommer un champ entre guillemets, et le même mot peut y avoir un autre sens. Une telle automatisation figure à part, sous **L’utilise peut-être**. Tout le reste est sûr.

Les programmes extérieurs qui lisent votre base ne peuvent pas être connus ici. C’est pourquoi la liste ne dit jamais que rien n’utilise un champ, mais seulement que rien de ce que vous pouvez voir ne l’utilise.

## Qui voit quoi

Toute personne qui voit un champ peut ouvrir sa liste, et n’y trouve que ce qu’elle pourrait ouvrir de toute façon. Si elle a le droit de modifier le champ, elle lit aussi que quelque chose qu’elle ne voit pas l’utilise, mais pas quoi. Il faut alors demander à une personne qui gère l’accès à la base.

Si vous supprimez quand même un champ, il va dans la corbeille, et vous pouvez le restaurer pendant un certain temps.

<!-- from 5ef700ee6cff -->
