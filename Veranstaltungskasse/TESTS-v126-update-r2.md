# V1.2.6-r2 – Wechselsicherung

Passendes Bestelljournal maßgeblich; veralteter Hauptentwurf blockiert nicht. Fehlerdetails statt pauschaler Meldung. Neue Update-Hilfsseiten für bestehende Versionen, kein Löschen oder Schreiben von Hauptspeicher/Bestelljournal. Verifizierte lokale Sicherung oder ausdrücklich extern gesicherte Kopie erforderlich; keine offenen/geparkten Bestellungen oder Korrekturen. Hilfsseiten bewusst nicht in SW-Assetliste, damit auch mit älterer Version online erreichbar. Legacy-Hilfsseiten mit bestehendem AppCache-Manifest. Statische und simulierte Speicherprüfungen, kein realer Gerätetest.

- new empty journal overrides stale main draft – OK
- snapshot saves raw and journal unchanged – OK
- new open journal blocks update – OK
- mismatched journal blocks update – OK
- parked order blocks – OK
- correction blocks – OK
- quota diagnosis – OK
- main draft used if journal absent – OK
- open main draft blocks without journal – OK
- helper no writes to primary or draft – OK
- helper backup guard – OK
- helper blocks empty profile – OK
