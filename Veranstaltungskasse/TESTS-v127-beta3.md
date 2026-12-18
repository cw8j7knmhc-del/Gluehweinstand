# Veranstaltungskasse V1.2.7 und V1.3.0 Beta 3

Stand 18. Dezember 2026. Die Hauptkassa bleibt lokal. Die Cloud-Funktionen betreffen nur die gesonderte Beta.

## Hauptkassa aktualisieren

Vor dem Wechsel alle offenen und geparkten Bestellungen sowie Korrekturen beenden. Im selben Browserprofil eine Sicherung erstellen. Unter **Einstellungen → Systemdiagnose / Startcheck → Nach Update suchen** das Update installieren und V1.2.7 im Kopfbereich prüfen. Die bisherige V1.2.6 bleibt in der Versionsverwaltung verfügbar. Die ältere Version enthält die früheren Fehler. Keine Browserdaten löschen.

## Nachtests an der Kassa

Für Tests ein eigenes Browserprofil und die Produktvorlage verwenden.

| Fall | Erwartetes Ergebnis |
| --- | --- |
| Bier, 20 € bar, letzte Position mit Minus entfernen, Hot Dog wählen | Barfeld leer, Abschluss gesperrt. Dasselbe nach Neuladen und beim Entfernen per Papierkorb, bei Aktionen und beim letzten Pfandschritt. |
| Glühwein zu 9 € buchen und zur Korrektur öffnen, Bier hinzufügen | Statistik und beide CSV-Exporte enthalten bis zur Bestätigung den Glühwein zu 9 €. |
| Kassa während der Korrektur neu öffnen | Datum, Zeit und Originalbetrag werden angezeigt. Fortsetzen und Speichern ersetzt den Verkauf unter seiner bisherigen ID. Abbrechen behält die ursprüngliche Reihenfolge und den Betrag. |
| Hauptkassa mit einer Beta-Sicherung prüfen | Neue Beta-Dateien und ältere erkennbar als Beta bezeichnete Sicherungen werden vor der Wiederherstellung gesperrt. Der Bestand bleibt unverändert. |
| Bestehende Sicherung der Hauptkassa laden | Neue Produktionssicherungen tragen eine Herkunftsangabe. Alte Dateien ohne Herkunft verlangen zusätzlich die Eingabe HAUPTKASSA. Vorher Gerät und Herkunft prüfen. Frühere Versionen benutzten bei umbenannten Geräten und Dateien unter Umständen identische Formate. |

Die lokalen Chromium-Tests umfassten die vier Hauptansichten und die Handy-Beta. Bei 400 simulierten Buchungen mit allen 25 Produkten stimmten Einzelbeträge und CSV-Summen. Auch der Offline-Wechsel zwischen V1.2.7 und V1.2.6 wurde mit Testverkäufen geprüft. Der Test ersetzt keine Funktionsprobe in Safari auf dem verwendeten iPad.

## Beta 3 und Cloudflare

Die Veröffentlichung über GitHub Pages aktualisiert die Webseiten. Der separat betriebene Cloudflare Worker benötigt die neue Fassung von [worker-v4-delta.js](cloud-v130/worker-v4-delta.js). Vor dem Austausch die bisherige Fassung sichern. DB-Bindung und Secrets erhalten. Ein bereits eingerichtetes Beta-2-Schema wird weiterverwendet. Bei erstmaliger Einrichtung gelten die [Einrichtungsschritte der Beta 2](cloud-v130/BETA2.md). Die neue Antwort von GET /health enthält guardedClose und inventoryProof mit dem Wert 1. Bei einem älteren Worker sperrt die neue Live-Auswertung Veranstaltungsstart und Abschluss. Alte Dashboard-Tabs schließen und die neue Beta online laden.

- Eine neue Buchung oder Korrektur wird vor der nachgelagerten Bestandsprüfung übertragen. Die Kassa vergleicht den vollständigen Buchungsinhalt einschließlich Korrekturen per SHA-256 mit der Serverrevision. Bei fehlender Prüfsumme, fehlender Browserunterstützung oder abweichendem Inhalt liest sie den Einzelvorgang. Eine übereinstimmende ID allein reicht nicht aus.
- Beim Abschluss prüft der Server für jede Bestellung beide Ausgabestationen. Änderungen nach einer vorherigen Fertigmeldung öffnen die betroffene Ausgabe erneut. Bei noch offenen Aufträgen nennt das Dashboard die Stationen und Beispiele für Bestellnummern. Bei Änderungen zwischen Prüfung und Bestätigung wird der Abschluss abgebrochen.
- Beteiligte Kassen müssen einen synchronisierten Status ohne Rückstand innerhalb der letzten 75 Sekunden gemeldet haben. Vor dem Beenden alle Kassen online bringen, Verkäufe einstellen und letzte Synchronisierung abwarten. Der Server kann eine gerade erst unterbrochene Verbindung oder eine noch nie gemeldete Offline-Buchung nicht unmittelbar erkennen.
- Die lokale Ausgabe auf der Kassa und die beiden Cloud-Monitore bleiben voneinander unabhängig. Für den Veranstaltungsabschluss zählen die zentralen Fertigmeldungen.

## Wiederholbarer Test

Mit Node.js 24 im Verzeichnis Veranstaltungskasse ausführen.

```sh
node tests/beta3.mjs
```

Der Test nutzt eine SQLite-Datenbank im Arbeitsspeicher. Er prüft zwei Kassen mit 111 Aufträgen, die zweite Seite der Ausgabe, Wiederholungen, erneutes Öffnen, Korrekturen, veraltete Gerätemeldungen, den endgültigen Abschluss und den Neustart mit 1.000 bereits bestätigten Vorgängen. Er verwendet keine echten Zugangsdaten und kontaktiert keine Cloud.

Die Browserprüfung mit lokalem Worker und SQLite umfasste außerdem eine gemischte Bestellung, eine unterbrochene Verbindung mit Nachsendung sowie das Erhalten archivierter Umsätze. Die Laufzeiten im Live-Betrieb hängen von Browser, Netzwerk und Server ab.
