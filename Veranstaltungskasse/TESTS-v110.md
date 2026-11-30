# Veranstaltungskasse V1.1 – Prüfliste

V1.0.2 ist als Rückfallstand zu sichern. Die neue Version ist vor produktivem Einsatz am jeweiligen Gerät zu testen.

## Implementiert
- Lokales Korrekturprotokoll mit Original und korrigiertem Stand, Storno, Korrekturabbruch (Original wiederherstellen), protokollierter Tageslöschung. Kein Cloud-Sync.
- Verkaufshistorie mit Suche, Geschäftstags-/Benutzerfilter, paginierten Einträgen, separatem Protokoll-CSV.
- Schnellabschluss: vorhandenen Button passend bezahlt 1 Sekunde halten, erst beim Loslassen abschließen. Kurzes Antippen wie bisher. Bewegung, geänderte Bestellung, abweichendes eingegebenes Bargeld und Abbruch verhindern Schnellabschluss.
- Stundenstatistik und durchschnittlicher Produktumsatz je Bestellung.
- Geschäftstagsgrenze lokal je Gerät, Standard 00:00, in 15-Minuten-Schritten. Gilt nur für neue Buchungen; tatsächliches Kalenderdatum im Vorgangs-CSV.
- Kompakter Kategorie-/Verfügbarkeitsbereich, Kategorie-Mengen und deutlichere Auswahlmarkierung. Safari-Ein-Seiten-Layout beibehalten.
- Sicherungen enthalten auch Korrekturprotokoll und Geschäftstagsgrenze.

## Ausgeführte isolierte Logiktests (18 bestanden)
- Geschäftstag: vor/nach Mitternacht, exakte Grenze, Standard, Jahreswechsel.
- Stundenaggregation inkl. Pfandrückgabe und Durchschnitt.
- Audit: leere Altsicherung, valide Struktur, doppelte Protokoll-ID abgelehnt.
- Schnellabschluss mit simulierten Mausereignissen: kurzes Tippen, 1s halten, Bewegung, Bestelländerung, abweichendes Bargeld.
- Reale History-Validierung mit Kalenderdatum, Storno mit archiviertem Original, korrigierter Betrag, ungültiger Korrekturbetrag abgelehnt.
- Beide Core-Dateien und Service Worker: JS-Syntax geprüft.

## Noch praktisch zu prüfen
- Touch und Maus, insbesondere iOS 10; Ein-Seiten-Layout mit tatsächlichen Produkten.
- Korrektur älterer Verkäufe, Abbruch, Speicherfehler, Wiederöffnen nach App-Neustart, Testmodus.
- CSV-/Backup-Rundlauf, mehrere Geräte mit gleicher Geschäftstagsgrenze, Offline-Update, Langzeitbetrieb und tatsächliche Pages-Auslieferung.

Nicht fiskalisiert, kein manipulationssicheres gesetzliches RKSV-Protokoll. Stornos korrigieren die Statistik; reale Erstattung/Abrechnung erfolgt manuell. Ältere Backups ohne Protokoll enthalten keine Audit-Historie; vor Wiederherstellung neuen Backup erstellen.
