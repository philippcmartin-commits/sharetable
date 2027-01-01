# Instantanés et sauvegardes

Un **instantané** est une base telle qu’elle était à un moment : tables, enregistrements, vues, automatisations, scripts et interfaces. Une **sauvegarde** est toute l’installation, pour le jour où le disque tombe en panne. L’un ne remplace pas l’autre.

## Instantanés

La page **Instantanés** d’une base en donne la liste. **Prendre un instantané** demande un nom et conserve la base telle qu’elle est maintenant. Un instantané est aussi pris automatiquement avant la suppression définitive d’une table, et une fois par jour si quelque chose a changé ; un admin fixe combien de ceux-là restent (**Instantanés par base**). Un instantané pris à la main reste jusqu’à ce que quelqu’un le supprime.

**Restaurer** demande le nom d’une nouvelle base et la crée à côté de l’ancienne : rien n’est jamais écrasé. Les automatisations arrivent désactivées. Les commentaires, l’historique, les secrets des scripts, les liens vers des formulaires et les vues personnelles ne sont pas repris ; la fenêtre le dit. La nouvelle base appartient à la personne qui l’a restaurée. Les autres ne peuvent l’ouvrir qu’avec un rôle dans l’espace de travail, et n’y peuvent rien de plus que dans l’ancienne. **Supprimer** efface un instantané pour toujours.

## Sauvegardes

**Sauvegardes**, dans les paramètres de l’installation, copie tout une fois par jour : bases, fichiers, personnes et paramètres. Les copies vont dans les dossiers que vous choisissez, même sur un second disque ou une clé USB. **Choisir un dossier …** montre les disques de l’ordinateur où Toastable fonctionne, et vous pouvez aussi y créer un nouveau dossier. Une copie ne compte qu’une fois ouverte et vérifiée ; la page avertit après trois jours sans copie valide.

Avec un mot de passe, chaque copie est chiffrée. Le mot de passe n’est enregistré nulle part, alors notez-le ailleurs : sans lui, personne ne peut ouvrir une copie. Sans mot de passe, toute personne qui accède au dossier peut tout lire, et les secrets de l’installation sont laissés de côté ; il faut donc les saisir à nouveau après une restauration. **Sauvegarder maintenant** fait aussitôt une copie. **Jours à conserver** et l’heure se règlent sur la même page. Si l’ordinateur est éteint à cette heure-là, la copie est faite quand il est rallumé.

Une sauvegarde se restaure sur l’ordinateur où tourne Toastable, avec la commande `restore --from` et le dossier, jamais dans le navigateur. Ce qui s’y trouvait reste à côté. Tout le monde doit se reconnecter, et rien ne démarre tout seul tant que personne n’a dit que c’est avec cette copie qu’il faut continuer. Essayez une fois sur un autre ordinateur, pour savoir que cela fonctionne.

<!-- from 8304adab82b7 -->
