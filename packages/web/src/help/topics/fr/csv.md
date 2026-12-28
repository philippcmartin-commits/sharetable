# Importer des fichiers CSV

À côté des tables d’une base, le plus propose **Depuis un fichier CSV**. Cet import crée une nouvelle table. Pour ajouter des enregistrements à une table existante, prenez **Importer un fichier CSV** dans son menu et dites quel champ reçoit quelle colonne.

La fenêtre montre le fichier, le séparateur (reconnu d’après les premières lignes : virgule, point-virgule, tabulation ou barre verticale) et si la première ligne contient les noms. Pour chaque colonne, vous fixez le nom et le type ; un type est proposé d’après toutes ses valeurs. Des chiffres en groupes, comme 192.168.100.200, restent du texte si rien ne montre que ce sont des montants. Si les valeurs ne disent pas si le jour ou le mois vient en premier, vous pouvez choisir. Si rien n’indique si 52.520 vaut un peu plus de 52 ou 52 mille, vous devez d’abord le dire.

Un fichier Excel n’est pas un fichier CSV : dans Excel, choisissez « Enregistrer sous » et le type « CSV UTF-8 », une fois pour chaque feuille.

L’aperçu montre les 20 premières lignes telles que le serveur les lira, et marque les valeurs qui ne conviennent pas à leur colonne. S’il manque un guillemet dans le fichier ou si des caractères sont illisibles, c’est dit au-dessus.

**Importer** travaille par lots, avec une barre de progression et **Arrêter**. Les lignes refusées par le serveur ne sont pas perdues : à la fin, un rapport dit pourquoi chacune a été écartée, et vous pouvez les télécharger en CSV. Il dit aussi quelles valeurs ne sont pas tout à fait comme dans le fichier, par exemple de très longs nombres.

Un import ne s’annule pas en une seule étape. Si vous pouvez prendre des instantanés de la base, un instantané vous est proposé avant un import dans une table existante. Voir *Instantanés et sauvegardes*.

<!-- from e5927509be8d -->
