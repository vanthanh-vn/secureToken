const fs = require("node:fs");
const path = require("node:path");
if (Number(process.versions.node.split(".")[0]) >= 24) process.env.UWS_USE_FALLBACK = "true";
const ganache = require("ganache");
const { ethers } = require("ethers");
const artifact = require("../artifacts/contracts/SecureToken.sol/SecureToken.json");

const root = path.resolve(__dirname, "../..");
const { dataDir, acquireDataLock, checkChainFiles } = require("../../scripts/data.mjs");
const frontendManifest = path.join(root, "frontend/src/contracts/SecureToken.json");

function writeJson(file, data) {
  const text = JSON.stringify(data, null, 2);
  if (fs.existsSync(file) && fs.readFileSync(file, "utf8") === text) return;
  fs.writeFileSync(file + ".tmp", text);
  fs.renameSync(file + ".tmp", file);
}

async function startLocalNode(dir = dataDir(), port = 8545, exportFile = frontendManifest) {
  const release = acquireDataLock(dir);
  try {
    const node = await openNode(dir, port, exportFile);
    return { ...node, close: async () => { try { await node.close(); } finally { release(); } } };
  } catch (error) { release(); throw error; }
}

async function openNode(dir, port, exportFile) {
  const dbPath = path.join(dir, "chain");
  const manifestFile = path.join(dir, "deployment.json");
  const keyFile = path.join(dir, "authority.key");
  const saved = fs.existsSync(manifestFile) && JSON.parse(fs.readFileSync(manifestFile, "utf8"));
  if (saved && (!fs.existsSync(dbPath) || !fs.existsSync(keyFile))) {
    throw new Error("Thiếu dữ liệu mạng hoặc authority.key. Hãy khôi phục toàn bộ bản sao .securetoken.");
  }
  if (saved) checkChainFiles(dir);
  fs.mkdirSync(dir, { recursive: true });
  const server = ganache.server({
    chain: { chainId: 31337, networkId: 31337, hardfork: "shanghai" },
    database: { dbPath },
    // Public development accounts, compatible with the previous Hardhat demo.
    wallet: { mnemonic: "test test test test test test test test test test test junk", totalAccounts: 20, defaultBalance: 10000 },
    logging: { quiet: true },
  });
  await server.listen(port, "127.0.0.1");
  const provider = new ethers.BrowserProvider(server.provider, undefined, { cacheTimeout: -1 });
  const close = async () => { provider.destroy(); await server.close(); };
  try {
    const signer = await provider.getSigner(0);
    const address = ethers.getCreateAddress({ from: signer.address, nonce: 0 });
    const genesis = await provider.getBlock(0);
    if (saved && (saved.genesis !== genesis.hash || saved.address !== address)) {
      throw new Error("Dữ liệu blockchain không khớp deployment.json. Kiểm tra bản sao lưu.");
    }
    const code = await provider.getCode(address);
    if (code === "0x" && (saved || await provider.getTransactionCount(signer.address) !== 0)) {
      throw new Error("Không tìm thấy hợp đồng cũ trên mạng này. Kiểm tra bản sao lưu.");
    }
    if (!fs.existsSync(keyFile) && code === "0x") {
      fs.writeFileSync(keyFile, ethers.Wallet.createRandom().privateKey, { flag: "wx", mode: 0o600 });
    }
    const authority = new ethers.Wallet(fs.readFileSync(keyFile, "utf8").trim());
    if (code === "0x") {
      const factory = new ethers.ContractFactory(artifact.abi, artifact.bytecode, signer);
      await (await factory.deploy(1_000_000, authority.address)).waitForDeployment();
    }
    const token = new ethers.Contract(address, artifact.abi, provider);
    if (await token.otpAuthority() !== authority.address) throw new Error("Khóa OTP không khớp hợp đồng đang chạy.");
    const manifest = saved || { genesis: genesis.hash, address, chainId: 31337, networkName: "localhost",
      deployedAt: new Date().toISOString(), deployer: signer.address, abi: artifact.abi };
    writeJson(manifestFile, manifest);
    const current = fs.existsSync(exportFile) && JSON.parse(fs.readFileSync(exportFile, "utf8"));
    if (current.chainId !== manifest.chainId || current.address !== address ||
        JSON.stringify(current.abi) !== JSON.stringify(manifest.abi)) {
      writeJson(exportFile, manifest);
    }
    return { close, provider, token, signer };
  } catch (error) {
    await close();
    throw error;
  }
}

module.exports = { startLocalNode };

if (require.main === module) {
  startLocalNode().then(({ close, token }) => {
    console.log("SecureToken sẵn sàng tại 127.0.0.1:8545. Hợp đồng:", token.target);
    console.log("Dữ liệu lưu tại .securetoken/chain. Nhấn Ctrl+C để dừng.");
    let stopping = false;
    const stop = async () => {
      if (stopping) return;
      stopping = true;
      await close();
    };
    process.on("SIGINT", stop);
    process.on("SIGTERM", stop);
  }).catch(error => { console.error(error.message); process.exitCode = 1; });
}
