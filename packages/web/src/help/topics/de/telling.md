# Nachrichten aus Automatisierungen

Zwei Schritte einer Automatisierung teilen Personen etwas mit. Sie stehen in der Liste der Schritte, und ihre Texte können Werte aus den Schritten davor übernehmen.

## Personen benachrichtigen

**Personen benachrichtigen** schreibt eine Nachricht in die Benachrichtigungen von Personen, die diese Base öffnen können, mit einem Link zum Datensatz. Du wählst Personen und Gruppen nach Namen oder nimmst sie aus einem Personenfeld. Jede Person liest nur die Werte, die sie sehen darf; aus den anderen wird „…“. Wer Benachrichtigungen ausgeschaltet hat, bekommt nichts.

## E-Mail senden

**E-Mail senden** geht an jede Adresse, sobald ein Admin einen Mailserver eingetragen hat. Zwischen mehreren Adressen steht ein Komma; ein Wert aus einem Datensatz gilt immer als genau eine Adresse. Im Text funktionieren fette Wörter, Listen und Links wie in Kommentaren, und Werte bleiben, wie sie sind. Die E-Mail kommt immer von der Adresse der Installation, mit dem Namen der Automatisierung, und alle, die sie bekommen, sehen die anderen.

Eine E-Mail verlässt die Installation, deshalb braucht dieser Schritt ein eigenes Recht, **E-Mails senden**. Ohne dieses Recht kannst du einen solchen Schritt lesen, aber nicht ändern, und keine Automatisierung mit ihm veröffentlichen.

## Ausprobieren und Grenzen

Ein Test zeigt die E-Mail und verschickt nichts. **An mich senden** schickt sie an deine eigene Adresse. Der Verlauf sagt, wer eine E-Mail bekommen hat und ob sie beim Mailserver angekommen ist.

Ein Admin legt fest, an wie viele Personen eine E-Mail gehen darf, wie viele E-Mails eine Automatisierung in einer Stunde verschicken darf und wie viele die ganze Installation an einem Tag. Darüber hinaus wird nichts verschickt, und der Lauf schlägt fehl und sagt das. Eine Automatisierung, die an eine Adresse aus einem Formular mit Link schreibt, lässt Fremde E-Mails an jede Adresse auslösen, die sie eintragen. Auf sie alle zusammen entfällt höchstens die Hälfte der E-Mails, die an einem Tag erlaubt sind, damit die übrigen Automatisierungen ihre noch senden können.

<!-- from 380bd57414f4 -->
