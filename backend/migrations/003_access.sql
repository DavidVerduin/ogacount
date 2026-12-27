CREATE TABLE users (
  id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE, display_name TEXT NOT NULL, password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin','user')), disabled INTEGER NOT NULL, created_at INTEGER NOT NULL) STRICT;
-- `digest`: resumen de la llave que guarda el navegador. `user_id` nulo: invitado.
CREATE TABLE sessions (
  digest TEXT PRIMARY KEY, id TEXT NOT NULL UNIQUE, user_id TEXT REFERENCES users(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL) STRICT, WITHOUT ROWID;
CREATE INDEX sessions_user ON sessions(user_id);
-- `subject`: «u:<cuenta>» o «s:<sesión de invitado>».
CREATE TABLE grants (
  subject TEXT NOT NULL, group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE, member TEXT, open INTEGER NOT NULL,
  PRIMARY KEY (subject, group_id)) STRICT, WITHOUT ROWID;
CREATE INDEX grants_group ON grants(group_id);
CREATE TABLE gates (group_id TEXT PRIMARY KEY REFERENCES groups(id) ON DELETE CASCADE, owner TEXT NOT NULL REFERENCES users(id), password TEXT NOT NULL) STRICT, WITHOUT ROWID;
