# Synchronisations entre bases

Une synchronisation garde une copie d’une table dans une autre base et la met à jour d’elle-même. La table d’origine est la **source**, la nouvelle table est la **copie**.

## En créer une

Ouvrez la base qui doit recevoir la copie. Choisissez **Nouvelle table**, puis **Synchroniser depuis une autre base**. La dernière étape dit qui pourra la voir. Vous devez gérer l’accès dans les deux bases, car des personnes qui ne peuvent pas ouvrir la source en verront peut-être une partie dans la copie.

- **Champs :** seuls ceux que vous choisissez sont copiés, même plus tard. Les résultats arrivent comme de simples valeurs. Pour chaque table à laquelle mène un lien choisi, vous décidez si elle est reprise aussi, voir *Les liens dans une table synchronisée*.
- **Enregistrements :** tous, ou seulement ceux qui remplissent des conditions. Un enregistrement qui ne convient plus quitte la copie, et revient dès qu’il convient à nouveau.
- **Sens unique :** dans la copie, ces champs sont en lecture seule.
- **Dans les deux sens :** ce qui est modifié dans la copie modifie aussi la source. Vous pouvez aussi laisser revenir les nouveaux enregistrements, les enregistrements supprimés et les nouvelles options. Si les deux côtés modifient le même champ en même temps, la source l’emporte, et l’autre valeur reste dans l’historique de l’enregistrement. Il en va de même pour une modification qui ne convient plus parce que le champ a changé de type.

Les champs que vous ajoutez vous-même à la copie ne reviennent jamais à la source.

## Dans la copie

Un signe à côté de la table et de chaque champ venu de là dit s’il peut être modifié ici. Le bouton **Synchronisée** au-dessus des enregistrements l’explique avec des mots. Dans l’historique, ces modifications portent la mention « par la synchronisation ».

## La suivre

**Synchronisations**, dans la liste d’une base, les montre toutes, avec ce qui s’est passé. Vous pouvez y modifier une synchronisation, la mettre en pause, comparer tous les enregistrements, ou l’arrêter. La copie reste alors comme table ordinaire.

Une synchronisation travaille avec les droits de la personne qui l’a créée. Si cette personne en perd un, ou si la source ou un champ des conditions n’existe plus, elle se met en pause et rien n’est supprimé. Une ligne au-dessus de la copie le dit, et les personnes qui gèrent l’accès l’apprennent dans leurs notifications. Quelqu’un d’autre avec les mêmes droits peut la reprendre ; les synchronisations dont les tables sont liées vont ensemble.

<!-- from a2499513bea5 -->
