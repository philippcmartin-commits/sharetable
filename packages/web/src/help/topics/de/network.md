# Das Netzwerk

Am Anfang antwortet ShareTable nur diesem Computer: **Nur dieser Computer**, „Niemand sonst kann ShareTable erreichen, egal mit welcher Adresse.“ Ohne HTTPS bekommt nur dieser Computer eine Antwort.

Die Seite **Netzwerk**, in den Einstellungen der Installation, bietet drei Wege:

- **Nur dieser Computer**.
- **Geräte im selben Netzwerk** — über HTTPS mit einem Zertifikat, das ShareTable selbst erstellt. Jedes Gerät installiert es einmal. Das ist auch der richtige Weg für ein privates Netzwerk (VPN) wie Tailscale.
- **Über ein vorgeschaltetes Programm** — für einen Server im Internet. Ein Programm wie Caddy oder nginx hat das echte Zertifikat und reicht alles weiter; nur dieses Programm kann sich verbinden. Wenn Besucher davor noch durch ein anderes kommen, etwa Cloudflare, trag seine Netze unter **Weitere Programme davor** ein. Sonst zählen alle, die von dort kommen, als eine Person, und wer Passwörter rät, sperrt die anderen aus.

Für den zweiten Weg wählst du einen Port; die Firewall des Computers muss ihn durchlassen, aber nur für private Netzwerke. Die Seite zeigt dann die Adressen für andere, mit einem QR-Code für Handys.

## Das Zertifikat

Solange das Zertifikat auf einem Gerät nicht installiert ist, warnt der Browser, und das zu Recht: Es ist auf diesem Computer entstanden und kann nur für ihn bürgen. Klick auf **Zertifikat herunterladen**, bring es auf das Gerät, installiere es als vertrauenswürdiges Stammzertifikat und vergleiche den Fingerabdruck, den das Gerät zeigt, mit dem auf der Seite. **Neues erstellen** macht das alte sofort ungültig; jedes Gerät muss dann das neue installieren, bevor es ShareTable wieder öffnen kann.

## Anmeldung über einen Anbieter

Man kann sich mit einem Konto bei Microsoft, Google, Okta, Keycloak oder Authentik anmelden. Wer die Einstellungen verwaltet, verbindet den Anbieter auf der Seite **Anmelden**: die Adresse von diesem ShareTable speichern, die **Adresse für den Rückweg** beim Anbieter eintragen, dann **Anbieter verbinden**. Das braucht HTTPS. Die Schritte für jeden Anbieter stehen in `docs/developers/sso.md`, auf Englisch; mit einem echten hat es noch niemand ausprobiert.

## Von außen

Öffne am Router der Installation keinen Port. Um ShareTable von überall zu erreichen, nimm ein privates VPN wie Tailscale und stell das Netzwerk dafür auf **Geräte im selben Netzwerk**.

Die lange Anleitung für andere Geräte, mit den Schritten für Windows, Mac, iPhone und Android, ist `docs/guides/other-devices.md`, auf Englisch.

<!-- from b1f38304a4c1 -->
