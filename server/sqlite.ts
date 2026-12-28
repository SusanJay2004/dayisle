import { DatabaseSync } from "node:sqlite";
import type { Store } from "./storage";

export function openSqlite(path: string): Store & { close: () => void } {
  const db = new DatabaseSync(path);
  db.exec(
    "PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS objects (key TEXT PRIMARY KEY, data TEXT NOT NULL, rev INTEGER NOT NULL);",
  );
  const read = db.prepare("SELECT data,rev FROM objects WHERE key=?");
  const create = db.prepare("INSERT OR IGNORE INTO objects(key,data,rev) VALUES(?,?,1)");
  const update = db.prepare("UPDATE objects SET data=?,rev=rev+1 WHERE key=? AND rev=?");
  const list = db.prepare("SELECT key FROM objects WHERE key GLOB ?");
  const del = db.prepare("DELETE FROM objects WHERE key=?");
  return {
    async read<T>(key: string) {
      const row = read.get(key);
      return row ? { value: JSON.parse(String(row.data)) as T, etag: String(row.rev) } : null;
    },
    async write(key, value, expected) {
      const json = JSON.stringify(value);
      return (
        (expected === null ? create.run(key, json) : update.run(json, key, Number(expected))).changes === 1
      );
    },
    async keys(prefix) {
      return list.all(prefix + "*").map((row) => String(row.key));
    },
    async remove(key) {
      del.run(key);
    },
    close: () => db.close(),
  };
}
