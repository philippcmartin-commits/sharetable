# Formules

Un champ **Formule** calcule sa valeur à partir des autres champs de l’enregistrement. Vous l’écrivez une fois, et elle vaut pour tous les enregistrements, même pour ceux qui seront créés plus tard.

Les champs s’écrivent entre accolades : `{Price} * 1.19`. Le texte s’écrit entre guillemets droits : `IF({Paid}, "done", "open")`.

La liste de toutes les fonctions se trouve dans l’application, dans l’éditeur sous la formule : un champ de recherche, **Chercher un champ ou une fonction**, et en dessous chaque fonction par groupes — **Conditions**, **Nombres**, **Texte**, **Dates**, **Listes**, **L’enregistrement**. Chacune dit ce qu’elle fait, avec un exemple. Cliquez sur une fonction pour l’insérer, ou écrivez-la vous-même. En voici quelques-unes :

- `IF(condition, then, else)` et `SWITCH(value, pattern, result, ..., default)`
- `SUM`, `AVERAGE`, `MIN`, `MAX`, `ROUND`
- `CONCATENATE`, `LEFT`, `TRIM`, `SUBSTITUTE`
- `DATEADD`, `DATETIME_DIFF`, `TODAY`, `WORKDAY`

Le serveur vérifie la formule quand vous enregistrez. Si quelque chose ne va pas, le message dit quoi, et la partie fautive est marquée dans le texte.

Un **Cumul** est une formule sur les enregistrements derrière un lien ; leurs valeurs s’y appellent `values`, par exemple `SUM(values)`. Voir *Enregistrements liés*.

Les jours et les heures sont lus dans le fuseau horaire de la base, indiqué dans le menu de la base sous **Nom et fuseau horaire**. Sous la formule, vous pouvez aussi régler l’aspect du résultat : un nombre, un texte, un jour ou une heure.

Le résultat d’une formule ne peut pas être remplacé à la main. Avant la suppression d’un champ, l’application dit ce qui l’utilise : les champs avec des formules et des recherches, les vues, les automatisations.

<!-- from 37526d34b7ac -->
