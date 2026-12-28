# Les liens dans une table synchronisée

Un lien ne reste un vrai lien que si la table à laquelle il mène est synchronisée aussi, entre les deux mêmes bases et par la même personne. Sinon, la copie ne contient que les noms des enregistrements liés, sous forme de texte.

## Quand vous créez la synchronisation

Pour chaque table à laquelle mène un lien choisi, on vous demande si elle doit être reprise. Si oui, vous choisissez ses champs, ses enregistrements et son sens comme pour la première table, et elle devient une deuxième table de votre base. Rien n’est repris sans que vous l’ayez choisi.

Si le lien retourne à la source, on peut le modifier dans la copie. Si les nouveaux enregistrements de la table liée y retournent aussi, on peut en créer un en choisissant un lien : il est créé dans la source.

## Quand vous n’avez que les noms

Ouvrez le menu du champ. La page **Synchronisations** propose les deux mêmes possibilités.

- **En faire un vrai lien** reprend maintenant la table liée. Le champ reste le même, les vues et les automatisations le gardent donc. Avant que quoi que ce soit ne se passe, vous voyez ce qui change et qui pourra voir quoi.
- **Lier ces noms à une table d’ici** crée un deuxième champ : un lien vers une table de votre propre base, qui peut aussi être nouvelle. Il ne modifie jamais l’autre base.

## Comment un lien suit des noms

Chaque nom est lié à l’enregistrement dont le premier champ dit exactement la même chose. Si vous le voulez, les enregistrements manquants sont créés. Quand les noms changent dans l’autre base, le lien suit.

- Les liens que vous ajoutez restent. Ceux que vous retirez ne reviennent pas.
- Si plusieurs enregistrements ont le même nom, il n’est pas lié.
- Un enregistrement créé par la synchronisation prend le nouveau nom s’il change dans la source. Vos propres enregistrements gardent le leur.
- Un enregistrement que vous supprimez n’est pas créé une deuxième fois.

Toute personne qui peut ouvrir cette table y voit les noms. Avec **Ne plus suivre les noms**, le champ devient un lien ordinaire et garde tout ce qu’il contient.

## Vos propres liens

**Ajouter un lien vers une autre table** se trouve dans le menu de chaque champ de la copie. Un tel lien appartient à votre base, et vous pouvez l’utiliser dans des recherches et des cumuls.

<!-- from 0993c950fe8a -->
