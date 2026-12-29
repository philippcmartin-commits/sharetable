# Boutons et conditions

## Ce que fait un clic

Un bouton est un champ d’une table, ou une partie d’une page dans une interface. Dans ses réglages, **Un clic** dit ce qui se passe :

- il lance une automatisation qui commence par **Quand on clique sur un bouton**, avec l’enregistrement du bouton ;
- il **ouvre une adresse** qu’une formule calcule pour chaque enregistrement ;
- il **ouvre une page de cette interface**, s’il se trouve sur une page. Une page pour un seul enregistrement s’ouvre avec l’enregistrement du bouton.

Une formule pour chercher sur une carte : `"https://maps.example/?q=" & ENCODE_URL_COMPONENT({Ville})`. La fonction adapte les espaces et les signes à une adresse. Le résultat doit commencer par `https://`, `http://`, `mailto:` ou `tel:`, et une adresse web ne peut pas avoir de nom avec @ devant le serveur. Là où la formule ne donne rien, le bouton est gris.

Qui voit le bouton peut lire son adresse, avec tout ce que la formule y met. N’y nommez donc aucun champ que ces personnes ne doivent pas connaître. Les boutons d’une page ne font rien pendant la construction, et qui vient par un lien n’en reçoit aucun.

## Afficher un champ seulement si

Dans la fenêtre d’un enregistrement, un champ peut dépendre d’autres : un motif seulement si l’état est « Annulé », par exemple. Le bouton de filtre à côté d’un champ ouvre ses conditions. Dans une base, il se trouve sous **Champs** d’une vue et vaut pour cette vue. Sur une page, il se trouve dans la liste de ses champs.

La fenêtre suit aussitôt pendant que quelqu’un écrit. Un champ où se trouve quelqu’un reste jusqu’à ce qu’il soit quitté.

Cela ne concerne que l’affichage et ne protège rien. La colonne reste dans la table, et qui peut lire le champ trouve sa valeur ailleurs. Pour cacher un champ à des personnes, utilisez une règle, voir *Qui peut faire quoi*. Seules les personnes qui viennent par un lien ne reçoivent pas du tout la valeur.

<!-- from 0b9ca3101391 -->
