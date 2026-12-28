# Qui peut faire quoi

La page **Accès** d’une base dit qui peut y faire quoi. Elle a six parties, sous forme d’onglets : les personnes, les droits séparés, les règles pour les champs, les règles pour les enregistrements, ce que chaque IA apprend, et une vérification.

## Rôles

Un rôle est un ensemble de droits. Les rôles intégrés, du plus limité au plus large : **Aucun accès**, **Lecture**, **Commentaire**, **Modification**, **Construction**, **Contrôle total**. Vous pouvez créer vos propres rôles sous **Rôles**, dans les paramètres de l’installation. Un rôle se donne sur toute la base ou sur une table ; les rôles qui viennent de l’espace de travail ne peuvent pas y être modifiés.

À côté des rôles, il y a les droits séparés, réservés au contrôle total tant que personne ne les accorde : **Exporter**, **Jetons d’API**, **Automatisations**, **Scripts**, **Envoyer des e-mails** (depuis des automatisations), la publication de formulaires par lien, et l’écriture d’extensions, qui vaut pour tout un espace de travail.

## Tout un espace de travail

**Accès**, dans le menu d’un espace de travail sur la page d’accueil, donne des rôles et des droits séparés qui s’appliquent dans chacune de ses bases. Un rôle dans une base y remplace celui de l’espace de travail. L’onglet **Bases** dit dans quelles bases quelque chose diffère, et la vérification y dit pourquoi une personne peut faire quelque chose dans l’une d’elles.

## Règles

Une règle pour un champ dit ce qu’il est pour un rôle, un groupe, une personne ou tout le monde : **masqué**, en **lecture seule** ou **modifiable**. Une règle pour les enregistrements dit quels enregistrements d’une table une personne peut voir : tous, aucun, ou ceux qui correspondent à un filtre.

Une personne qui construit des automatisations ou des scripts d’une base voit ainsi tous ses enregistrements, quoi que dise une règle ; le droit ouvre ce dont il a besoin.

## La vérification

Le dernier onglet d’une base dit, pour une personne, ce qu’elle peut faire et quelle règle en a décidé. **Voir la base comme cette personne** ouvre la base telle qu’elle la voit, en lecture seule ; une barre au-dessus le dit et vous ramène à votre propre vue.

Une personne qui reçoit un rôle ou un droit le voit dans ses notifications et continue à travailler. Une personne qui en perd un est aussitôt déconnectée ; la fenêtre dit avant de qui il peut s’agir.

Une limite est bonne à connaître : une personne qui peut lire un enregistrement peut toujours copier ce qui est à l’écran. Le droit **Exporter** ne limite que les tables entières, pas ce qu’une personne voit.

<!-- from e3d56fc3b376 -->
