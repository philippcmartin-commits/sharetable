# Dupliquer une base

**Dupliquer la base**, dans le menu d’une base, crée à côté d’elle une nouvelle base dans le même espace de travail, avec ou sans ses enregistrements. L’original reste tel quel. Pour une grande base, cela prend un moment ; vous pouvez fermer la fenêtre pendant ce temps.

- **Ce qui est copié :** les tables, les vues partagées, les automatisations, les scripts, les extensions et les interfaces, et avec les enregistrements leurs valeurs, leurs fichiers et leurs liens. Les automatisations restent désactivées jusqu’à ce que vous les vérifiiez et les activiez, car l’original continue de fonctionner.
- **Ce qui reste à l’original :** les secrets des scripts et les adresses qu’ils peuvent appeler, les jetons d’API, les synchronisations, les liens vers des formulaires, les vues personnelles, les commentaires, l’historique et les instantanés. **Ce qui a été repris**, dans le menu de la nouvelle base, le dit en détail.

Il vous faut le droit de créer une base dans l’espace de travail, et rien dans l’original ne doit vous être caché. Vous avez le contrôle total de la nouvelle base. Les autres ne peuvent l’ouvrir qu’avec un rôle dans l’espace de travail, et ne peuvent pas y faire plus que dans l’original.

<!-- from b269a7777eb4 -->
