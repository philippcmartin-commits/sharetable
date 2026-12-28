# Verknüpfungen in einer synchronisierten Tabelle

Eine Verknüpfung bleibt nur dann eine echte, wenn auch die Tabelle synchronisiert wird, zu der sie führt, zwischen denselben beiden Bases und von derselben Person. Sonst hat die Kopie nur die Namen der verknüpften Datensätze, als Text.

## Wenn du den Sync erstellst

Bei jeder Tabelle, zu der eine gewählte Verknüpfung führt, wirst du gefragt, ob sie mitkommt. Wenn ja, wählst du ihre Felder, ihre Datensätze und ihre Richtung wie bei der ersten Tabelle, und sie wird eine zweite Tabelle in deiner Base. Es kommt nichts mit, was du nicht gewählt hast.

Geht die Verknüpfung zurück, lässt sie sich in der Kopie ändern. Gehen auch neue Datensätze der verknüpften Tabelle zurück, kann man beim Verknüpfen gleich einen erstellen: Er entsteht in der Quelle.

## Wenn du nur die Namen hast

Öffne das Menü des Felds. Die Seite **Syncs** bietet dieselben zwei Wege an.

- **Zu einer echten Verknüpfung machen** nimmt die verknüpfte Tabelle jetzt mit. Das Feld bleibt dasselbe, Ansichten und Automatisierungen behalten es also. Bevor etwas geschieht, siehst du, was sich ändert und wer was sehen kann.
- **Diese Namen mit einer Tabelle hier verknüpfen** erstellt ein zweites Feld: eine Verknüpfung zu einer Tabelle deiner eigenen Base, die auch neu sein kann. Sie ändert die andere Base nie.

## Wie eine Verknüpfung Namen folgt

Jeder Name wird mit dem Datensatz verknüpft, dessen erstes Feld genau so lautet. Wenn du willst, werden fehlende Datensätze erstellt. Ändern sich die Namen in der anderen Base, folgt die Verknüpfung.

- Verknüpfungen, die du hinzufügst, bleiben. Die, die du entfernst, kommen nicht wieder.
- Haben mehrere Datensätze denselben Namen, wird er nicht verknüpft.
- Ein Datensatz, den der Sync erstellt hat, bekommt den neuen Namen, wenn er sich in der Quelle ändert. Deine eigenen Datensätze behalten ihren.
- Ein Datensatz, den du löschst, wird nicht noch einmal erstellt.

Wer diese Tabelle öffnen kann, sieht die Namen darin. Mit **Den Namen nicht mehr folgen** wird das Feld eine gewöhnliche Verknüpfung und behält alles, was es hat.

## Eigene Verknüpfungen

**Verknüpfung zu einer anderen Tabelle hinzufügen** steht im Menü jedes Felds der Kopie. So eine Verknüpfung gehört zu deiner Base, und du kannst sie in Lookups und Rollups verwenden.

<!-- from 0993c950fe8a -->
