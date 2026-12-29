# Felder

Ein Feld ist eine Spalte einer Tabelle: eine Angabe zu jedem Datensatz. Neue Felder erstellst du am Kopf einer Spalte (**Links einfügen**, **Rechts einfügen**) oder mit **Neues Feld** im Menü der Tabelle.

Die Typen:

- Text und Zahlen: **Text**, **Langer Text**, **Zahl**, **Währung**, **Prozent**, **Dauer**, **Bewertung**, **Checkbox**.
- Auswahl: **Einfachauswahl**, **Mehrfachauswahl**.
- Zeitpunkte: **Datum**, **Datum und Uhrzeit**. Siehe *Zeitzonen*.
- Personen: **Person**, **Personen**.
- Dateien und Adressen: **Dateien**, **Webadresse**, **E-Mail**, **Telefon**.
- Zu anderen Tabellen: **Verknüpfung zu Datensätzen**, **Lookup**, **Rollup**, **Anzahl**. Siehe *Verknüpfte Datensätze*.
- Berechnet: **Formel**, **Automatische Nummer**, **Button**, **Erstellt am**, **Geändert am**, **Erstellt von**, **Geändert von**.

In ein berechnetes Feld kannst du nichts schreiben: Den Wert berechnet der Server, aus dem Datensatz oder aus anderen Feldern.

## Ein Feld ändern

**Feld ändern** öffnet die Einstellungen eines Feldes: Name, Beschreibung, Typ und was zum Typ gehört, zum Beispiel die Optionen einer Auswahl oder die Nachkommastellen einer Zahl.

Ein anderer Typ kann Zellen leeren. Der Server lehnt eine Änderung ab, die Werte wegnähme, und die App zeigt dir zuerst, was verloren ginge. Wer Snapshots der Base machen darf, kann gleich dort einen machen. Ohne dein Ja geht nichts verloren.

## Standardwert

Unter **Standardwert** legst du fest, was ein neuer Datensatz am Anfang in diesem Feld hat: einen Text, eine Zahl, eine Option, **Der Tag, an dem der Datensatz erstellt wird**, **Wer den Datensatz erstellt**. Verknüpfungen, Dateien und berechnete Felder haben keinen. Datensätze, die es schon gibt, bleiben, wie sie sind.

Er gilt überall, wo ein Datensatz entsteht: in der App, durch ein Formular, eine Automatisierung, ein Skript oder ein Programm. Was für den neuen Datensatz gewählt ist, geht vor, zum Beispiel der Stapel eines Boards oder der Filter der Ansicht. Eine Zelle, die absichtlich leer blieb, bleibt leer.

Der Wert wird auch bei Personen eingetragen, die das Feld nicht sehen können. Sie erfahren nichts davon. Ändert sich der Typ oder fällt eine Option weg, wird ein Wert, der nicht mehr passt, verworfen, und das liest du vor dem Speichern.

## Mehr

Im Menü einer Spalte stehen auch **Beschreibung ändern**, **Mit Werten duplizieren** und ohne (siehe *Tabellen und Felder kopieren*), **Ausblenden** und **Feld löschen**. Das erste Feld einer Tabelle gibt den Datensätzen ihren Namen; es steht immer vorn und lässt sich weder löschen noch ausblenden.

<!-- from ebaf4056fb73 -->
