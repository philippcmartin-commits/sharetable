# Automatisations

Une automatisation fait quelque chose quand quelque chose se passe, encore et encore. Vous la trouvez dans le menu d’une base, sous **Automatisations**.

Tout en haut figure ce qui la lance, le déclencheur :

- **Quand un enregistrement remplit des conditions** — un enregistrement qui commence à convenir ; s’il convenait déjà, il ne compte pas.
- **Quand un enregistrement est créé**, **Quand un enregistrement est modifié** ou **Quand un champ passe d’une valeur à une autre**.
- **Quand un enregistrement arrive dans une vue**.
- **Quand un formulaire est envoyé**.
- **Quand on clique sur un bouton** — un champ bouton d’un enregistrement.
- **À certaines heures** — à intervalles réguliers, chaque jour, du lundi au vendredi, une fois par mois ou une seule fois.
- **Quand quelqu’un commente** ou **Quand quelqu’un réagit à un commentaire**.

Sous le déclencheur se trouvent les étapes : **Rechercher des enregistrements**, **Créer un enregistrement**, **Modifier un enregistrement**, **Supprimer un enregistrement**, **Prévenir des personnes**, **Envoyer un e-mail**, **Trier une liste**, **Seulement si …**, **Répéter pour chacun** et **Exécuter un script**. Les e-mails et les scripts ne sont là que si vous en avez le droit. Ce que font les deux étapes pour les messages se trouve sous *Messages des automatisations*. Un texte dans une étape peut reprendre des valeurs des étapes précédentes.

## Brouillon, test, publication

Ce que vous construisez est d’abord un brouillon : « Rien ne s’exécute avant sa publication. » **Tester** l’essaie avec un enregistrement de votre choix — un test modifie de vraies données, et cela est dit avant qu’il commence. Le résultat figure à chaque étape. **Publier** le met en service ; pour une automatisation désactivée, c’est **Publier et activer**. **Désactiver** l’arrête, **Reprendre** la relance après une pause.

Une automatisation peut se mettre elle-même en pause : « En pause, car elle s’est exécutée trop souvent. » Plus rien ne s’exécute alors tant que personne n’y a regardé.

## Historique

**Historique** (les exécutions d’une base) montre chaque exécution : comment elle s’est passée, l’erreur avec un accès à son étape, ce que chaque étape a lu et donné. Une exécution est montrée dans la version qui a tourné, même si l’automatisation est différente aujourd’hui. Une exécution qui échoue le signale, dans les notifications, aux personnes choisies pour cela. Un admin fixe la durée de conservation.

Une personne qui peut construire les automatisations d’une base voit ainsi tous ses enregistrements.

<!-- from aca305c1b85a -->
