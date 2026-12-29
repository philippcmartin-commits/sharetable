# Buttons und Bedingungen

## Was ein Klick macht

Ein Button ist ein Feld einer Tabelle oder ein Teil einer Seite in einem Interface. In seinen Einstellungen sagt **Ein Klick**, was passiert:

- er startet eine Automatisierung, die mit **Wenn ein Button geklickt wird** beginnt, mit dem Datensatz des Buttons;
- er **öffnet eine Adresse**, die eine Formel für jeden Datensatz berechnet;
- er **öffnet eine Seite dieses Interfaces**, wenn er auf einer Seite steht. Eine Seite für einen Datensatz öffnet sich mit dem Datensatz des Buttons.

Eine Formel für die Suche in einer Karte: `"https://maps.example/?q=" & ENCODE_URL_COMPONENT({Ort})`. Die Funktion macht Leerzeichen und andere Zeichen passend für eine Adresse. Das Ergebnis muss mit `https://`, `http://`, `mailto:` oder `tel:` beginnen, und in einer Webadresse darf vor dem Server kein Name mit @ stehen. Wo die Formel nichts ergibt, ist der Button grau.

Wer den Button sieht, kann seine Adresse lesen, mit allem, was die Formel hineinschreibt. Nenne dort also kein Feld, das diese Personen nicht kennen sollen. Buttons einer Seite tun beim Bauen nichts, und wer über einen Link kommt, bekommt keine.

## Ein Feld nur zeigen, wenn

Im Fenster eines Datensatzes kann ein Feld von anderen abhängen: ein Grund zum Beispiel nur, wenn der Status „Abgesagt“ ist. Der Filter-Button neben einem Feld öffnet seine Bedingungen. In einer Base steht er unter **Felder** einer Ansicht und gilt für diese Ansicht. Auf einer Seite steht er in der Liste ihrer Felder.

Das Fenster folgt sofort, während jemand schreibt. Ein Feld, in dem gerade jemand ist, bleibt, bis die Person es verlässt.

Das betrifft nur die Anzeige und schützt nichts. Die Spalte in der Tabelle bleibt, und wer das Feld lesen darf, findet seinen Wert an anderer Stelle. Um ein Feld vor Personen zu verbergen, nimm eine Regel, siehe *Wer was darf*. Nur wer über einen Link kommt, bekommt den Wert gar nicht.

<!-- from 0b9ca3101391 -->
