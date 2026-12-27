-- Grupos archivados (solo lectura) y borrados (se pueden recuperar durante 30 días).
UPDATE groups SET data = json_set(data, '$.archived', json('false'));
ALTER TABLE gates ADD COLUMN deleted_at INTEGER;
