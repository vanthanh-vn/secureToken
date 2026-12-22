import { ethers } from "ethers";

export const adminMethods = ["mint", "pause", "unpause", "grantRole", "revokeRole", "freezeAccount",
  "unfreezeAccount", "transferOwnership", "acceptOwnership"];

export function createAdminAudit(db, chain, now) {
  db.exec(`CREATE TABLE IF NOT EXISTS admin_audit (
    id INTEGER PRIMARY KEY, scope TEXT NOT NULL, createdAt INTEGER NOT NULL, username TEXT NOT NULL,
    actor TEXT NOT NULL, method TEXT NOT NULL, target TEXT, status TEXT NOT NULL, hash TEXT);
    CREATE INDEX IF NOT EXISTS admin_audit_scope_id ON admin_audit(scope,id DESC)`);
  const scope = chain.auditScope || "local";
  const update = db.prepare("UPDATE admin_audit SET status=?,hash=COALESCE(?,hash) WHERE id=?");
  return {
    async write(user, method, args) {
      const roleChange = method === "grantRole" || method === "revokeRole";
      const target = method === "acceptOwnership" ? user.address : args[roleChange ? 1 : 0];
      const { lastInsertRowid: id } = db.prepare(`INSERT INTO admin_audit
        (scope,createdAt,username,actor,method,target,status) VALUES (?,?,?,?,?,?,'unverified')`)
        .run(scope, now(), user.username, user.address, method, ethers.isAddress(target) ? ethers.getAddress(target) : null);
      let transaction;
      try {
        transaction = await chain.write(user, method, args, hash => {
          try { update.run("submitted", hash, id); }
          catch { /* The confirmed write below retries persistence after mining. */ }
        });
      } catch (error) {
        const receipt = error.receipt;
        if (error.beforeBroadcast || receipt?.status === 0) update.run("failed", receipt?.hash ?? null, id);
        throw error;
      }
      try { update.run("confirmed", transaction.hash, id); }
      catch { return { ...transaction, warning: "Giao dịch đã xác nhận. Hãy làm mới nhật ký để đối chiếu biên nhận." }; }
      return transaction;
    },
    async list(before, wallet) {
      const columns = "id,createdAt,username,actor,method,target,status,hash";
      const rows = wallet
        ? db.prepare(`SELECT ${columns} FROM admin_audit WHERE scope=? AND id<? AND (actor=? OR target=?) ORDER BY id DESC LIMIT 21`)
          .all(scope, before, wallet, wallet)
        : db.prepare(`SELECT ${columns} FROM admin_audit WHERE scope=? AND id<? ORDER BY id DESC LIMIT 21`).all(scope, before);
      const entries = rows.slice(0, 20);
      await Promise.all(entries.map(async row => {
        if (!row.hash || row.status !== "submitted") return;
        let receipt;
        try { receipt = await chain.adminReceipt(row.hash); } catch { return; }
        if (receipt?.status === 0 || receipt?.status === 1) {
          row.status = receipt.status === 1 ? "confirmed" : "failed";
          update.run(row.status, row.hash, row.id);
        }
      }));
      return { entries, next: rows.length > entries.length ? entries.at(-1).id : null };
    },
  };
}
