const fs = require("fs");
const path = require("path");
const hre = require("hardhat");

async function main() {
  const INITIAL_SUPPLY = 1_000_000; // 1,000,000 SEC

  const [deployer] = await hre.ethers.getSigners();
  const network = await hre.ethers.provider.getNetwork();
  if (hre.network.name === "localhost") {
    const manifest = path.resolve(__dirname, "../../.securetoken/deployment.json");
    if (fs.existsSync(manifest)) {
      const saved = JSON.parse(fs.readFileSync(manifest, "utf8"));
      const genesis = await hre.ethers.provider.getBlock(0);
      if (genesis.hash !== saved.genesis || await hre.ethers.provider.getCode(saved.address) === "0x") {
        throw new Error("Mạng đang chạy không khớp bản lưu. Hãy kiểm tra npm run node.");
      }
      console.log("Đang sử dụng hợp đồng đã lưu:", saved.address);
      return;
    }
  }

  console.log("========================================");
  console.log("Deploying SecureToken (SEC)...");
  console.log("Deployer (Admin):", deployer.address);
  console.log("Network:", hre.network.name, `(chainId: ${network.chainId})`);
  console.log("========================================");

  const SecureToken = await hre.ethers.getContractFactory("SecureToken");
  const dataDir = path.resolve(__dirname, "../../.securetoken");
  const keyFile = path.join(dataDir, "authority.key");
  fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  if (!fs.existsSync(keyFile)) {
    fs.writeFileSync(keyFile, hre.ethers.Wallet.createRandom().privateKey, {
      mode: 0o600, flag: "wx",
    });
  }
  const authority = new hre.ethers.Wallet(fs.readFileSync(keyFile, "utf8").trim());
  const token = await SecureToken.deploy(INITIAL_SUPPLY, authority.address);
  await token.waitForDeployment();

  const contractAddress = await token.getAddress();
  const name = await token.name();
  const symbol = await token.symbol();
  const totalSupply = await token.totalSupply();

  console.log(`SecureToken deployed to: ${contractAddress}`);
  console.log(`Name: ${name} (${symbol})`);
  console.log(`Total Supply: ${hre.ethers.formatUnits(totalSupply, 18)} ${symbol}`);

  // Export ABI and deployed address to frontend/src/contracts/
  const artifact = await hre.artifacts.readArtifact("SecureToken");
  const frontendContractsDir = path.join(
    __dirname,
    "..",
    "..",
    "frontend",
    "src",
    "contracts"
  );

  fs.mkdirSync(frontendContractsDir, { recursive: true });

  const contractData = {
    address: contractAddress,
    chainId: Number(network.chainId),
    networkName: hre.network.name,
    deployedAt: new Date().toISOString(),
    deployer: deployer.address,
    abi: artifact.abi,
  };

  const outputPath = path.join(frontendContractsDir, "SecureToken.json");
  fs.writeFileSync(outputPath, JSON.stringify(contractData, null, 2), "utf8");

  console.log(`Synced ABI & address to: ${outputPath}`);
  console.log("========================================");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
