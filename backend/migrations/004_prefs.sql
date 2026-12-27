-- Preferencias de cada cuenta (tema, ayuda ya vista…), en JSON.
ALTER TABLE users ADD COLUMN prefs TEXT NOT NULL DEFAULT '{}';
