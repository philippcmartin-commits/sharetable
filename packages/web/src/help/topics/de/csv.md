# CSV-Dateien importieren

Neben den Tabellen einer Base bietet das Plus **Aus einer CSV-Datei**. Dieser Import erstellt eine neue Tabelle. Um einer vorhandenen Tabelle Datensätze hinzuzufügen, nimm **CSV-Datei importieren** in ihrem Menü und sag, welches Feld welche Spalte bekommt.

Der Dialog zeigt die Datei, das Trennzeichen (es wird aus den ersten Zeilen erkannt: Komma, Semikolon, Tabulator oder senkrechter Strich) und ob die erste Zeile die Namen enthält. Für jede Spalte legst du Namen und Typ fest; der Typ wird aus allen Werten vorgeschlagen. Ziffern in Gruppen wie 192.168.100.200 bleiben Text, wenn nichts zeigt, dass es Beträge sind. Verraten die Werte nicht, ob der Tag oder der Monat vorn steht, kannst du wählen. Ist unklar, ob 52.520 etwas mehr als 52 oder 52 Tausend ist, musst du es zuerst sagen.

Eine Excel-Datei ist keine CSV-Datei: Wähle in Excel „Speichern unter“ und den Typ „CSV UTF-8“, für jedes Blatt einmal.

Die Vorschau zeigt die ersten 20 Zeilen, wie der Server sie lesen wird, und markiert Werte, die nicht zu ihrer Spalte passen. Fehlt in der Datei ein Anführungszeichen oder sind Zeichen nicht lesbar, steht das darüber.

**Importieren** arbeitet in Portionen, mit einem Fortschrittsbalken und **Stoppen**. Zeilen, die der Server ablehnt, sind nicht verloren: Am Ende steht ein Bericht, warum jede fehlt, und du kannst sie als CSV herunterladen. Dort steht auch, welche Werte nicht genau wie in der Datei sind, etwa sehr lange Zahlen.

Ein Import lässt sich nicht in einem Schritt rückgängig machen. Wer Snapshots der Base machen darf, bekommt vor einem Import in eine vorhandene Tabelle einen angeboten. Siehe *Snapshots und Sicherungen*.

<!-- from e5927509be8d -->
