-- Llaves para otras aplicaciones. Como en las sesiones, solo se guarda el resumen.
CREATE TABLE keys (
  digest TEXT PRIMARY KEY, id TEXT NOT NULL UNIQUE, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, name TEXT NOT NULL,
  write INTEGER NOT NULL, created_at INTEGER NOT NULL, used_at INTEGER) STRICT, WITHOUT ROWID;
CREATE INDEX keys_user ON keys(user_id);
-- Avisos a otras aplicaciones. `secret` firma cada aviso, así que no puede ser un resumen.
CREATE TABLE hooks (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, name TEXT NOT NULL, url TEXT NOT NULL, secret TEXT NOT NULL,
  created_at INTEGER NOT NULL, fails INTEGER NOT NULL, next_at INTEGER NOT NULL, UNIQUE (user_id, url)) STRICT, WITHOUT ROWID;
-- `seq`: el último cambio del grupo que la otra aplicación ha confirmado.
CREATE TABLE hook_groups (
  hook_id TEXT NOT NULL REFERENCES hooks(id) ON DELETE CASCADE, group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE, seq INTEGER NOT NULL,
  PRIMARY KEY (hook_id, group_id)) STRICT, WITHOUT ROWID;
