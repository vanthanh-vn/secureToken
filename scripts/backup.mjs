import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import { root, dataDir, lockName, acquireDataLock } from "./data.mjs";

function checkData(dir) {
  for (const name of ["chain/CURRENT", "accounts.sqlite", "authority.key", "deployment.json"]) {
    if (!fs.statSync(path.join(dir, name), {throwIfNoEntry:false})?.isFile()) throw new Error("Thiếu dữ liệu bắt buộc: " + name);
  }
  const db = new DatabaseSync(path.join(dir, "accounts.sqlite"), { readOnly: true });
  try {
    if (db.prepare("PRAGMA quick_check").get().quick_check !== "ok" ||
        !db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='users'").get()) {
      throw new Error("SQLite chưa có bảng tài khoản hoặc kiểm tra toàn vẹn thất bại.");
    }
  } finally { db.close(); }
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, "deployment.json"), "utf8"));
  if (!manifest.address || !manifest.genesis || manifest.chainId !== 31337) throw new Error("Thông tin triển khai mạng cục bộ không hợp lệ.");
}

async function inventory(dir, copyingTo) {
  const files = [];
  async function visit(subdir) {
    for (const entry of fs.readdirSync(path.join(dir, subdir), { withFileTypes: true })) {
      if (!subdir && [lockName, lockName+"-journal", lockName+"-wal", lockName+"-shm"].includes(entry.name)) continue;
      const rel = subdir ? subdir + "/" + entry.name : entry.name;
      const file = path.join(dir, rel);
      if (entry.isDirectory()) {
        if (copyingTo) fs.mkdirSync(path.join(copyingTo, rel), { mode: 0o700 });
        await visit(rel);
      } else {
        if (!entry.isFile()) throw new Error("Không thể sao lưu liên kết hoặc tệp đặc biệt: " + rel);
        const digest = createHash("sha256");
        let size = 0;
        for await (const chunk of fs.createReadStream(file)) { digest.update(chunk); size += chunk.length; }
        if (copyingTo) {
          fs.copyFileSync(file, path.join(copyingTo, rel), fs.constants.COPYFILE_EXCL);
          fs.chmodSync(path.join(copyingTo, rel), 0o600);
        }
        files.push({ path: rel, size, sha256: digest.digest("hex") });
      }
    }
  }
  await visit("");
  return files.sort((a,b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
}

function compare(expected, actual) {
  if (!Array.isArray(expected) || expected.length !== actual.length || actual.some((file,i) =>
    file.path !== expected[i]?.path || file.size !== expected[i]?.size || file.sha256 !== expected[i]?.sha256)) {
    throw new Error("Danh sách tệp hoặc SHA-256 không khớp. Bản sao không toàn vẹn.");
  }
}

// Resolve existing parents as well, so a junction cannot hide a destination inside the source.
function canonical(file) {
  const abs = path.resolve(file);
  if (fs.existsSync(abs)) return fs.realpathSync.native(abs);
  if (path.dirname(abs) === abs) throw new Error("Không truy cập được ổ đĩa đích.");
  return path.join(canonical(path.dirname(abs)), path.basename(abs));
}

async function publishNew(source, destination, build) {
  const dest = canonical(destination);
  const relative = path.relative(canonical(source), dest);
  if (!relative || (!relative.startsWith(".." + path.sep) && relative !== ".." && !path.isAbsolute(relative))) {
    throw new Error("Chọn thư mục đích nằm ngoài thư mục nguồn.");
  }
  if (fs.existsSync(dest)) throw new Error("Thư mục đích đã tồn tại. Hãy chọn thư mục mới.");
  const parent = path.dirname(dest);
  fs.mkdirSync(parent, { recursive: true, mode: 0o700 });
  const stage = fs.mkdtempSync(path.join(parent, ".securetoken-tmp-"));
  try {
    const metadata = await build(stage);
    if (fs.existsSync(dest)) throw new Error("Đích vừa được tạo bởi một tiến trình khác.");
    fs.renameSync(stage, dest);
    return metadata;
  } finally {
    if (path.dirname(stage) === parent && path.basename(stage).startsWith(".securetoken-tmp-") && fs.existsSync(stage)) {
      fs.rmSync(stage, { recursive:true, force:true, maxRetries:3 });
    }
  }
}

function readMetadata(snapshot) {
  const manifest = path.join(snapshot, "backup.json");
  if (!fs.lstatSync(manifest).isFile() || !fs.lstatSync(path.join(snapshot,"data")).isDirectory()) {
    throw new Error("Cấu trúc bản sao không hợp lệ.");
  }
  const metadata = JSON.parse(fs.readFileSync(manifest,"utf8"));
  if (metadata.application !== "SecureToken" || metadata.format !== 1) throw new Error("Định dạng bản sao chưa được hỗ trợ.");
  return metadata;
}
export async function verifyBackup(snapshot) {
  const metadata = readMetadata(snapshot);
  const payload = path.join(snapshot, "data");
  compare(metadata.files, await inventory(payload));
  checkData(payload);
  return metadata;
}
export async function makeBackup(source, destination) {
  if (!fs.existsSync(source)) throw new Error("Không tìm thấy thư mục dữ liệu.");
  const release = acquireDataLock(source, true);
  try {
    checkData(source);
    return await publishNew(source, destination, async stage => {
      const payload = path.join(stage, "data");
      fs.mkdirSync(payload, { mode: 0o700 });
      const files = await inventory(source, payload);
      let commit = null;
      try { commit = execFileSync("git", ["rev-parse", "HEAD"], {cwd:root,encoding:"utf8",stdio:["ignore","pipe","ignore"]}).trim(); } catch {}
      const version = JSON.parse(fs.readFileSync(path.join(root,"package.json"), "utf8")).version;
      const metadata = { application:"SecureToken", format:1, version, commit, createdAt:new Date().toISOString(), files };
      fs.writeFileSync(path.join(stage,"backup.json"),JSON.stringify(metadata,null,2),{mode:0o600});
      fs.writeFileSync(path.join(stage,".gitignore"),"*\n",{mode:0o600});
      await verifyBackup(stage);
      compare(files, await inventory(source));
      return metadata;
    });
  } finally { release(); }
}
export async function restoreBackup(snapshot, destination) {
  return publishNew(snapshot, destination, async stage => {
    const metadata = await verifyBackup(snapshot);
    compare(metadata.files, await inventory(path.join(snapshot,"data"), stage));
    compare(metadata.files, await inventory(stage));
    checkData(stage);
    return metadata;
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const [action, source, target] = process.argv.slice(2);
  try {
    let metadata, location;
    if (action === "backup") {
      location = path.resolve(source || path.join(root, ".securetoken-backups", new Date().toISOString().replaceAll(":", "-")));
      metadata = await makeBackup(dataDir(), location);
    } else if (action === "verify" && source) {
      location = path.resolve(source); metadata = await verifyBackup(location);
    } else if (action === "restore" && source && target) {
      location = path.resolve(target); metadata = await restoreBackup(path.resolve(source), location);
    } else throw new Error("Dùng npm run backup, npm run backup:verify -- <bản-sao>, hoặc npm run restore -- <bản-sao> <thư-mục-mới>.");
    console.log("Đã hoàn tất:", location, "\nPhiên bản:", metadata.version, "· Commit:", metadata.commit || "không xác định", "· Số tệp:", metadata.files.length);
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
