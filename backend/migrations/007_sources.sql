-- De qué grupo de otra aplicación viene cada uno. Aparte de los datos del grupo: con esto se puede leer el original, así que ni se enseña ni va en las copias que se descargan.
CREATE TABLE sources (group_id TEXT PRIMARY KEY REFERENCES groups(id) ON DELETE CASCADE, ref TEXT NOT NULL) STRICT, WITHOUT ROWID;
