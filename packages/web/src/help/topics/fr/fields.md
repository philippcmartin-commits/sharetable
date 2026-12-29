# Champs

Un champ est une colonne d’une table : une information sur chaque enregistrement. Les nouveaux champs se créent à l’en-tête d’une colonne (**Insérer à gauche**, **Insérer à droite**) ou avec **Nouveau champ** dans le menu de la table.

Les types :

- Texte et nombres : **Texte**, **Texte long**, **Nombre**, **Devise**, **Pourcentage**, **Durée**, **Note**, **Case à cocher**.
- Choix : **Choix unique**, **Choix multiple**.
- Moments : **Date**, **Date et heure**. Voir *Fuseaux horaires*.
- Personnes : **Personne**, **Personnes**.
- Fichiers et adresses : **Fichiers**, **Adresse web**, **E-mail**, **Téléphone**.
- Vers d’autres tables : **Lien vers des enregistrements**, **Recherche**, **Cumul**, **Nombre d’éléments**. Voir *Enregistrements liés*.
- Calculés : **Formule**, **Numéro automatique**, **Bouton**, **Créé le**, **Modifié le**, **Créé par**, **Modifié par**.

Vous ne pouvez rien écrire dans un champ calculé : c’est le serveur qui établit sa valeur, à partir de l’enregistrement ou d’autres champs.

## Modifier un champ

**Modifier le champ** ouvre les paramètres d’un champ : le nom, la description, le type et ce qui va avec le type, par exemple les options d’un choix ou les décimales d’un nombre.

Changer de type peut vider des cellules. Le serveur refuse une modification qui ferait perdre des valeurs, et l’application vous montre d’abord ce qui serait perdu. Si vous avez le droit de prendre des instantanés de la base, vous pouvez en prendre un sur place. Rien n’est perdu sans votre accord.

## Valeur par défaut

Sous **Valeur par défaut**, vous indiquez ce qu’un nouvel enregistrement contient au départ dans ce champ : un texte, un nombre, une option, **Le jour où l’enregistrement est créé**, **La personne qui crée l’enregistrement**. Les liens, les fichiers et les champs calculés n’en ont pas. Les enregistrements existants restent tels quels.

Elle vaut partout où un enregistrement est créé : dans l’application, par un formulaire, une automatisation, un script ou un programme. Ce qui est choisi pour le nouvel enregistrement passe avant, par exemple la pile d’un tableau kanban ou le filtre de la vue. Une cellule laissée vide exprès reste vide.

La valeur est écrite aussi pour les personnes qui ne peuvent pas voir le champ. Rien ne le leur dit. Si le type change ou si une option disparaît, une valeur qui ne convient plus est abandonnée, et vous le lisez avant d’enregistrer.

## Autres possibilités

Le menu d’une colonne propose aussi **Modifier la description**, **Dupliquer avec les valeurs** ou sans (voir *Copier des tables et des champs*), **Masquer** et **Supprimer le champ**. Le premier champ d’une table donne leur nom aux enregistrements ; il est toujours en tête et ne peut être ni supprimé ni masqué.

<!-- from ebaf4056fb73 -->
