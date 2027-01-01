# Buttons und Bedingungen

## Was ein Klick macht

Ein Button ist ein Feld einer Tabelle oder ein Teil einer Seite in einem Interface. In seinen Einstellungen sagt **Ein Klick**, was passiert:

- er startet eine Automatisierung, die mit **Wenn ein Button geklickt wird** beginnt, mit dem Datensatz des Buttons;
- er **öffnet eine Adresse**, die eine Formel für jeden Datensatz berechnet;
- er **öffnet eine Seite dieses Interfaces oder ein Formular**, wenn er auf einer Seite steht. Eine Seite für einen Datensatz öffnet sich mit dem Datensatz des Buttons;
- er **ändert den Datensatz**, **kopiert den Link des Datensatzes** oder **löscht den Datensatz**, auch das auf einer Seite.

**Eine für diesen Button anlegen** legt die Automatisierung an, ausgeschaltet. Ein Button auf einem Dashboard öffnet nur eine Seite oder eine Adresse.

Eine Formel für die Suche in einer Karte: `"https://maps.example/?q=" & ENCODE_URL_COMPONENT({Ort})`. Das Ergebnis muss mit `https://`, `http://`, `mailto:` oder `tel:` beginnen. Wo die Formel nichts ergibt, ist der Button grau.

Wer den Button sieht, kann seine Adresse lesen. Nenne dort also kein Feld, das diese Personen nicht kennen sollen. Buttons einer Seite tun beim Bauen nichts, und wer über einen Link kommt, bekommt keine.

## Buttons, die ändern oder löschen

**Ändert den Datensatz** trägt ein, was du wählst: einen Wert, den Zeitpunkt des Klicks, wer klickt, oder nichts. Das gilt auch für Felder, die Lesende auf der Seite sonst nicht ändern können.

So einen Button sieht nur, wer das mit der eigenen Rolle darf. Ein gelöschter Datensatz kommt in den Papierkorb.

**Fragt vorher nach** öffnet eine Frage, bevor etwas passiert. Beim Löschen kommt sie immer. Der Filter-Button legt fest, bei welchen Datensätzen ein Button da ist, und das gilt auch auf dem Server. Rückgängig nimmt keinen Klick zurück.

## Ein Feld nur zeigen, wenn

Im Fenster eines Datensatzes kann ein Feld von anderen abhängen: ein Grund zum Beispiel nur, wenn der Status „Abgesagt“ ist. Der Filter-Button neben einem Feld öffnet seine Bedingungen. In einer Base steht er unter **Felder** einer Ansicht und gilt für diese Ansicht. Auf einer Seite steht er in der Liste ihrer Felder.

Das betrifft nur die Anzeige und schützt nichts. Die Spalte in der Tabelle bleibt, und wer das Feld lesen darf, findet seinen Wert an anderer Stelle. Um ein Feld vor Personen zu verbergen, nimm eine Regel, siehe *Wer was darf*. Nur wer über einen Link kommt, bekommt den Wert gar nicht.

<!-- from 1be9cc45fe79 -->
