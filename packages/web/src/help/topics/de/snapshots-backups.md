# Snapshots und Sicherungen

Ein **Snapshot** ist eine einzelne Base, wie sie in einem Moment war: Tabellen, Datensätze, Ansichten, Automatisierungen, Skripte und Interfaces. Eine **Sicherung** ist die ganze Installation, für den Tag, an dem das Laufwerk kaputtgeht. Keins von beiden ersetzt das andere.

## Snapshots

Die Seite **Snapshots** einer Base listet sie auf. **Snapshot machen** fragt nach einem Namen und hält die Base fest, wie sie jetzt ist. Einer wird auch automatisch erstellt, bevor eine Tabelle endgültig gelöscht wird, und einmal am Tag, wenn sich etwas geändert hat; wie viele davon bleiben, legt ein Admin fest (**Snapshots pro Base**). Von Personen gemachte bleiben, bis sie jemand löscht.

**Wiederherstellen** fragt nach dem Namen einer neuen Base und stellt sie neben die alte: Überschrieben wird nie etwas. Automatisierungen kommen ausgeschaltet an. Kommentare, Verlauf, Geheimnisse von Skripten, Links zu Formularen und persönliche Ansichten kommen nicht mit; der Dialog sagt es. Vollzugriff auf die neue Base bekommt die Person, die sie wiederhergestellt hat. Andere können sie nur mit einer Rolle im Arbeitsbereich öffnen und dort nicht mehr tun als in der alten. **Löschen** entfernt einen Snapshot endgültig.

## Sicherungen

**Sicherungen**, in den Einstellungen der Installation, kopiert einmal am Tag alles: Bases, Dateien, Personen und Einstellungen. Die Kopien gehen in Ordner, die du auswählst, auch auf ein zweites Laufwerk oder einen Stick. **Ordner wählen …** zeigt die Laufwerke des Computers, auf dem Toastable läuft, und dort kannst du auch einen neuen Ordner anlegen. Eine Kopie zählt erst, wenn sie geöffnet und geprüft wurde; nach drei Tagen ohne gute Kopie warnt die Seite.

Mit einem Passwort ist jede Kopie verschlüsselt. Das Passwort ist nirgends gespeichert, also schreib es woanders auf: Ohne es kann niemand eine Kopie öffnen. Ohne Passwort kann alles lesen, wer an den Ordner kommt, und die Geheimnisse der Installation fehlen in der Kopie, müssen nach dem Wiederherstellen also neu eingegeben werden. **Jetzt sichern** macht sofort eine Kopie. **Aufbewahrung in Tagen** und die Uhrzeit stehen auf derselben Seite. Ist der Computer dann aus, entsteht die Kopie, sobald er wieder an ist.

Zurückgeholt wird eine Sicherung an dem Computer, auf dem Toastable läuft, mit dem Befehl `restore --from` und dem Ordner, nie im Browser. Was vorher da war, bleibt daneben. Alle müssen sich neu anmelden, und nichts startet von selbst, bis jemand sagt, dass es mit dieser Kopie weitergeht. Probiere es einmal auf einem anderen Computer aus, damit du weißt, dass es klappt.

<!-- from 8304adab82b7 -->
