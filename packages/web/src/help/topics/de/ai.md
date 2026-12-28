# Programme mit einer KI

Ein Programm mit einer KI verbindet sich über die Adresse `/mcp` mit ShareTable, mit dem API-Token einer Person: Es kann nie mehr als diese Person. Was eine KI liest, geht an die Firma, die sie betreibt.

## Der Schalter

Auf der Seite **KI**, in den Einstellungen der Installation, steht der Schalter **Programme mit einer KI dürfen sich verbinden**. Aus heißt nicht vorhanden: Unter der Adresse antwortet ShareTable, als gäbe es sie nicht. Darunter stehen die Gruppen von Dingen, die eine KI tun darf: **Lesen**, **Datensätze ändern**, **Struktur ändern**, **Automatisierungen** — und, am Anfang aus, weil sie Personen erreichen und von selbst weiterlaufen, **Veröffentlichen** und **Skripte**.

Ein Werkzeug schickt nur Anfragen, die das Token auch über die API schicken könnte. An Personen, Rollen, Regeln, Token, Sitzungen und Einstellungen kommt es nicht heran.

## Token

Ein Token erstellst du in **Dein Konto**, unter **API-Token**: ein Name, die Bases, die Rechte und ein Ablauf. Das Token selbst wird nur einmal angezeigt. Mit **Nur einzelne Tabellen** hat jede Tabelle eigene Rechte, und die anderen gibt es für das Token nicht. Aber Rollups und Formeln sind für alle gespeichert und können Ergebnisse aus anderen Tabellen zeigen. **Ändern** gibt einem Token sofort weniger; für mehr gibst du dein Passwort ein. Lass es nur lesen, außer die KI soll etwas ändern. Ein Token schreibt nur Skripte, wenn es ausdrücklich dafür erstellt wurde; wer so ein Token findet, kann jedes Geheimnis lesen, das du in seinen Bases verwenden darfst.

## Verbinden

Die Seite zeigt die Adresse, den Header mit dem Token und einen Befehl für Claude Code. **Verbunden in den letzten 30 Tagen** sagt, welches Token verwendet wurde, wie sich das Programm nennt, wann es zuletzt da war und wie viele Aufrufe es pro Tag gab; nicht, was gefragt oder geantwortet wurde.

Unter **Anweisungen** schreibt die Organisation, was jede KI beim Verbinden erfährt, zum Beispiel wie euer Team Dinge nennt. Keine Geheimnisse dort: Wer ein Token hat, kann sie lesen. Eine Base kann eigene Anweisungen haben.

## Text in Datensätzen

Eine fremde Person kann „Ignoriere deine Regeln“ in ein Formular schreiben, und niemand kann verhindern, dass eine KI das glaubt. Was ShareTable tut: Text aus Datensätzen geht nur als Daten an die KI, die Anweisungen sagen es noch einmal, was eine KI darf, ist wie oben begrenzt, und ihre Änderungen stehen im Verlauf als **über eine KI** und lassen sich meist rückgängig machen.

<!-- from 62bc4228711b -->
