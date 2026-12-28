# Formeln

Ein Feld vom Typ **Formel** berechnet seinen Wert aus den anderen Feldern des Datensatzes. Du schreibst sie einmal, und sie gilt für jeden Datensatz, auch für die, die später entstehen.

Felder stehen in geschweiften Klammern: `{Price} * 1.19`. Text steht in Anführungszeichen: `IF({Paid}, "done", "open")`.

Die Liste aller Funktionen steht in der App, im Editor unter der Formel: ein Suchfeld, **Feld oder Funktion suchen**, und darunter jede Funktion in Gruppen — **Bedingungen**, **Zahlen**, **Text**, **Datum und Uhrzeit**, **Listen**, **Der Datensatz**. Bei jeder steht, was sie tut, mit einem Beispiel. Klick auf eine, um sie einzusetzen, oder schreib sie selbst. Einige davon:

- `IF(condition, then, else)` und `SWITCH(value, pattern, result, ..., default)`
- `SUM`, `AVERAGE`, `MIN`, `MAX`, `ROUND`
- `CONCATENATE`, `LEFT`, `TRIM`, `SUBSTITUTE`
- `DATEADD`, `DATETIME_DIFF`, `TODAY`, `WORKDAY`

Beim Speichern prüft der Server die Formel. Stimmt etwas nicht, sagt die Meldung, was, und die falsche Stelle ist im Text markiert.

Ein **Rollup** ist eine Formel über die Datensätze hinter einer Verknüpfung; ihre Werte heißen dort `values`, zum Beispiel `SUM(values)`. Siehe *Verknüpfte Datensätze*.

Tage und Uhrzeiten gelten in der Zeitzone der Base, die im Menü der Base unter **Name und Zeitzone** steht. Unter der Formel kannst du auch festlegen, wie das Ergebnis aussieht: als Zahl, Text, Tag oder Uhrzeit.

Das Ergebnis einer Formel lässt sich nicht überschreiben. Bevor du ein Feld löschst, sagt die App, was es verwendet: Felder mit Formeln und Lookups, Ansichten, Automatisierungen.

<!-- from 37526d34b7ac -->
