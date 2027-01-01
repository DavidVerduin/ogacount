import type { Gate, Grant, Key, Session, Store, Tx, User } from '../../../../core/application/ports.ts';
import type { Db, Row } from './db.ts';

const one = (r: Row | undefined) => (r ? JSON.parse(r['data']) : null);
const many = (l: Row[]) => l.map((r) => JSON.parse(r['data']));

const user = (r: Row | undefined): User | null => (r ? { id: r['id'], username: r['username'], displayName: r['display_name'], passwordHash: r['password_hash'], role: r['role'], disabled: r['disabled'] === 1, createdAt: r['created_at'], prefs: JSON.parse(r['prefs']) } : null);
const session = (r: Row | undefined): Session | null => (r ? { id: r['id'], digest: r['digest'], user: r['user_id'], expiresAt: r['expires_at'] } : null);
const key = (r: Row): Key => ({ id: r['id'], digest: r['digest'], user: r['user_id'], name: r['name'], write: r['write'] === 1, createdAt: r['created_at'], usedAt: r['used_at'] });
const grant = (r: Row): Grant => ({ subject: r['subject'], group: r['group_id'], member: r['member'], open: r['open'] === 1 });
const gate = (r: Row | undefined): Gate | null => (r ? { group: r['group_id'], owner: r['owner'], password: r['password'], deletedAt: r['deleted_at'] } : null);

