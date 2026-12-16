# V1.3.0 – Cloud API (Entwicklungsstand)
Dieser Zweig verändert keine produktiven Kassendateien. Noch keine App-Anbindung, keine Live-Cloud, kein Dashboard.
## Architektur
Pro registriertem Gerät und Buchungstag ein vollständiger, validierter Tagesstand. Beträge in Cent; aktive Verkäufe und Auditprotokoll. Wiederholung desselben Stands ist idempotent. Revisionen verhindern konkurrierendes Überschreiben; fehlende oder unerklärlich geänderte bereits hochgeladene Verkäufe werden abgewiesen. Die Tagesabfrage dedupliziert identische Vorgangs-IDs geräteübergreifend und meldet Konflikte statt falscher Summen. Gerätekennungen sind feste Upload-Slots, nicht frei wählbare Anzeigenamen.
## Einrichtung (Cloudflare Free)
1. D1-Datenbank veranstaltungskasse erstellen, wenn angeboten EU-Jurisdiktion wählen. schema.sql in der D1-Konsole ausführen.
2. Worker veranstaltungskasse-api erstellen. worker.js als Modulcode einsetzen. D1-Binding DB hinzufügen.
3. Worker-Secrets ADMIN_KEY (zufälliges eigenes Geheimnis, mindestens 32 Zeichen) und DEVICE_KEYS (JSON-Objekt mit getrennten zufälligen Schlüsseln je Slot, z.B. getraenke und essen, je mindestens 32 Zeichen) konfigurieren. Niemals Schlüssel in GitHub, Chat oder URL ablegen. Keine echten Schlüssel im Quellcode. Für den Betrieb getrennte Schlüssel mit hoher Entropie verwenden.
4. Deployen und /health prüfen. Vor Produktivnutzung echte D1-Integrationstests, Alt-iPad-Test, Client-Integration und Admin-Auswertung erforderlich.
## API
GET /health – technische Erreichbarkeit, keine Verkaufsdaten.
GET /v1/device?day=YYYY-MM-DD – Authorization: Bearer Gerätekey, X-Device: Slot; Revision.
POST /v1/snapshot – dieselben Header, Content-Type application/json; schema:1, day, label, baseRevision, history, audit. Tagesexport, max. 512 KiB. Der Client muss bestätigte Revisionen sicher verwalten, Konflikte anzeigen, niemals automatisch überschreiben und während einer offenen Korrektur oder im Testmodus nicht hochladen.
GET /v1/days und GET /v1/day?day=YYYY-MM-DD – nur mit Admin-Key.
## Offene Punkte
Client in beiden Core-Varianten; manuelle Synchronisierung zuerst, später optional automatisch; Aufteilung großer Tagesexporte; sichere Aufbewahrung/Rotation der Geräteschlüssel; geräteübergreifende Konfliktauflösung einschließlich Storno nach Wiederherstellung; Mehrtages-Auswertung und Export, Archiv, Auswertung ohne Pfand, separate lokale Sicherung. Identische geräteübergreifende Vorgänge werden gemeldet; bei abweichenden Kopien werden keine zusammengeführten Daten ausgegeben. Ein Storno auf einer Kopie darf nicht als endgültig geräteübergreifend gewertet werden, bis die Konfliktauflösung implementiert ist. Kein Produktivbetrieb ohne Tests.
