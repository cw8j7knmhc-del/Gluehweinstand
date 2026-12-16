CREATE TABLE IF NOT EXISTS snapshots (
  device TEXT NOT NULL,
  day TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK(revision>=1),
  payload TEXT NOT NULL,
  count INTEGER NOT NULL CHECK(count>=0),
  updated_at TEXT NOT NULL,
  PRIMARY KEY(device,day)
);
CREATE INDEX IF NOT EXISTS snapshots_day ON snapshots(day);
