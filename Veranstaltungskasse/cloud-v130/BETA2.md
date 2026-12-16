# V1.3.0 – Beta 2 / Ausgabemonitore
Diese getrennte Testversion ersetzt weder V1.2.6 noch die vorherige Handy-Testkasse. Keine echten Verkäufe eingeben.

## Einmalige Einrichtung
1. Bestehenden Worker V3 sichern. Den Worker aus `cloud-v130/worker-v4-delta.js` im bisherigen Cloudflare-Worker einsetzen und deployen. Vorhandene DB-Bindung und Secrets bleiben unverändert.
2. Beta-Live-Auswertung `cloud-live-beta.html` öffnen und mit vorhandenem ADMIN_KEY über **Beta-Datenbank vorbereiten** einrichten (setzt vorherige v2/v3-Einrichtung voraus).
3. Buchungstag wählen und eine Beta-Veranstaltung starten. Auf korrekt eingestellte Uhrzeit der Kassengeräte achten.
4. Gerätefunktion Kasse wählen, Code erzeugen, in `handy-beta/index.html` unter Einstellungen/Geräteeinstellungen eingeben.
5. Gerätefunktion Speisenausgabe wählen, neuen Code erzeugen und in `ausgabe-beta/speisen.html` eingeben. Getränkeausgabe analog mit eigenem Code.
6. Mit neuen Verkäufen testen. Keine historischen Daten importieren. Bei Offline-Zustand bleibt die letzte empfangene Ausgabe sichtbar, Fertigmeldungen sind gesperrt. Die lokale Ausgabe bleibt unabhängig nutzbar.

## Prüfungen
- 13 lokale SQLite-Prüfungen: Altbestellungen, Fremdbereich, Buchungstag, Status-CAS, getrennte Stationen, Wiederöffnen, Korrektur, Veranstaltungsschluss.
- 17 JS-Modell-/simulierte DOM-Prüfungen: Rollen, keine Umsatzdaten, Bestellanzeige, Mengen, Offlinecache, Fertigmeldung, Korrektur/Storno, Sperre.
- 15 frühere Integrationsprüfungen der isolierten Beta-Kasse und Statistik.
- Kein realer D1-/iPad-/Browser-Mehrgerätetest durchgeführt.

## Grenzen dieser Zwischenversion
- Zentrale Ausgabe und lokales Kassen-Ausgabefenster sind noch nicht bidirektional synchronisiert. Die Kasse zeigt ihre lokale Bestellnummer und eine gemeinsame Kurzreferenz; der Ausgabemonitor zeigt eine eindeutige serverseitige Nummer und dieselbe Kurzreferenz (Kurzreferenz allein nicht kollisionsfrei).
- Veranstaltung beginnt ab Serverzeit und gewähltem Buchungstag. Geräteuhr und Buchungstag müssen stimmen.
- Kein Abschluss ohne manuelle Kontrolle aller offenen Aufträge und ausstehenden Uploads; spätere Uploads nach dem Veranstaltungsende bleiben im Umsatzarchiv, erscheinen aber nicht mehr in der geschlossenen Ausgabe.
- Vollbild und Wake Lock nur soweit vom Browser unterstützt. Kein bestätigter iOS-10-Support.
- Dauerhafte Admin-Anmeldung, vollständige Geräteverwaltung, Geräteaustausch, XLSX/PDF und automatische Vollständigkeitsprüfung bleiben offen.
- Cloudflare-Free-Quoten werden noch nicht gemessen. 5-Sekunden-Abfragen bei sichtbarer Ausgabe; nur inkrementelle Änderungen, längere Pausen bei Fehlern. Tests nur mit wenigen Geräten beginnen.
- Worker V4 noch nicht auf Cloudflare deployt. Nach Veröffentlichung zuerst ausschließlich Beta-Daten verwenden.
