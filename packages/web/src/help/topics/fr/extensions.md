# Extensions

Une extension est un écran écrit par quelqu’un de votre organisation : un calendrier, un tableau, une calculatrice. Elle se place comme page dans une interface, ou à côté des tables d’une base.

## En ajouter une

Dans une interface, choisissez **Extension** pour une nouvelle page. Dans une base, cliquez sur **Ajouter une extension** dans la liste à gauche. Vous dites ensuite quelle table et quels champs elle reçoit, et ce qu’elle peut modifier. Elle n’apprend jamais rien d’autre, et ne peut jamais faire plus que la personne qui la regarde.

Chaque emplacement garde sa version jusqu’à ce que vous en preniez une nouvelle ; les nouveautés sont dites avant. **Toujours la plus récente** prend chaque nouvelle version sans que vous la lisiez : vous faites donc confiance à la personne qui l’écrit.

## En écrire une

**Extensions**, dans le menu d’un espace de travail, mène à l’éditeur. Commencez par un exemple, ou laissez une IA l’écrire : **Demander à une IA** copie tout ce qu’elle doit savoir, jamais un enregistrement, et **Insérer sa réponse** reprend les fichiers. L’aperçu la montre avec l’une de vos tables, en lecture seule tant que vous n’activez pas **Peut modifier des enregistrements**. Ces enregistrements sont réels.

**Exemple : Tableau de bord pour clients** s’adresse à des personnes de l’extérieur ; lisez d’abord son guide, `docs/guides/client-dashboard.md`, en anglais.

Personne d’autre ne voit un brouillon. **Publier** crée une version qui ne change plus jamais.

## Qui devrait en écrire

Écrire des extensions est un droit à part, valable pour tout un espace de travail et réservé au départ aux personnes qui en ont le contrôle total. Le code agit avec les droits de la personne qui l’ouvre, même avec le contrôle total. Il s’exécute coupé du réseau et du reste de l’application, mais aucune serrure n’est parfaite, et les anciens navigateurs laissent passer davantage. Ne donnez donc ce droit qu’à des personnes de confiance, et lisez ce qu’une IA a écrit avant de le publier.

Dans une base, c’est l’application dans votre navigateur qui limite une extension à ce qui a été choisi ; sur une page d’interface, le serveur le fait aussi. Pour des données sensibles, prenez une page.

## Quand une extension se bloque

Une extension qui ne répond plus est arrêtée, et vous pouvez la relancer après quelques secondes. Plusieurs extensions peuvent partager un même programme du navigateur ; si l’une se bloque, elle peut donc arrêter les autres. Certains navigateurs exécutent les extensions avec l’application ; là, tout l’onglet se fige. Fermez-le et rouvrez la page : ShareTable demande alors avant de montrer cette extension.

<!-- from 667fac6dc5e0 -->
