# Automatisierungen

Eine Automatisierung erledigt etwas von selbst, jedes Mal wenn etwas Bestimmtes geschieht. Du findest sie im Menü einer Base unter **Automatisierungen**.

Ganz oben steht, was sie startet, der Auslöser:

- **Wenn ein Datensatz Bedingungen erfüllt** — ein Datensatz, der ab jetzt passt; einer, der schon vorher passte, zählt nicht.
- **Wenn ein Datensatz erstellt wird**, **Wenn ein Datensatz geändert wird** oder **Wenn ein Feld von einem Wert zu einem anderen wechselt**.
- **Wenn ein Datensatz in eine Ansicht kommt**.
- **Wenn ein Formular abgeschickt wird**.
- **Wenn ein Button geklickt wird** — ein Button-Feld eines Datensatzes.
- **Zu bestimmten Zeiten** — alle paar Minuten, jeden Tag, an Werktagen, einmal im Monat oder nur einmal.
- **Wenn jemand kommentiert** oder **Wenn jemand auf einen Kommentar reagiert**.

Unter dem Auslöser stehen die Schritte: **Datensätze suchen**, **Datensatz erstellen**, **Datensatz ändern**, **Datensatz löschen**, **Personen benachrichtigen**, **E-Mail senden**, **Liste sortieren**, **Nur wenn …**, **Für jeden wiederholen** und **Skript ausführen**. E-Mails und Skripte gibt es nur, wenn du das Recht dafür hast. Was die beiden Schritte für Nachrichten tun, steht unter *Nachrichten aus Automatisierungen*. Ein Text in einem Schritt kann Werte aus den Schritten davor übernehmen.

## Entwurf, Test, Veröffentlichen

Was du baust, ist zuerst ein Entwurf: „Nichts läuft, bis du ihn veröffentlichst.“ **Testen** probiert ihn mit einem Datensatz deiner Wahl aus — ein Test ändert echte Daten, und das steht da, bevor er beginnt. Das Ergebnis steht bei jedem Schritt. **Veröffentlichen** setzt ihn in Kraft; bei einer ausgeschalteten Automatisierung heißt es **Veröffentlichen und einschalten**. **Ausschalten** stoppt sie, **Fortsetzen** startet sie nach einer Pause wieder.

Eine Automatisierung kann sich selbst pausieren: „Pausiert, weil sie zu oft gelaufen ist.“ Dann läuft nichts, bis jemand nachsieht.

## Verlauf

**Verlauf** (die Läufe einer Base) zeigt jeden Lauf: wie er ausging, den Fehler mit einem Weg zu seinem Schritt, und was jeder Schritt gelesen und ergeben hat. Ein Lauf erscheint in der Version, die gelaufen ist, auch wenn die Automatisierung heute anders aussieht. Ein fehlgeschlagener Lauf meldet sich in den Benachrichtigungen der Personen, die dafür gewählt sind. Wie lange der Verlauf bleibt, legt ein Admin fest.

Wer in einer Base Automatisierungen bauen darf, sieht damit alle ihre Datensätze.

<!-- from aca305c1b85a -->
