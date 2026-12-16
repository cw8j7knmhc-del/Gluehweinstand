# V1.3.0 – verbindlicher Umfang / Zwischenstand

Auswahl: 41 von 45 Funktionen. Produktive Freigabe ausdrücklich erst nach vollständiger Integration und Geräte-/Cloudtests.

## Unverhandelbare Anforderungen
- Lokale Kasse bleibt maßgeblich; kein Cloudfehler darf Abschluss, Zahlung, Storno oder lokalen Speicher blockieren.
- Keine zusätzlichen manuell verwalteten Geräteschlüssel; sechsstelliger Einmalcode, einmalige Registrierung.
- Produktionsdaten, Testdaten und alte Testbuchungen getrennt. V1.2.6 als Rückfallversion erhalten.
- Kein automatischer Wechsel auf kostenpflichtigen Cloudflare-Tarif.
- Keine stillschweigende Auslassung oder doppelte Zählung.

## Auswahl (41)
### Cloud (7)
- Einzelvorgänge statt Tagespakete
- Nachsenden nach Internetausfall
- Duplikatsperre
- Archiv bei lokaler Löschung erhalten
- Free-Kontingent überwachen und schonen
- Wiederverbindung nach Neustart
- Konfliktschutz
### Geräte (7)
- 6-stelliger Verbindungscode
- Eindeutige Geräte-ID
- Umbenennen und sperren
- Sicherer Geräteaustausch
- Dauerhafte Admin-Anmeldung
- Dezenter Cloud-Status
- Letzte erfolgreiche Synchronisierung
### Ausgabemonitor (12)
- Separat Speisen und Getränke (zwei Funktionen)
- Geräteübergreifend eindeutige Bestellnummern
- Synchronisierter Fertig-/Ausgabestatus
- Wieder öffnen
- Gesamtmenge noch zuzubereitender Speisen
- Stornos und Änderungen deutlich hervorheben
- Erledigte Bestellungen
- Vollbild und Bildschirm wach (soweit Browser unterstützt)
- Offline-Anzeige mit letzten empfangenen Bestellungen
- Keine Preise/Umsätze
- Historische Bestellungen nicht erneut zur Ausgabe
### Auswertung (9)
- Live-Gesamtübersicht
- Umsatz je Gerät und Benutzer
- Produkte/Bestseller
- Umsatz nach Uhrzeit
- Veranstaltungsarchiv
- Vergleich Veranstaltungen/Jahre
- Echter XLSX-Export
- Gestalteter PDF-Bericht ohne Pfand
- Veranstaltungsabschluss mit Vollständigkeitsprüfung
### Kompatibilität (6)
- iOS 10
- Hoch- und Querformat
- Dunkelmodus aller Ansichten
- Rückfall V1.2.6
- Keine Cloud-Dialoge beim Kassieren
- Bestehende Verkaufslogik erhalten

Nicht ausgewählt: kombinierte Speisen/Getränke-Ansicht, Ton, farbliche Wartezeit, durchschnittliche Wartezeit.

## Implementierte Bausteine im Entwicklungszweig
- worker-v4-delta.js: neuer, noch nicht deployter Worker, einzeln versionierte Vorgänge, Audit-Schutz, Archiv bei day-delete, Altbestand bleibt erhalten, Eigentümersperre und Revisionsschutz.
- delta-schema.sql: Datenbankstruktur, Trigger, Tagesversionen; Setup setzt v2/v3-Schema voraus.
- delta-sync-v130.js: ES5, asynchroner Outbox-Entwurf auf Basis lokal gespeicherter Verkäufe/Audit, kein Schreibzugriff auf Kassendaten. Inventarliste, Wiederverbindung, keine wiederholten Uploads unveränderter bestätigter Vorgänge innerhalb einer Sitzung.
- delta-report-v130.js: konsistentes Zusammenführen alter Snapshots und neuer Einzelvorgänge, keine doppelte Zählung, versionsgeprüfte Seiten.
- Die alte V1.3.0 Handy-Testversion und die produktive V1.2.6 sind unverändert.

## Prüfungen
- 12 reine Server-Modellprüfungen erfolgreich (erster Delta-Stand).
- 12 simulierte Client-Prüfungen erfolgreich (aktueller Inventar-Stand).
- 14 SQLite-Prüfungen erfolgreich (erste Delta-Trigger, nicht die neu hinzugefügten Tagesversions-Trigger).
- 8 Leseadapter-Prüfungen erfolgreich.
- Syntaxprüfung JS. Keine echte D1-Ausführung, Browser-/iOS-Tests, Lastmessung oder End-to-End-Freigabe des neuen Stands.

## Release-Blocker
1. Delta-Client in Testkasse integrieren, Dashboard auf v4-Index/Reader umstellen, beide gemeinsam testen. Alte v1-Reporting-Endpunkte berücksichtigen Delta-Daten NICHT; v4-Setup/Schreiben vorher nicht in Produktion aktivieren.
2. D1-Migrations-/Tagesversions-Trigger, Konsistenz unter Konkurrenz, Legacy- und Quota-Tests, fehlende lokale Vorgänge, Wiederherstellung und Verifikation des Archivs. Exakte Verbrauchsdaten aus Cloudflare, lokale Anfragen-/Backoff-Anzeige nur als Näherung.
3. Durchsatz messen; Einzelvorgang-Synchronisierung kann bei vielen tausend historischen Vorgängen dauern. Kleine gebündelte Anfragen bzw. bestätigter Index mit revisionssicherem Vergleich prüfen; keine feste Latenz versprechen.
4. Geräteverwaltung: separate Berechtigungen Kassengerät/Monitor, Admin-Sitzung, Widerruf, sicherer Austausch und lokale Gerätezuordnung. Kein Admin-Key in Monitor/Kasse speichern.
5. Ausgabemonitor: explizite Veranstaltung/Startgrenze, sichere stabile Bestellnummer, nach Station getrennter Status mit CAS, Korrekturversionen, Storno/Änderung, lokale Offline-Ansicht, Wiederverbindung. Lokal erledigte Bestellungen und Cloudstatus konsistent halten, niemals Altverkäufe als neue Küchenaufträge behandeln.
6. Statistik/Archiv, echte XLSX-/PDF-Dateien, Vollständigkeitsprüfung, UI/Dunkelmodus, alter iPad-Safari, PWA/Offline und Rollback auf V1.2.6.
7. Keine Live-Freigabe ohne praktischen Handy- und iPad-Test und Sicherung/Abgleich der Daten.

## Referenzen
- Cloudflare D1 batch: https://developers.cloudflare.com/d1/worker-api/d1-database/
- D1 limits: https://developers.cloudflare.com/d1/platform/limits/
- D1 Free limits werden seit 1.9.2026 durchgesetzt: https://developers.cloudflare.com/changelog/post/2026-09-01-d1-free-tier-limit-enforcement/
