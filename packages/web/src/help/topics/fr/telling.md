# Messages des automatisations

Deux étapes d’une automatisation préviennent des personnes. Elles se trouvent dans la liste des étapes, et leurs textes peuvent reprendre des valeurs des étapes précédentes.

## Prévenir des personnes

**Prévenir des personnes** met un message dans les notifications de personnes qui peuvent ouvrir cette base, avec un lien vers l’enregistrement. Vous choisissez des personnes et des groupes par leur nom, ou vous les prenez dans un champ de personnes. Chacune ne lit que les valeurs qu’elle a le droit de voir ; les autres deviennent « … ». Une personne qui a désactivé les notifications ne reçoit rien.

## Envoyer un e-mail

**Envoyer un e-mail** écrit à n’importe quelle adresse, dès qu’un admin a indiqué un serveur de messagerie. Plusieurs adresses sont séparées par une virgule ; une valeur tirée d’un enregistrement compte toujours pour une seule adresse. Dans le texte, le gras, les listes et les liens fonctionnent comme dans les commentaires, et les valeurs restent telles quelles. L’e-mail vient toujours de l’adresse de l’installation, avec le nom de l’automatisation, et toutes les personnes qui le reçoivent voient les autres.

Un e-mail quitte l’installation : cette étape demande donc un droit à part, **Envoyer des e-mails**. Sans lui, vous pouvez lire une telle étape, mais pas la modifier, ni publier une automatisation qui la contient.

## Essais et limites

Un test montre l’e-mail et n’envoie rien. **Me l’envoyer** l’envoie à votre propre adresse. L’historique dit qui a reçu un e-mail, et s’il est arrivé au serveur de messagerie.

Un admin fixe le nombre de personnes auxquelles un e-mail peut être adressé, le nombre d’e-mails qu’une automatisation peut envoyer en une heure, et celui de toute l’installation en une journée. Au-delà, rien n’est envoyé, et l’exécution échoue et le dit. Une automatisation qui écrit à une adresse venant d’un formulaire avec lien permet à des inconnus de déclencher l’envoi d’e-mails à n’importe quelle adresse. Tous ces e-mails réunis représentent au plus la moitié de ceux autorisés par jour, pour que les autres automatisations puissent encore envoyer les leurs.

<!-- from 380bd57414f4 -->
