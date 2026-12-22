import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const root = fileURLToPath(new URL("../", import.meta.url));
const dataDir = () => path.resolve(root, process.env.SECURETOKEN_DATA_DIR || ".securetoken");
const lockName = ".operation-lock.sqlite";

// Node and web may share the directory. A cold backup needs exclusive access.
// SQLite releases the OS file lock if a process crashes.
function acquireDataLock(dir, exclusive = false) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path.join(dir, lockName));
  try {
    db.exec(exclusive ? "BEGIN EXCLUSIVE" : "BEGIN");
    db.prepare("SELECT count(*) FROM sqlite_schema").get();
  } catch (error) {
    db.close();
    if (error.errcode === 5 || error.errcode === 6) throw new Error("Thư mục dữ liệu đang được sử dụng. Hãy dừng web, node và tác vụ sao lưu rồi thử lại.");
    throw error;
  }
  return () => db.close();
}
export { root, dataDir, lockName, acquireDataLock };
