# Formulaires

Un formulaire est une vue d’une table, de type **Formulaire**. Chaque réponse devient un champ d’un nouvel enregistrement. Les personnes de la base le remplissent dans l’application ; un formulaire peut aussi être une page d’une interface ; et avec un lien, n’importe qui peut l’ouvrir.

## Construire

Un formulaire a trois modes : **Construire**, **Voir** et **Remplir**. Dans **Construire**, vous mettez les questions dans l’ordre, écrivez les textes qui les entourent et fixez ce qui est obligatoire. Une question peut être montrée ou cachée par des conditions, mais une condition ne peut utiliser que des réponses données avant elle.

Une question commence par sa **Réponse proposée**, ou sinon par la valeur par défaut du champ. Les champs absents du formulaire reçoivent aussi leur valeur par défaut.

Les champs remplis d’avance, sans question, sont écrits par le serveur. Les personnes qui répondent par un lien n’apprennent jamais qu’ils existent.

Une question sur des enregistrements liés demande : **Quels enregistrements peuvent être choisis ?** Sans réponse, elle est omise par un lien et sur les pages. **Affiché à côté du nom** ajoute un champ qui distingue les enregistrements du même nom, et qui remplit le formulaire peut le lire.

## Le lien

Le bouton **Liens** ouvre **Liens vers ce formulaire**. **Nouveau lien** crée une adresse qui fonctionne sans compte. Avec elle, on voit les questions, leurs options et un « merci », et rien d’autre de la base : ni noms de personnes, ni nom de la table ou de la base, ni nombres. Les champs pour les personnes ne sont jamais demandés par un lien.

Un lien montre le formulaire, avec son apparence, tel qu’il était à sa publication. Après des modifications, c’est indiqué, et **Publier à nouveau** apporte la nouvelle version à tout le monde, à la même adresse. Un lien a un nom, peut être désactivé puis réactivé, et reçoit une fin et un nombre maximal de réponses avec **Fin et nombre de réponses**. **Supprimer** arrête l’adresse pour toujours ; les réponses déjà reçues restent dans la table.

Contre les robots, il y a des limites par adresse et par lien, un champ que personne ne voit et une durée minimale entre l’ouverture et l’envoi. Un fichier ajouté mais jamais envoyé est supprimé après un jour. Si les réponses lancent une automatisation qui envoie un e-mail à une adresse venant du formulaire, ce sont des inconnus qui décident qui le reçoit : rédigez cet e-mail de sorte qu’il ne nuise pas à une personne qui n’a rien demandé.

<!-- from 705f00bcfd8f -->
