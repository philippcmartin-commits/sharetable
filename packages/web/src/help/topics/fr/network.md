# Le réseau

Au départ, ShareTable ne répond qu’à cet ordinateur : **Seulement cet ordinateur**, « Personne d’autre ne peut accéder à ShareTable, quelle que soit l’adresse essayée. » Sans HTTPS, seul cet ordinateur reçoit une réponse.

La page **Réseau**, dans les paramètres de l’installation, propose trois possibilités :

- **Seulement cet ordinateur**.
- **Appareils du même réseau** — en HTTPS, avec un certificat que ShareTable crée lui-même. Chaque appareil l’installe une fois. C’est aussi la bonne solution pour un réseau privé (VPN) comme Tailscale.
- **Par un programme placé devant** — pour un serveur sur Internet. Un programme comme Caddy ou nginx détient le vrai certificat et transmet tout ; seul ce programme peut se connecter. Si les visiteurs passent avant cela par un autre programme, comme Cloudflare, indiquez ses réseaux sous **Autres programmes en amont**. Sinon, tous les visiteurs qui en viennent comptent pour une seule personne, et quelqu’un qui devine des mots de passe bloque les autres.

Pour la deuxième possibilité, vous choisissez un port ; le pare-feu de l’ordinateur doit le laisser passer, pour les réseaux privés seulement. La page montre ensuite les adresses pour les autres, avec un code QR pour les téléphones.

## Le certificat

Tant que le certificat n’est pas installé sur un appareil, le navigateur avertit, et il a raison : le certificat est créé sur cet ordinateur et ne peut se porter garant que de lui. Cliquez sur **Télécharger le certificat**, transférez-le sur l’appareil, installez-le comme certificat racine de confiance, et comparez l’empreinte que montre l’appareil avec celle de la page. **En créer un nouveau** rend l’ancien aussitôt invalide ; chaque appareil doit installer le nouveau avant de pouvoir rouvrir ShareTable.

## Connexion par un fournisseur

On peut se connecter avec un compte chez Microsoft, Google, Okta, Keycloak ou Authentik. La personne qui gère les paramètres connecte le fournisseur sur la page **Connexion** : enregistrer l’adresse de ce ShareTable, indiquer l’**adresse de retour** chez le fournisseur, puis **Connecter un fournisseur**. Il faut HTTPS. Les étapes pour chaque fournisseur sont dans `docs/developers/sso.md`, en anglais ; personne n’a encore essayé avec un vrai fournisseur.

## Depuis l’extérieur

N’ouvrez pas de port sur le routeur de l’installation. Pour accéder à ShareTable de partout, utilisez un VPN privé comme Tailscale, et réglez le réseau sur **Appareils du même réseau**.

Le guide complet pour les autres appareils, avec les étapes pour Windows, Mac, iPhone et Android, est `docs/guides/other-devices.md`, en anglais.

<!-- from b1f38304a4c1 -->
