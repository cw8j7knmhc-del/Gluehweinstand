# Separate Speisenausgabe – V1.2.8
Die produktiven Dateien der normalen Kasse, deren Service Worker, die AppCache-Manifeste, der Beta-Worker und die bisherigen Kassendaten werden nicht geändert.

## Einmalig, ohne Eingriff in die laufende Kasse
1. Im Cloudflare-Konto einen **neuen** Worker namens `veranstaltungskasse-speisen` erstellen. Code aus `worker.js` einsetzen (Module Worker). Niemals den bestehenden Worker ersetzen.
2. Eine **neue** D1-Datenbank für Speisenausgabe erstellen und als Binding `DB` mit dem neuen Worker verbinden. Als verschlüsseltes Worker-Secret `ADMIN_KEY` einen neuen zufälligen Schlüssel mit mindestens 16 Zeichen setzen. Keine existierende Kassen-Datenbank verwenden. Den Worker deployen.
3. `/health` muss `{"ok":true,"service":"food-output-v1","configured":true}` liefern.
4. `food-output/index.html` am Küchenmonitor öffnen, tatsächliche Worker-Adresse kontrollieren, „Einrichtung für den Veranstalter“ öffnen und mit dem neuen Admin-Schlüssel Codes erstellen. Der Monitor und die Kasse erhalten getrennte, einmalige 6-stellige Codes (10 Minuten).
5. Monitor verbinden. Es werden nur Bezeichnung, Menge, Bestellnummer und Zeit übertragen; keine Preise oder Umsätze.
6. **Erst nach einem abgeschlossenen Vorgang und ohne geparkte Bestellungen** die bisherige Speisenkasse schließen, im selben Browserprofil die separate Speisenseite öffnen (`kasse/index.html`, `kasse/legacy.html` oder `kasse/legacy-safari.html`). Die Seite muss dieselbe Gerätebezeichnung, Zahl der Verkäufe und letzte Buchung zeigen. Bei Abweichung **nicht öffnen**. Keine zweite Kassenansicht parallel verwenden. In Einstellungen → Geräteeinstellungen den Speisen-Benutzer auswählen und mit dem Kassencode verbinden.
7. Unter „Artikel für externe Ausgabe“ die gewünschten Speisen auswählen und „Auswahl speichern“ drücken. Standardmäßig ist nichts ausgewählt; alle übrigen Speisen werden nur lokal ausgegeben. Änderungen betreffen nur neue Bestellungen.
8. Testauftrag senden und am Monitor bestätigen. Dieser Test erzeugt keine Kassenbuchung und keine Artikelmengen für echte Bestellungen. Erst nach diesem Test neue echte Bestellungen an die Küche senden. Prüfen, ob neue Verkäufe eine Küchen-Bestellnummer anzeigen und der Offline-Status plausibel ist.

## Störungen
Die lokale Kasse ist maßgeblich. Eine sichtbare Warnung meldet ausstehende Bestellungen. Bei Internetausfall manuell an die Küche melden und beim späteren automatischen Nachsenden nicht noch einmal zubereiten. Die Küche zeigt zuletzt empfangene Bestellungen, solange die Seite offen ist; Statusänderungen benötigen eine Verbindung. Bei Server- oder Cacheproblemen die ursprüngliche Kasse weiterverwenden. Vor Wechsel offene Bestellungen und ausstehende Übertragungen soweit möglich abschließen. Während des Betriebs keine Kassendaten löschen, zurücksetzen oder importieren.

Die zentrale Ausgabe ist auf dieser separaten Seite verfügbar. Die normale Kasse bleibt lokal; ihr Ausgabestatus wird nicht automatisch aus dem neuen Dienst übernommen. Der neue Worker nutzt eine eigene Datenbank; die frühere Beta und deren Cloud-Berichte bleiben unberührt.