/** Puerto `Store` sobre SQLite. */
export function sqliteStore(db: Db): Store {
  const tx: Tx = {
    group: async (id) => one(db.get('SELECT data FROM groups WHERE id = ?', id)),
    saveGroup: async (g) => void db.run('INSERT INTO groups VALUES (?,?) ON CONFLICT (id) DO UPDATE SET data = excluded.data', g.id, JSON.stringify(g)),
    due: async (today) => db.all("SELECT id FROM groups WHERE NOT data ->> '$.archived' AND EXISTS (SELECT 1 FROM json_each(data, '$.repeats') WHERE NOT value ->> '$.paused' AND value ->> '$.next' <= ?)", today).map((r) => r['id']),
    expense: async (g, id) => one(db.get('SELECT data FROM expenses WHERE group_id = ? AND id = ?', g, id)),
    expenses: async (g, since = 0) => many(db.all('SELECT data FROM expenses WHERE group_id = ? AND seq > ? ORDER BY seq', g, since)),
    saveExpense: async (g, e) => void db.run('INSERT INTO expenses VALUES (?,?,?,?) ON CONFLICT (group_id, id) DO UPDATE SET seq = excluded.seq, data = excluded.data', g, e.id, e.seq, JSON.stringify(e)),
    change: async (g, id) => one(db.get('SELECT data FROM changes WHERE group_id = ? AND id = ?', g, id)),
    changes: async (g, { before = Number.MAX_SAFE_INTEGER, expense, limit }) => many(expense === undefined
      ? db.all('SELECT data FROM changes WHERE group_id = ? AND seq < ? ORDER BY seq DESC LIMIT ?', g, before, limit)
      : db.all('SELECT data FROM changes WHERE group_id = ? AND (expense_id = ? OR (expense_id IS NULL AND EXISTS (SELECT 1 FROM json_each(data, \'$.batch\') WHERE value = ?))) AND seq < ? ORDER BY seq DESC LIMIT ?', g, expense, expense, before, limit)),
    addChange: async (g, c) => void db.run('INSERT INTO changes VALUES (?,?,?,?,?)', g, c.seq, c.id, c.expense, JSON.stringify(c)),

    user: async (id) => user(db.get('SELECT * FROM users WHERE id = ?', id)),
    userByName: async (n) => user(db.get('SELECT * FROM users WHERE username = ?', n)),
    users: async () => db.all('SELECT * FROM users ORDER BY created_at, rowid').map((r) => user(r)!),
    saveUser: async (u) => void db.run(`INSERT INTO users VALUES (?,?,?,?,?,?,?,?)
      ON CONFLICT (id) DO UPDATE SET username = excluded.username, display_name = excluded.display_name, password_hash = excluded.password_hash, role = excluded.role, disabled = excluded.disabled, prefs = excluded.prefs`,
      u.id, u.username, u.displayName, u.passwordHash, u.role, Number(u.disabled), u.createdAt, JSON.stringify(u.prefs)),
    session: async (d) => session(db.get('SELECT * FROM sessions WHERE digest = ?', d)),
    saveSession: async (s) => void db.run('INSERT INTO sessions VALUES (?,?,?,?) ON CONFLICT (digest) DO UPDATE SET expires_at = excluded.expires_at', s.digest, s.id, s.user, s.expiresAt),
    deleteSession: async (d) => void db.run('DELETE FROM sessions WHERE digest = ?', d),
    deleteSessionsOf: async (u) => void db.run('DELETE FROM sessions WHERE user_id = ?', u),
    purgeSessions: async (now) => {
      if (db.run('DELETE FROM sessions WHERE expires_at <= ?', now).changes) db.run("DELETE FROM grants WHERE subject LIKE 's:%' AND substr(subject, 3) NOT IN (SELECT id FROM sessions)");
    },
    key: async (d) => db.all('SELECT * FROM keys WHERE digest = ?', d).map(key)[0] ?? null,
    keysOf: async (u) => db.all('SELECT * FROM keys WHERE user_id = ? ORDER BY created_at, id', u).map(key),
    saveKey: async (k) => void db.run('INSERT INTO keys VALUES (?,?,?,?,?,?,?) ON CONFLICT (digest) DO UPDATE SET name = excluded.name, used_at = excluded.used_at', k.digest, k.id, k.user, k.name, Number(k.write), k.createdAt, k.usedAt),
    deleteKey: async (id) => void db.run('DELETE FROM keys WHERE id = ?', id),
    hooks: async () => db.all('SELECT * FROM hooks ORDER BY created_at, id').map((r) => ({ id: r['id'], user: r['user_id'], name: r['name'], url: r['url'], secret: r['secret'], createdAt: r['created_at'], fails: r['fails'], nextAt: r['next_at'], sent: Object.fromEntries(db.all('SELECT * FROM hook_groups WHERE hook_id = ?', r['id']).map((g) => [g['group_id'], g['seq']])) })),
    saveHook: async (h) => {
      db.run('INSERT INTO hooks VALUES (?,?,?,?,?,?,?,?) ON CONFLICT (id) DO UPDATE SET name = excluded.name, fails = excluded.fails, next_at = excluded.next_at', h.id, h.user, h.name, h.url, h.secret, h.createdAt, h.fails, h.nextAt);
      db.run('DELETE FROM hook_groups WHERE hook_id = ?', h.id); for (const [g, seq] of Object.entries(h.sent)) db.run('INSERT INTO hook_groups VALUES (?,?,?)', h.id, g, seq);
    },
    deleteHook: async (id) => void db.run('DELETE FROM hooks WHERE id = ?', id),
    grant: async (s, g) => db.all('SELECT * FROM grants WHERE subject = ? AND group_id = ?', s, g).map(grant)[0] ?? null,
    grantsOf: async (s) => db.all('SELECT * FROM grants WHERE subject = ?', s).map(grant),
    grantsIn: async (g) => db.all('SELECT * FROM grants WHERE group_id = ?', g).map(grant),
    saveGrant: async (g) => void db.run('INSERT INTO grants VALUES (?,?,?,?) ON CONFLICT (subject, group_id) DO UPDATE SET member = excluded.member, open = excluded.open', g.subject, g.group, g.member, Number(g.open)),
    deleteGrant: async (s, g) => void db.run('DELETE FROM grants WHERE subject = ? AND group_id = ?', s, g),
    gate: async (g) => gate(db.get('SELECT * FROM gates WHERE group_id = ?', g)),
    saveGate: async (g) => void db.run('INSERT INTO gates VALUES (?,?,?,?) ON CONFLICT (group_id) DO UPDATE SET owner = excluded.owner, password = excluded.password, deleted_at = excluded.deleted_at', g.group, g.owner, g.password, g.deletedAt),
    source: async (g) => db.get('SELECT ref FROM sources WHERE group_id = ?', g)?.['ref'] ?? null,
    saveSource: async (g, ref) => void db.run('INSERT INTO sources VALUES (?,?) ON CONFLICT (group_id) DO UPDATE SET ref = excluded.ref', g, ref),
    gone: async (before) => db.all('SELECT group_id FROM gates WHERE deleted_at < ?', before).map((r) => r['group_id']),
    dropGroup: async (id) => void db.run('DELETE FROM groups WHERE id = ?', id), // lo demás cae con él
    setting: async (k) => { const r = db.get('SELECT value FROM settings WHERE key = ?', k); return r ? JSON.parse(r['value']) : null; },
    saveSetting: async (k, v) => void db.run('INSERT INTO settings VALUES (?,?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', k, JSON.stringify(v)),
  };
  return { atomic: (fn) => db.tx(() => fn(tx)) };
}
