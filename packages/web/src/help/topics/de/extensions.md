# Erweiterungen

Eine Erweiterung ist eine eigene Oberfläche, die jemand in deiner Organisation geschrieben hat: ein Kalender, ein Board, ein Rechner. Sie steht als Seite in einem Interface oder neben den Tabellen einer Base.

## Eine hinzufügen

In einem Interface wählst du **Erweiterung** für eine neue Seite. In einer Base klickst du in der Liste links auf **Erweiterung hinzufügen**. Dann sagst du, welche Tabelle und welche Felder sie bekommt und was sie ändern darf. Von allem anderen erfährt sie nichts, und sie kann nie mehr als die Person, die sie ansieht.

Jeder Platz behält seine Version, bis du eine neue nimmst; was neu ist, steht vorher da. **Immer die neueste** nimmt jede neue Version ungelesen, du vertraust damit also allen, die sie schreiben.

## Eine schreiben

**Erweiterungen** im Menü eines Arbeitsbereichs führt zum Editor. Fang mit einem Beispiel an, oder lass eine KI sie schreiben: **KI fragen** kopiert alles, was die KI wissen muss, aber nie einen Datensatz, und **Antwort einsetzen** übernimmt die Dateien. Die Vorschau zeigt sie mit einer deiner Tabellen und liest nur, bis du **Darf Datensätze ändern** einschaltest. Diese Datensätze sind echt.

**Beispiel: Dashboard für Kunden** ist für Leute von außen; lies zuerst die Anleitung, `docs/guides/client-dashboard.md`, auf Englisch.

Einen Entwurf sieht niemand sonst. **Veröffentlichen** erstellt eine Version, die sich nie mehr ändert.

## Wer sie schreiben sollte

Erweiterungen zu schreiben ist ein eigenes Recht für einen ganzen Arbeitsbereich, am Anfang nur bei Personen mit Vollzugriff darauf. Der Code läuft mit den Rechten der Person, die ihn öffnet, auch mit Vollzugriff. Er ist vom Netzwerk und vom Rest der App getrennt, aber keine Trennung ist perfekt, und ältere Browser lassen mehr durch. Gib dieses Recht also nur Personen, denen du vertraust, und lies, was eine KI geschrieben hat, bevor du es veröffentlichst.

In einer Base sorgt die App in deinem Browser dafür, dass eine Erweiterung nur bekommt, was gewählt wurde. Auf einer Seite eines Interfaces sorgt auch der Server dafür. Für heikle Daten nimm eine Seite.

## Wenn eine hängt

Eine Erweiterung, die nicht mehr antwortet, wird beendet, und nach ein paar Sekunden kannst du sie neu starten. Mehrere Erweiterungen können sich ein Programm des Browsers teilen, eine hängende kann also auch die anderen blockieren. Manche Browser führen Erweiterungen zusammen mit der App aus; dort friert der ganze Tab ein. Schließ ihn und öffne die Seite noch einmal: ShareTable fragt dann, bevor es die Erweiterung zeigt.

<!-- from 667fac6dc5e0 -->
