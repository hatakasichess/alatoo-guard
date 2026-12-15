import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

/**
 * Just enough of Cloudflare D1's API over an in-memory SQLite database, so tests run the
 * worker's real SQL. With `schema: true` the tables from d1_schema.sql are created first.
 */
export function fakeD1({ schema = false } = {}) {
  const sqlite = new DatabaseSync(':memory:');
  if (schema) sqlite.exec(readFileSync(new URL('./d1_schema.sql', import.meta.url), 'utf-8'));
  return {
    sqlite,
    prepare(sql: string) {
      let args: unknown[] = [];
      const stmt = {
        bind(...a: unknown[]) {
          args = a.map((v) => (v === undefined ? null : typeof v === 'boolean' ? Number(v) : v));
          return stmt;
        },
        async run() {
          const r = sqlite.prepare(sql).run(...(args as never[]));
          return { success: true, meta: { changes: Number(r.changes) } };
        },
        async first() {
          return sqlite.prepare(sql).get(...(args as never[])) ?? null;
        },
        async all() {
          return { success: true, results: sqlite.prepare(sql).all(...(args as never[])) };
        }
      };
      return stmt;
    }
  };
}
