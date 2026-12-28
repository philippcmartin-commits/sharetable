# Skripte

Ein Schritt vom Typ **Skript ausführen** führt JavaScript aus. Die Namen sind die von Skripten für Tabellen: `base`, `input.config()`, `input.secret()`, `output.set()`, `console` und `fetch`. Der Code ist der Inhalt einer async-Funktion, `await` und `return` gehen also ganz oben. Die Zeitzone ist immer UTC, damit ein Skript auf jedem Computer dasselbe tut.

Ein Skript kann die Datensätze seiner Base lesen und ändern, bis zu 50 auf einmal, alle oder keinen. Es schreibt auf demselben Weg wie alle anderen: Das löst Automatisierungen aus und steht im Verlauf. Es kann Dateien der Base lesen und Adressen im Internet abrufen — 50 pro Lauf, je 30 Sekunden, mit Grenzen für das, was hinausgeht und hereinkommt. Dieser Computer und das lokale Netzwerk sind gesperrt; eine Ausnahme kann nur machen, wer die Einstellungen der Installation verwaltet.

Geheimnisse gehören zu einer Base: Passwörter und Schlüssel für ihre Skripte, verschlüsselt, nie wieder angezeigt, mindestens 8 Zeichen lang. In der Konsole, in Fehlern und in gespeicherten Ergebnissen steht statt eines Geheimnisses sein Name.

Wer ein Geheimnis erstellt, entscheidet, wer es verwenden darf: niemand sonst, gewählte Personen und Gruppen, oder alle, die in der Base Skripte schreiben dürfen. Verwenden heißt nie sehen. Nur wer die Geheimnisse eines Skripts verwenden darf, kann es ändern, testen oder die Änderung veröffentlichen.

Wird ein Geheimnis mit weniger Personen geteilt, laufen Automatisierungen weiter. „Geheimnisse für Skripte“ über der Liste der Automatisierungen zeigt sie, und **Verwendung beenden** macht Schluss damit. Darf ein Skript ein Geheimnis noch nicht verwenden, zum Beispiel nach dem Import einer Base, muss jemand den Code ansehen und **Erlauben** wählen.

Ein Skript wird nach 180 Sekunden und bei 512 MB beendet; beides steht in den Einstellungen der Installation. Nach einem Absturz läuft ein Skript nie von selbst noch einmal.

## Wer sie schreiben sollte

Skripte zu schreiben ist ein eigenes Recht, am Anfang nur bei Personen mit Vollzugriff auf eine Base. Wer es hat, kann **jeden** Datensatz der Base lesen und ändern, auch was Regeln verbergen, und alles Gelesene irgendwohin ins Internet schicken.

Weder die Grenzen noch der eigene Prozess, in dem das Skript läuft, sind eine Garantie gegen böse Absichten: Sie schützen den Computer, nicht die Base. Gib dieses Recht also nur Personen, denen du vertraust.

<!-- from d12bb9cff062 -->
