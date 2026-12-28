# Syncs zwischen Bases

Ein Sync hält eine Kopie einer Tabelle in einer anderen Base und bringt sie von selbst auf den neuesten Stand. Die Tabelle, aus der sie stammt, ist die **Quelle**, die neue Tabelle ist die **Kopie**.

## Einen Sync erstellen

Öffne die Base, die die Kopie bekommen soll. Wähle **Neue Tabelle** und dann **Aus einer anderen Base synchronisieren**. Der letzte Schritt sagt, wer sie sehen kann. Du musst in beiden Bases den Zugriff verwalten, denn in der Kopie sehen vielleicht Personen einen Teil der Quelle, die sie selbst nicht öffnen können.

- **Felder:** Nur die, die du auswählst, kommen mit, auch später. Ergebnisse kommen als einfache Werte. Für jede Tabelle, zu der eine gewählte Verknüpfung führt, entscheidest du, ob sie auch mitkommt, siehe *Verknüpfungen in einer synchronisierten Tabelle*.
- **Datensätze:** alle, oder nur die, die Bedingungen erfüllen. Ein Datensatz, der nicht mehr passt, verlässt die Kopie und ist wieder da, sobald er wieder passt.
- **Eine Richtung:** In der Kopie lassen sich diese Felder nur lesen.
- **Beide Richtungen:** Was in der Kopie geändert wird, ändert auch die Quelle. Du kannst auch neue Datensätze, gelöschte Datensätze und neue Optionen zurückgehen lassen. Ändern beide Seiten dasselbe Feld gleichzeitig, gewinnt die Quelle, und der andere Wert bleibt im Verlauf des Datensatzes. Ebenso eine Änderung, die nicht mehr passt, weil das Feld einen anderen Typ bekommen hat.

Felder, die du der Kopie selbst hinzufügst, gehen nie zurück.

## In der Kopie

Ein Zeichen an der Tabelle und neben jedem Feld, das von dort kommt, sagt, ob es sich hier ändern lässt. Der Button **Synchronisiert** über den Datensätzen erklärt dasselbe in Worten. Im Verlauf steht bei solchen Änderungen „über den Sync“.

## Danach

**Syncs** in der Liste einer Base zeigt alle und was geschehen ist. Dort kannst du einen Sync ändern, pausieren, alle Datensätze vergleichen oder ihn beenden. Die Kopie bleibt dann als gewöhnliche Tabelle.

Ein Sync arbeitet mit den Rechten der Person, die ihn erstellt hat. Verliert sie eines davon, oder gibt es die Quelle oder ein Feld der Bedingungen nicht mehr, pausiert er, und nichts wird gelöscht. Eine Zeile über der Kopie sagt es, und wer den Zugriff verwaltet, erfährt es in den Benachrichtigungen. Jemand anderes mit denselben Rechten kann ihn übernehmen; Syncs, deren Tabellen verknüpft sind, gehen zusammen.

<!-- from a2499513bea5 -->
