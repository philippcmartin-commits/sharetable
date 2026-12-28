# Copier des tables et des champs

## Un champ

**Dupliquer avec les valeurs**, dans le menu d’une colonne, place une copie à côté du champ, avec ses paramètres, sa valeur par défaut et ce que chaque enregistrement y contient à ce moment-là. Un lien copié reçoit son propre champ dans l’autre table. Les champs calculés n’ont que **Dupliquer sans les valeurs**, car leurs valeurs viennent d’elles-mêmes.

Si vous ne voulez pas de la copie, supprimez-la comme n’importe quel champ.

## Une table

**Dupliquer la table**, dans le menu d’une table, copie toute la table, avec ou sans ses enregistrements. Pour une grande table, cela prend quelques secondes. Vous pouvez fermer la fenêtre pendant ce temps, et personne ne voit la copie avant qu’elle soit complète.

- **Ce qui est copié :** tous les champs, les vues partagées et les vôtres, et avec les enregistrements leurs valeurs, leurs fichiers et leurs liens. Les numéros, les heures et les personnes qui ont créé et modifié un enregistrement sont ceux de l’original.
- **Liens :** ils mènent aux mêmes enregistrements qu’avant, et l’autre table reçoit un nouveau champ pour le retour. Les liens à l’intérieur de la table mènent aux copies.
- **Ce qui reste à l’original :** les automatisations, les interfaces, les liens vers des formulaires, les commentaires et l’historique. Un bouton de la copie n’a pas encore d’automatisation.

Les liens vers des enregistrements dans la corbeille ne sont pas copiés, ni avec une table ni avec un champ.

## Qui voit la copie

La copie d’une table synchronisée est une table ordinaire : plus rien n’y arrive de l’autre base. Pour une copie qui reste à jour, voir *Synchronisations entre bases*.

Les règles et les rôles de l’original valent pour la copie dès le premier instant. Une personne qui ne voit pas un champ ou un enregistrement n’en voit pas non plus la copie. Ensuite, les deux sont séparés : une nouvelle règle pour l’un ne dit rien de l’autre.

Pour copier une table, vous devez la voir en entier et avoir le droit de modifier la base et les tables liées. Une copie ne déclenche aucune automatisation, et personne ne reçoit de message.

<!-- from 5adf768e8e09 -->
