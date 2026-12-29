# Formulare

Ein Formular ist eine Ansicht einer Tabelle vom Typ **Formular**. Jede Antwort wird ein Feld eines neuen Datensatzes. Wer zur Base gehört, füllt es in der App aus; es kann auch eine Seite eines Interfaces sein, und mit einem Link kann es jede Person öffnen.

## Bauen

Ein Formular hat drei Modi: **Bauen**, **Ansehen** und **Ausfüllen**. Unter **Bauen** ordnest du die Fragen, schreibst die Texte dazwischen und legst fest, was ausgefüllt werden muss. Eine Frage lässt sich mit Bedingungen zeigen oder verbergen. Eine Bedingung kann aber nur Antworten verwenden, die davor gegeben wurden.

Eine Frage beginnt mit dem, was unter **Vorgeschlagene Antwort** steht, sonst mit dem Standardwert des Feldes. Auch Felder, die nicht im Formular stehen, bekommen ihren Standardwert.

Felder, die beim Bauen ohne Frage ausgefüllt wurden, schreibt der Server. Wer über einen Link ausfüllt, erfährt nie, dass es sie gibt.

Bei einer Frage nach verknüpften Datensätzen steht: **Welche Datensätze dürfen gewählt werden?** Ohne Antwort fehlt sie über einen Link und auf Seiten. **Neben dem Namen gezeigt** fügt ein Feld hinzu, das gleichnamige Datensätze unterscheidet, und alle, die ausfüllen, können es lesen.

## Der Link

Der Button **Links** öffnet **Links zu diesem Formular**. **Neuer Link** erstellt eine Adresse, die ohne Konto funktioniert. Wer sie hat, sieht die Fragen, die Optionen darin und ein „Danke“, und sonst nichts von der Base: keine Namen von Personen, keinen Namen der Tabelle oder der Base, keine Zahlen. Personenfelder werden über einen Link nie abgefragt.

Ein Link zeigt das Formular so, wie es beim Veröffentlichen war. Nach Änderungen steht das dort, und **Noch einmal veröffentlichen** bringt die neue Version zu allen, unter derselben Adresse. Ein Link hat einen Namen, lässt sich aus- und wieder einschalten und bekommt mit **Ende und Zahl der Antworten** ein Ende und eine Höchstzahl. **Löschen** beendet die Adresse für immer; die Antworten, die schon da sind, bleiben in der Tabelle.

Gegen Bots gibt es Grenzen pro Adresse und pro Link, ein Feld, das kein Mensch sieht, und eine Mindestzeit zwischen Öffnen und Abschicken. Eine Datei, die jemand hinzufügt, aber nie abschickt, wird nach einem Tag gelöscht. Wenn Antworten eine Automatisierung starten, die eine E-Mail an eine Adresse aus dem Formular sendet, bestimmen Fremde, wer sie bekommt: Formuliere sie deshalb so, dass sie niemandem schadet, der nie darum gebeten hat.

<!-- from 705f00bcfd8f -->
