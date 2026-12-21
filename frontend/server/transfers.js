// SQLite records the decision to submit before the only network call that can move SEC.
export function createTransfers(db, chain, now) {
  db.exec(`CREATE TABLE IF NOT EXISTS transfer_requests (
    requestId TEXT PRIMARY KEY, actor TEXT NOT NULL, source TEXT NOT NULL, recipient TEXT NOT NULL,
    amount TEXT NOT NULL, createdAt INTEGER NOT NULL, expiresAt INTEGER NOT NULL, challenge TEXT UNIQUE,
    status TEXT NOT NULL, evidence TEXT, hash TEXT);
    CREATE INDEX IF NOT EXISTS transfers_actor_time ON transfer_requests(actor, createdAt DESC)`);
  const read = id => db.prepare("SELECT * FROM transfer_requests WHERE requestId=?").get(id);
  const view = row => ({ requestId: row.requestId, actor: row.actor, from: row.source, to: row.recipient,
    amount: row.amount, createdAt: row.createdAt, status: row.status, hash: row.hash });

  async function inspect(row) {
    if (row.status === "submitted") {
      let result;
      try { result = await chain.inspectTransfer(JSON.parse(row.evidence), row.hash); }
      catch { result = {}; } // A disconnected RPC provides no evidence of failure.
      if (result.hash || result.status) {
        db.prepare("UPDATE transfer_requests SET hash=coalesce(?,hash), status=? WHERE requestId=? AND status='submitted'")
          .run(result.hash ?? null, result.status || "submitted", row.requestId);
      }
    } else if (row.expiresAt <= now() && ["waiting", "preparing"].includes(row.status)) {
      db.prepare("UPDATE transfer_requests SET status=? WHERE requestId=? AND status=? AND expiresAt<=?")
        .run(row.status === "waiting" ? "expired" : "failed", row.requestId, row.status, now());
    }
    return view(read(row.requestId));
  }
  return {
    create(id, actor, order, challenge, expires) {
      return db.prepare(`INSERT INTO transfer_requests(requestId,actor,source,recipient,amount,createdAt,expiresAt,challenge,status)
        VALUES (?,?,?,?,?,?,?,?,'waiting') ON CONFLICT(requestId) DO NOTHING`)
        .run(id, actor, order.from, order.to, order.amount, now(), expires, challenge).changes === 1;
    },
    renew(id, challenge, expires) {
      db.prepare("UPDATE transfer_requests SET challenge=?,expiresAt=? WHERE requestId=? AND status='waiting'")
        .run(challenge, expires, id);
    },
    end(challenge, status) {
      db.prepare("UPDATE transfer_requests SET status=? WHERE challenge=? AND status='waiting'").run(status, challenge);
    },
    byChallenge(challenge, actor) {
      const row = db.prepare("SELECT * FROM transfer_requests WHERE challenge=? AND actor=?").get(challenge, actor);
      if (row && ["preparing", "submitted", "confirmed", "failed"].includes(row.status)) return inspect(row);
    },
    async lookup(actor, id) {
      if (id) {
        const row = db.prepare("SELECT * FROM transfer_requests WHERE actor=? AND requestId=?").get(actor, id);
        return row ? [await inspect(row)] : [];
      }
      const rows = db.prepare("SELECT * FROM transfer_requests WHERE actor=? ORDER BY createdAt DESC,rowid DESC LIMIT 10").all(actor);
      return Promise.all(rows.map(inspect));
    },
    async history(actor, before) {
      // A stable cursor avoids skipping older requests when a new one arrives between pages.
      const rows = db.prepare(`SELECT rowid AS cursor,* FROM transfer_requests
        WHERE actor=? AND rowid<? ORDER BY rowid DESC LIMIT 51`).all(actor, before);
      const page = rows.slice(0, 50);
      const requests = await Promise.all(page.map(row =>
        ["submitted", "preparing", "waiting"].includes(row.status) ? inspect(row) : view(row)));
      return { requests, next: rows.length > page.length ? page.at(-1).cursor : null };
    },
    async submit(id, user, order) {
      const claimed = db.prepare("UPDATE transfer_requests SET status='preparing',expiresAt=? WHERE requestId=? AND status='waiting'")
        .run(now() + 120_000, id);
      if (!claimed.changes) return inspect(read(id));
      let prepared;
      try { prepared = await chain.prepareTransfer(user, order, id); }
      catch {
        db.prepare("UPDATE transfer_requests SET status='failed' WHERE requestId=? AND status='preparing'").run(id);
        return view(read(id));
      }
      const recorded = db.prepare("UPDATE transfer_requests SET status='submitted',evidence=? WHERE requestId=? AND status='preparing'")
        .run(JSON.stringify(prepared.evidence), id);
      if (recorded.changes) {
        let hash;
        try { hash = await chain.broadcastTransfer(prepared.tx); }
        catch { /* The RPC may have accepted the transaction before disconnecting. */ }
        if (hash) db.prepare("UPDATE transfer_requests SET hash=? WHERE requestId=?").run(hash, id);
      }
      return inspect(read(id));
    },
  };
}
