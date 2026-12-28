# Verknüpfte Datensätze

Ein Feld vom Typ **Verknüpfung zu Datensätzen** verbindet jeden Datensatz einer Tabelle mit Datensätzen einer anderen oder derselben Tabelle. Eine Zelle verknüpfst du mit **Beliebig vielen Datensätzen** oder mit **Höchstens einem Datensatz**. In der Zelle suchst du in der anderen Tabelle nach dem Namen und fügst hinzu, was du findest; ein Klick nimmt einen verknüpften Datensatz wieder aus der Zelle, gelöscht wird er dabei nie.

Gibt es den Datensatz noch nicht, schreib seinen Namen und wähle die letzte Zeile der Liste: Er wird in der anderen Tabelle erstellt und gleich verknüpft, und **Rückgängig** nimmt beides zurück. Dafür brauchst du dort das Recht, Datensätze zu erstellen, und das erste Feld der Tabelle muss eines für Text sein. In der Liste einer Auswahl erstellst du genauso eine neue Option, wenn du das Feld ändern darfst.

Beim Erstellen der Verknüpfung kannst du auch der anderen Tabelle ein Feld geben: Es zeigt dieselben Verknüpfungen von der anderen Seite. Dort sieht man, welche deiner Datensätze mit den eigenen verknüpft sind.

Drei weitere Felder lesen, was hinter einer Verknüpfung steht:

- **Lookup** zeigt ein Feld der verknüpften Datensätze. Es sieht aus wie das Feld, aus dem es liest: ein Datum wie ein Datum, eine Auswahl wie eine Auswahl.
- **Rollup** berechnet etwas über die verknüpften Datensätze, geschrieben als Formel über `values`, zum Beispiel `SUM(values)` oder `MAX(values)`.
- **Anzahl** zählt die verknüpften Datensätze.

Eine Webadresse, die ein Lookup oder eine Formel zeigt, ist ein Link, wenn sie der ganze Text ist und mit `https:`, `http:` oder `mailto:` beginnt.

Alle drei berechnet der Server; du kannst nichts hineinschreiben. Ist eine Verknüpfung leer, sind auch sie leer.

In einem Filter fragt eine Bedingung zu einer Verknüpfung, welche Datensätze verknüpft sind; bei einem Lookup geht es um seine Einträge, und ein Datensatz zählt, wenn mindestens einer davon passt.

Mit verknüpften Datensätzen baust du eine echte Struktur: eine Tabelle mit Kunden, eine mit Rechnungen, und jede Rechnung ist mit ihrem Kunden verknüpft.

<!-- from 7b3985e1aa0f -->
