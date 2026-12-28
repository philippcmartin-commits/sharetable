# Wo ein Feld verwendet wird

Bevor du ein Feld änderst oder löschst, willst du vielleicht wissen, was daran hängt. **Abhängigkeiten zeigen** im Menü einer Spalte öffnet eine Liste neben der Tabelle. Die Dialoge **Feld ändern** und **Feld löschen** haben denselben Button.

## Die zwei Hälften

- **Verwendet von:** andere Felder, Ansichten und Formulare, die nach dem Feld filtern, sortieren oder gruppieren, Seiten von Interfaces, Automatisierungen mit jedem Schritt, Syncs, Erweiterungen und Zugriffsregeln. Eine Ansicht, die das Feld nur als Spalte zeigt, steht nicht in der Liste.
- **Verwendet:** woraus das Feld entsteht, zum Beispiel die Felder in seiner Formel oder das Feld in einer anderen Base, das ein Sync kopiert.

Jede Zeile sagt, was dort mit dem Feld geschieht, und ihr Name führt dorthin. Bei Seiten und Automatisierungen steht, ob es in der veröffentlichten Version, im Entwurf oder in beiden so ist.

Eine Zeile mit einem Pfeil davor lässt sich weiter aufklappen. So folgst du einem Feld Schritt für Schritt, auch in andere Tabellen. Führt ein Weg zurück zu einem Feld, das weiter oben schon steht, endet der Kreis dort.

Die Liste bleibt offen, wenn du in eine andere Ansicht gehst, und sie folgt dem, was andere ändern.

## Sicher und vielleicht

Ein Skript kann ein Feld in Anführungszeichen nennen, und dasselbe Wort kann dort etwas anderes bedeuten. Eine solche Automatisierung steht für sich, unter **Verwendet es vielleicht**. Alles andere ist sicher.

Programme außerhalb der App, die deine Base lesen, kann ShareTable hier nicht kennen. Darum sagt die Liste nie, dass nichts ein Feld verwendet, sondern nur, dass nichts es tut, was du sehen kannst.

## Wer was sieht

Wer ein Feld sieht, kann seine Liste öffnen und findet darin nur, was ohnehin zugänglich ist. Wer das Feld ändern darf, liest außerdem, dass etwas Unsichtbares es verwendet, aber nicht, was. Frag dann jemanden, der den Zugriff auf die Base verwaltet.

Löschst du ein Feld trotzdem, kommt es in den Papierkorb, und du kannst es eine Zeit lang wiederherstellen.

<!-- from 5ef700ee6cff -->
