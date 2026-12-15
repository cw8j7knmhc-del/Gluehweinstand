# V1.2.6-r3 – CSV auf älteren iPads

CSV-Fallback: direkte Kopiertaste, explizite vollständige Auswahl im editierbaren Textfeld, Legacy-Kopierfunktion. Exportpuffer bleibt unverändert bei manueller Eingabe; keine Schreibzugriffe auf Kassendaten. Browser kann CRLF im Textfeld zu LF normalisieren, CSV-Zeilen bleiben erhalten. Moderne Downloads und CSV-Aufbereitung unverändert. Gleiche App-Version, neue SW/AppCache-Revision. Simulierte DOM- und Logiktests, kein echter iOS-10-Gerätetest.

- core-v126.js correct count and filename – OK
- core-v126.js only complete textarea copied – OK
- core-v126.js editable for iOS selection – OK
- core-v126.js original CSV restored if edited – OK
- core-v126.js invalid selection cannot copy – OK
- core-v126.js copy failure not reported as success – OK
- core-v126.js close clears export only – OK
- core-v126.js original CSV serialization unchanged – OK
- core-v126.js normal blob download unchanged – OK
- core-v126-safari.js correct count and filename – OK
- core-v126-safari.js only complete textarea copied – OK
- core-v126-safari.js editable for iOS selection – OK
- core-v126-safari.js original CSV restored if edited – OK
- core-v126-safari.js invalid selection cannot copy – OK
- core-v126-safari.js copy failure not reported as success – OK
- core-v126-safari.js close clears export only – OK
- core-v126-safari.js original CSV serialization unchanged – OK
- core-v126-safari.js normal blob download unchanged – OK
- index.html each new control exists once – OK
- mobile.html each new control exists once – OK
- legacy.html each new control exists once – OK
- legacy-safari.html each new control exists once – OK
- No release mapping changed – OK
