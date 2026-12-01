# V1.2 – Versionsverwaltung

Aktuell V1.2, kompatible Rückfallstände V1.1.1 und V1.1. Archivkopien enthalten nur zusätzliche Start-/Versionsverwaltungslogik; ursprüngliche Kassenlogik bleibt erhalten. V1.0.2 ist wegen Korrekturprotokoll und Geschäftstag nicht als direkter Rückfall zugelassen. V1.1 hat den bekannten Schnellabschlussfehler; V1.1.1 bevorzugen.

## Sicherheitskonzept
- Alle vier Varianten, 25 Dateien im Service-Worker-Cache, separate AppCache-Manifeste mit Notfall-URLs.
- Versionsauswahl im gleichen Browserprofil gespeichert; zurück zur aktuellen Version über Versionsverwaltung. Keine automatische Rücksetzung der Kassendaten.
- Versionswechsel bei offenen/geparkten Bestellungen, laufender Korrektur, inkompatibler Datenstruktur, fehlender Sicherung oder Speicherfehler gesperrt.
- Lokale Kopie der unveränderten Daten vor Wechsel; eine letzte Wechselsicherung, kein automatisches Wiederherstellen. Sicherungstext extern aufbewahren. Speicherplatzmangel blockiert Wechsel.
- V1.2 erstellt bei späteren regulären Updates eine Wechselsicherung. Erste Installation aus V1.1.1 kann diese neue Funktion noch nicht ausführen: vorher manuell sichern.
- Unabhängige Notfallseite recovery.html, gleiches Browserprofil/Home-Bildschirm-App erforderlich; zuerst vollständig offline bereitstellen. Keine Garantie bei gelöschten Browserdaten, beschädigtem Cache oder fehlender Notfallseite. AppCache-Status ist keine echte Geräteprüfung.
- Archive laden nicht selbstständig neue Software; zukünftige Releases müssen Versionsverwaltung, Schemafreigabe und Rückfallcache aktualisieren.

## Geprüft
18 isolierte Tests mit simuliertem Speicher und AppCache: kompatible Daten, Dateipfade, aktueller Start, direkte Archivnavigation gesperrt, Wechsel, unveränderte Daten, Snapshot, gespeicherte Auswahl beim Neustart, Rückkehr aktuell, offene Bestellung, geparkt, Korrektur, Bestelljournal, zukünftiges Schema, Speicherquota, Abbruch, inkompatible Version, fehlender Offline-Cache. JavaScript-Syntax aller sechs Core-Dateien, Versionsmanager, Service Worker und HTML-Bootskripte geprüft. Cache-Dateiliste geprüft; vorhandenes PNG wegen binärem Format nicht textuell abrufbar.

## Noch praktisch prüfen
Reale Browser und iOS 10: Update V1.1.1 → V1.2, kompletter Offline-Cache, Notfallseite, Wechsel V1.1.1 und zurück, Start vom Home-Bildschirm, echte Verkaufshistorie/Protokoll, Offline-Wechsel im Flugmodus. Live-Pages-Auslieferung nicht verifiziert.
