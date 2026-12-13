# V1.2.5-r2 – Offline-Update

AppCache pro Legacy-Variante statt aller PC-/Handy- und Legacy-Dateien. Alle sechs Versionsstände je Variante vorhanden, Wiederherstellungsseite und gemeinsame Assets enthalten. Notfallmanifest enthält beide Legacy-Varianten; PC/Handy verwenden Service Worker. Modern: Download in Vierergruppen; Cache wird erst nach erfolgreicher Installation aktiviert; veraltete Veranstaltungskasse-CacheStorage-Caches nach Aktivierung entfernt. Keine Änderung an localStorage, Verkaufshistorie, Vorlagen oder Programmversion. Statische Dateiprüfung und JavaScript-Syntax bestanden. Live-Auslieferung und Gerätetest nicht bestätigt.

{
  "legacy.appcache": {
    "files": 23,
    "bytes": 1878840
  },
  "legacy-safari.appcache": {
    "files": 23,
    "bytes": 1920610
  },
  "rollback-v120.appcache": {
    "files": 35,
    "bytes": 3736721
  }
}
