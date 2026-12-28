# Importer et exporter une base

**Importer une base ici** se trouve sur la page des espaces de travail, si vous pouvez y créer des bases. Cela crée toujours une nouvelle base et ne change rien à ce qui existe. Vous voyez d’abord ce qui est repris et ce qui ne l’est pas, et personne ne voit la nouvelle base avant qu’elle soit complète. Vous pouvez quitter la page pendant l’import.

Ensuite, un rapport dit ce qui est différent ou manque, et compare les résultats recalculés. Il compte aussi les tables, les champs, les enregistrements, les fichiers et les liens des deux côtés. Regardez-le, ainsi que quelques enregistrements, avant de vous fier à la nouvelle base.

## D’où une base peut venir

- **Airtable :** avec un jeton que vous créez là-bas. La page dit comment, et quels droits il lui faut. Les commentaires prennent du temps et peuvent être laissés de côté. Les automatisations arrivent désactivées ; les interfaces et les formulaires ne sont pas repris.
- **Baserow :** avec votre connexion là-bas, ou avec un jeton de base de données, qui lit moins de choses. Un serveur de votre propre réseau doit être autorisé une fois dans les paramètres.
- **Fichiers CSV :** jusqu’à 50 à la fois, chacun devient une table. Vous pouvez corriger les types supposés avant de commencer. Pour des jours comme 01/02/2026 et des nombres comme 52.520, une question vous est posée si le fichier ne dit pas ce qu’ils signifient. Si une colonne contient les noms d’enregistrements d’un autre fichier, un lien est proposé.
- **Fichier ZIP de ShareTable :** une base entière, de cette installation ou d’une autre.

Un jeton ou un mot de passe reste en mémoire pendant l’import et n’est jamais enregistré. Supprimez ensuite le jeton dans l’autre programme.

Les personnes dans les enregistrements deviennent les comptes d’ici qui ont la même adresse e-mail. Cela ne donne d’accès à personne. Toutes les autres sont reprises comme des noms. Les commentaires repris disent qui les a importés, car seul le fichier sait qui les a écrits.

## Une base dans un fichier

**Télécharger en fichier ZIP**, dans le menu d’une base, demande les droits d’en gérer l’accès et d’exporter. Vous choisissez si les pièces jointes sont incluses. Avec ce fichier, on peut lire tout ce qu’il contient, quels que soient les droits qu’on a ici. Les secrets des scripts, les liens vers des formulaires, les rôles et les jetons n’y sont pas.

Ce n’est pas une sauvegarde de l’installation. Voir *Instantanés et sauvegardes*.

<!-- from c6a6b7dbdcfd -->
