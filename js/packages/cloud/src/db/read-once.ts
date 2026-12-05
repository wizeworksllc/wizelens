// One request's database: the same SELECT with the same parameters runs once. Any write forgets every answer.
import type { Db, Queryable } from "./db.js";

const isRead = (sql: string) => /^\s*select\b/i.test(sql);

/** For one request only: an answer is kept until the request ends or anything writes. */
export function readOnce(db: Db): Db {
  let kept = new Map<string, Promise<unknown[]>>();
  const query = <T>(sql: string, params: unknown[] = []): Promise<T[]> => {
    if (!isRead(sql)) {
      kept = new Map();
      return db.query<T>(sql, params);
    }
    const key = JSON.stringify([sql, params]);
    let hit = kept.get(key);
    if (!hit) {
      hit = db.query(sql, params);
      kept.set(key, hit);
      hit.catch(() => kept.delete(key));
    }
    return hit.then((rows) => [...rows] as T[]);
  };
  const tx = <T>(fn: (q: Queryable) => Promise<T>): Promise<T> => {
    kept = new Map();
    return db.tx(fn);
  };
  const forget = <A extends unknown[], R>(f: (...a: A) => Promise<R>) => (...a: A) => ((kept = new Map()), f(...a));
  return {
    query,
    tx,
    session: forget((fn) => db.session(fn)),
    exec: forget((sql) => db.exec(sql)),
    close: () => db.close(),
    kind: db.kind,
    authDatabase: db.authDatabase,
  };
}
