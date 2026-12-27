-- El contenido va en JSON (`data`); las columnas son solo lo que se busca. `seq` es el número de cambio dentro del grupo.
CREATE TABLE groups (id TEXT PRIMARY KEY, data TEXT NOT NULL) STRICT, WITHOUT ROWID;
CREATE TABLE expenses (
  group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE, id TEXT NOT NULL, seq INTEGER NOT NULL, data TEXT NOT NULL,
  PRIMARY KEY (group_id, id)) STRICT, WITHOUT ROWID;
CREATE INDEX expenses_seq ON expenses(group_id, seq);
CREATE TABLE changes (
  group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE, seq INTEGER NOT NULL, id TEXT NOT NULL, expense_id TEXT, data TEXT NOT NULL,
  PRIMARY KEY (group_id, seq)) STRICT, WITHOUT ROWID;
CREATE UNIQUE INDEX changes_id ON changes(group_id, id);
CREATE INDEX changes_expense ON changes(group_id, expense_id, seq);
