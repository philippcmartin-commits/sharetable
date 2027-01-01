# Boutons et conditions

## Ce que fait un clic

Un bouton est un champ d’une table, ou une partie d’une page dans une interface. Dans ses réglages, **Un clic** dit ce qui se passe :

- il lance une automatisation qui commence par **Quand on clique sur un bouton**, avec l’enregistrement du bouton ;
- il **ouvre une adresse** qu’une formule calcule pour chaque enregistrement ;
- sur une page, il **ouvre une page de cette interface, ou un formulaire**. Une page pour un seul enregistrement s’ouvre avec l’enregistrement du bouton ;
- il y **modifie l’enregistrement**, **copie le lien de l’enregistrement** ou **supprime l’enregistrement**.

**En créer une pour ce bouton** crée l’automatisation, désactivée. Un bouton sur un tableau de bord ouvre seulement une page ou une adresse.

Une formule pour chercher sur une carte : `"https://maps.example/?q=" & ENCODE_URL_COMPONENT({Ville})`. Le résultat doit commencer par `https://`, `http://`, `mailto:` ou `tel:`. Là où la formule ne donne rien, le bouton est gris.

Qui voit le bouton peut lire son adresse. N’y nommez donc aucun champ que ces personnes ne doivent pas connaître. Les boutons d’une page ne font rien pendant la construction, et qui vient par un lien n’en reçoit aucun.

## Les boutons qui modifient ou suppriment

Un bouton qui **modifie l’enregistrement** écrit ce que vous choisissez : une valeur, le moment du clic, la personne qui clique, ou rien. Cela vaut aussi pour les champs que les lecteurs ne peuvent pas modifier autrement.

Seules les personnes dont le rôle le permet voient un tel bouton. Un enregistrement supprimé va dans la corbeille.

**Demande avant** pose une question d’abord. La suppression demande toujours. Le bouton de filtre dit pour quels enregistrements un bouton est présent, et cela vaut aussi sur le serveur. Annuler ne revient pas sur un clic.

## Afficher un champ seulement si

Dans la fenêtre d’un enregistrement, un champ peut dépendre d’autres : un motif seulement si l’état est « Annulé », par exemple. Le bouton de filtre à côté d’un champ ouvre ses conditions. Dans une base, il se trouve sous **Champs** d’une vue et vaut pour cette vue. Sur une page, il se trouve dans la liste de ses champs.

Cela ne concerne que l’affichage et ne protège rien. La colonne reste dans la table, et qui peut lire le champ trouve sa valeur ailleurs. Pour cacher un champ à des personnes, utilisez une règle, voir *Qui peut faire quoi*. Seules les personnes qui viennent par un lien ne reçoivent pas du tout la valeur.

<!-- from 1be9cc45fe79 -->
