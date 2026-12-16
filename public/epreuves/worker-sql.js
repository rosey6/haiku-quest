'use strict';
// Mini-base SQLite (sql.js, servi par notre serveur) propre au joueur, dans un Worker isolé.
importScripts('/vendor/sqljs/sql-wasm.js');

let SQL = null;
let db = null;
const ready = initSqlJs({ locateFile: (f) => '/vendor/sqljs/' + f }).then((s) => { SQL = s; });

const MAX_ROWS = 500;

self.onmessage = async (e) => {
  await ready;
  const m = e.data;
  try {
    if (m.type === 'init') {
      if (db) db.close();
      db = new SQL.Database();
      for (const t of m.tables) {
        db.run(`CREATE TABLE ${t.name} (${t.columns.map((c) => `${c.name} ${c.type}`).join(', ')})`);
        const stmt = db.prepare(`INSERT INTO ${t.name} VALUES (${t.columns.map(() => '?').join(', ')})`);
        for (const r of t.rows) stmt.run(r);
        stmt.free();
      }
      self.postMessage({ id: m.id, ok: true });
    } else if (m.type === 'run') {
      const res = db.exec(m.sql);
      const last = res[res.length - 1];
      const rows = last ? last.values : [];
      self.postMessage({
        id: m.id, ok: true, columns: last ? last.columns : [],
        rows: rows.slice(0, MAX_ROWS), total: rows.length, truncated: rows.length > MAX_ROWS,
      });
    }
  } catch (err) {
    self.postMessage({ id: m.id, ok: false, error: String((err && err.message) || err) });
  }
};
