# Eine Base importieren und exportieren

**Base hierher importieren** steht auf der Seite mit den Arbeitsbereichen, wenn du dort Bases erstellen darfst. Dabei entsteht immer eine neue Base, und nichts Vorhandenes ändert sich. Zuerst siehst du, was mitkommt und was nicht, und niemand sieht die neue Base, bevor sie vollständig ist. Du kannst die Seite verlassen, während der Import läuft.

Danach sagt ein Bericht, was anders ist oder fehlt, und vergleicht neu berechnete Ergebnisse. Er zählt auch Tabellen, Felder, Datensätze, Dateien und Verknüpfungen auf beiden Seiten. Sieh ihn dir an, und auch ein paar Datensätze, bevor du dich auf die neue Base verlässt.

## Woher eine Base kommen kann

- **Airtable:** mit einem Token, das du dort erstellst. Die Seite sagt, wie, und welche Rechte es braucht. Kommentare dauern lange und lassen sich weglassen. Automatisierungen kommen ausgeschaltet an; Interfaces und Formulare bleiben zurück.
- **Baserow:** mit deiner Anmeldung dort oder mit einem Datenbank-Token, das weniger liest. Ein Server im eigenen Netzwerk muss einmal in den Einstellungen erlaubt werden.
- **CSV-Dateien:** bis zu 50 auf einmal, aus jeder wird eine Tabelle. Die vermuteten Typen kannst du vor dem Start korrigieren. Bei Tagen wie 01/02/2026 und Zahlen wie 52.520 wirst du gefragt, wenn die Datei nicht verrät, was sie bedeuten. Enthält eine Spalte die Namen von Datensätzen in einer anderen Datei, wird eine Verknüpfung angeboten.
- **ZIP-Datei von ShareTable:** eine ganze Base aus dieser oder einer anderen Installation.

Ein Token oder Passwort bleibt im Arbeitsspeicher, solange der Import läuft, und wird nie gespeichert. Lösche das Token danach im anderen Programm.

Aus Personen in den Datensätzen werden die Konten hier mit derselben E-Mail-Adresse. Zugriff bekommt dadurch niemand. Alle anderen kommen als Namen mit. Bei übernommenen Kommentaren steht, wer sie importiert hat, denn nur die Datei weiß, wer sie geschrieben hat.

## Eine Base als Datei

**Als ZIP-Datei herunterladen** im Menü einer Base braucht die Rechte, ihren Zugriff zu verwalten und zu exportieren. Du wählst, ob die angehängten Dateien mitkommen. Wer die Datei hat, kann alles darin lesen, egal, was diese Person hier sehen darf. Geheimnisse von Skripten, Links zu Formularen, Rollen und Token sind nicht darin.

Sie ist keine Sicherung der Installation. Siehe *Snapshots und Sicherungen*.

<!-- from c6a6b7dbdcfd -->
