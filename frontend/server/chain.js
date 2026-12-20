import { ethers } from "ethers";
import { ApiError } from "./service.js";

export function createChain(provider, artifact, authority) {
  const token = new ethers.Contract(artifact.address, artifact.abi, provider);
  async function ensureNetwork() {
    if (!authority || !token.interface.hasFunction("otpAuthority")) throw new ApiError("Hãy chạy npm run deploy:local rồi khởi động lại web.");
    try {
      const network = await provider.getNetwork();
      if (Number(network.chainId) !== artifact.chainId ||
          await token.otpAuthority() !== authority.address) throw new Error();
    } catch {
      throw new ApiError("Kiểm tra node, hợp đồng OTP và khóa ký. Chạy npm run deploy:local cho mạng thử nghiệm mới rồi khởi động lại web.", 503);
    }
  }
  async function send(user, method, args) {
    await ensureNetwork();
    if (token.interface.getFunction(method).inputs.length !== args.length) {
      throw new ApiError("Sai tham số giao dịch.");
    }
    const signer = await provider.getSigner(user.address);
    const tx = await token.connect(signer)[method](...args);
    await tx.wait();
    return { hash: tx.hash };
  }

  return {
    async accounts() {
      await ensureNetwork();
      return (await provider.listAccounts()).map(signer => signer.address);
    },
    async privileged(address) {
      const roles = [ethers.ZeroHash, ...["MINTER_ROLE", "PAUSER_ROLE", "FREEZER_ROLE"].map(ethers.id)];
      const [owner, pending, ...flags] = await Promise.all([
        token.owner(), token.pendingOwner(), ...roles.map(r => token.hasRole(r, address)),
      ]);
      return owner === address || pending === address || flags.some(Boolean);
    },
    async validate(user, order) {
      const { from, to, amount } = order;
      const value = ethers.parseEther(amount);
      if (await token.paused()) throw new ApiError("Hệ thống đang tạm dừng giao dịch.");
      if ((await Promise.all([from, to, user.address].map(a => token.isFrozen(a)))).some(Boolean)) {
        throw new ApiError("Có ví đang bị đóng băng.");
      }
      if (await token.balanceOf(from) < value) throw new ApiError("Số dư SEC không đủ.");
      if (from !== user.address && await token.allowance(from, user.address) < value) {
        throw new ApiError("Hạn mức ủy quyền không đủ.");
      }
    },
    async transfer(user, { from, to, amount }) {
      await ensureNetwork();
      const value = ethers.parseEther(amount);
      const deadline = Math.floor(Date.now() / 1000) + 120;
      const digest = await token.otpDigest(user.address, from, to, value, deadline);
      const signature = await authority.signMessage(ethers.getBytes(digest));
      return send(user, "transferWithOtp", [from, to, value, deadline, signature]);
    },
    write: send,
  };
}
