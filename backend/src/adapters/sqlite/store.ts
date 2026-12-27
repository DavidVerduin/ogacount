import type { Store, Tx } from '../../../../core/application/ports.ts';
import type { Db, Row } from './db.ts';

const one = (r: Row | undefined) => (r ? JSON.parse(r['data']) : null);
const many = (l: Row[]) => l.map((r) => JSON.parse(r['data']));

/** Puerto `Store` sobre SQLite. */
export function sqliteStore(db: Db): Store {
  const tx: Tx = {
    group: async (id) => one(db.get('SELECT data FROM groups WHERE id = ?', id)),
    saveGroup: async (g) => void db.run('INSERT INTO groups VALUES (?,?) ON CONFLICT (id) DO UPDATE SET data = excluded.data', g.id, JSON.stringify(g)),
    expense: async (g, id) => one(db.get('SELECT data FROM expenses WHERE group_id = ? AND id = ?', g, id)),
    expenses: async (g, since = 0) => many(db.all('SELECT data FROM expenses WHERE group_id = ? AND seq > ? ORDER BY seq', g, since)),
    saveExpense: async (g, e) => void db.run('INSERT INTO expenses VALUES (?,?,?,?) ON CONFLICT (group_id, id) DO UPDATE SET seq = excluded.seq, data = excluded.data', g, e.id, e.seq, JSON.stringify(e)),
    change: async (g, id) => one(db.get('SELECT data FROM changes WHERE group_id = ? AND id = ?', g, id)),
    changes: async (g, { before = Number.MAX_SAFE_INTEGER, expense, limit }) => many(expense === undefined
      ? db.all('SELECT data FROM changes WHERE group_id = ? AND seq < ? ORDER BY seq DESC LIMIT ?', g, before, limit)
      : db.all('SELECT data FROM changes WHERE group_id = ? AND expense_id = ? AND seq < ? ORDER BY seq DESC LIMIT ?', g, expense, before, limit)),
    addChange: async (g, c) => void db.run('INSERT INTO changes VALUES (?,?,?,?,?)', g, c.seq, c.id, c.expense, JSON.stringify(c)),
  };
  return { atomic: (fn) => db.tx(() => fn(tx)) };
}
