import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const root = fileURLToPath(new URL("../", import.meta.url));
const dataDir = () => privateLocation(path.resolve(root, process.env.SECURETOKEN_DATA_DIR || ".securetoken"));
const lockName = ".operation-lock.sqlite";

// Resolve existing parents too, including Windows junctions above a new destination.
function canonical(file) {
  const abs = path.resolve(file);
  if (fs.existsSync(abs)) return fs.realpathSync.native(abs);
  if (path.dirname(abs) === abs) throw new Error("Không truy cập được ổ đĩa đích.");
  return path.join(canonical(path.dirname(abs)), path.basename(abs));
}

function containsPath(parent, child) {
  const rel = path.relative(parent, child);
  return rel !== ".." && !rel.startsWith(".." + path.sep) && !path.isAbsolute(rel);
}

function privateLocation(dir) {
  const web = path.join(root, "frontend");
  const real = canonical(dir);
  if (containsPath(web, dir) || containsPath(canonical(web), real) || containsPath(real, canonical(web))) {
    throw new Error("Chọn thư mục dữ liệu riêng bên ngoài thư mục web frontend.");
  }
  return real;
}

function checkChainFiles(dir) {
  const chain = path.join(dir, "chain");
  const current = path.join(chain, "CURRENT");
  if (fs.statSync(current, { throwIfNoEntry: false })?.isFile()) {
    const name = fs.readFileSync(current, "utf8").trim();
    if (/^MANIFEST-\d+$/.test(name) && fs.statSync(path.join(chain, name), { throwIfNoEntry: false })?.isFile()) return;
  }
  throw new Error("Thiếu chỉ mục dữ liệu blockchain. Hãy khôi phục toàn bộ bản sao.");
}

// Node and web may share the directory. A cold backup needs exclusive access.
// SQLite releases the OS file lock if a process crashes.
function acquireDataLock(dir, exclusive = false) {
  dir = privateLocation(dir);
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
export { root, dataDir, lockName, acquireDataLock, privateLocation, canonical, containsPath, checkChainFiles };
