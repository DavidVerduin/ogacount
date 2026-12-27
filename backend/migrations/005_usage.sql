-- Medición de uso. Sin importes, nombres, notas, ni quién es: la lista cerrada está en core/application/usage.ts.
CREATE TABLE usage (
  id      TEXT PRIMARY KEY,
  day     TEXT NOT NULL,
  type    TEXT NOT NULL,
  device  TEXT NOT NULL,
  input   TEXT NOT NULL,
  theme   TEXT NOT NULL,
  version TEXT NOT NULL,
  online  INTEGER NOT NULL,
  ms      INTEGER NOT NULL,
  taps    INTEGER NOT NULL,
  result  TEXT NOT NULL,
  steps   TEXT NOT NULL,
  after   TEXT
) WITHOUT ROWID;
CREATE INDEX usage_day ON usage(day);
-- Totales por día: es lo que queda cuando se borra el detalle.
CREATE TABLE usage_daily (
  day     TEXT NOT NULL,
  type    TEXT NOT NULL,
  device  TEXT NOT NULL,
  input   TEXT NOT NULL,
  version TEXT NOT NULL,
  result  TEXT NOT NULL,
  n       INTEGER NOT NULL,
  ms      INTEGER NOT NULL,
  taps    INTEGER NOT NULL,
  fixed   INTEGER NOT NULL,
  PRIMARY KEY (day, type, device, input, version, result)
) WITHOUT ROWID;
