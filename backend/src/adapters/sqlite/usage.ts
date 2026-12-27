import type { StoredTrip, UsageLog, UsageTotal } from '../../../../core/application/ports.ts';
import { tapsOf } from '../../../../core/application/usage.ts';
import type { Db } from './db.ts';

/** Puerto `UsageLog` sobre SQLite. */
export function sqliteUsage(db: Db): UsageLog {
  return {
    count: async () => db.get('SELECT COUNT(*) AS n FROM usage')!['n'],
    save: (trips, sequels) => db.tx(() => {
      const n = trips.reduce((a, t) => a + Number(db.run(`INSERT INTO usage VALUES (?,?,?,?,?,?,?,?,?,?,?,?,NULL)
        ON CONFLICT (id) DO UPDATE SET input = excluded.input, ms = excluded.ms, taps = excluded.taps, result = excluded.result, steps = excluded.steps WHERE excluded.ms > ms AND excluded.type = type`,
        t.id, t.day, t.type, t.device, t.input, t.theme, t.version, Number(t.online), t.ms, tapsOf(t), t.result, JSON.stringify(t.steps)).changes), 0);
      return sequels.reduce((a, s) => a + Number(db.run('UPDATE usage SET after = ? WHERE id = ? AND after IS NULL', s.after, s.id).changes), n);
    }),
    fold: (day) => db.tx(() => {
      db.run(`INSERT INTO usage_daily SELECT day, type, device, input, version, result, COUNT(*), SUM(ms), SUM(taps), COUNT(after) FROM usage WHERE day < ? GROUP BY day, type, device, input, version, result
        ON CONFLICT DO UPDATE SET n = n + excluded.n, ms = ms + excluded.ms, taps = taps + excluded.taps, fixed = fixed + excluded.fixed`, day);
      return Number(db.run('DELETE FROM usage WHERE day < ?', day).changes);
    }),
    trips: async (from) => db.all('SELECT * FROM usage WHERE day >= ? ORDER BY day, id', from).map(({ taps: _, online, steps, ...r }) => ({ ...r, online: online === 1, steps: JSON.parse(steps) }) as unknown as StoredTrip),
    totals: async () => db.all('SELECT * FROM usage_daily ORDER BY day, type, device, input, version, result').map((r) => ({ ...r }) as UsageTotal),
  };
}
