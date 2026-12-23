import { ethers } from "ethers";
import { ApiError } from "./service.js";

export function createChain(provider, artifact, authority) {
  const token = new ethers.Contract(artifact.address, artifact.abi, provider);
  async function ensureNetwork() {
    if (!authority || !token.interface.hasFunction("otpAuthority")) throw new ApiError("Thiếu khóa ký hoặc thông tin hợp đồng OTP. Chạy npm run node trong blockchain, sau đó khởi động lại web.", 503);
    try {
      const network = await provider.getNetwork();
      if (Number(network.chainId) !== artifact.chainId ||
          await token.otpAuthority() !== authority.address) throw new Error();
    } catch {
      throw new ApiError("Chưa kết nối được hợp đồng OTP. Kiểm tra node đang chạy và dùng khóa ký cùng bộ dữ liệu .securetoken của mạng này.", 503);
    }
  }
  async function send(user, method, args, submitted) {
    let call, gasLimit;
    try {
      await ensureNetwork();
      if (token.interface.getFunction(method).inputs.length !== args.length) throw new ApiError("Sai tham số giao dịch.");
      call = token.connect(await provider.getSigner(user.address))[method];
      if (submitted) gasLimit = await call.estimateGas(...args);
    } catch (error) {
      error.beforeBroadcast = true;
      throw error;
    }
    const tx = submitted ? await call(...args, { gasLimit }) : await call(...args);
    submitted?.(tx.hash);
    await tx.wait();
    return { hash: tx.hash };
  }

  async function walletRoles(address) {
    const names = ["DEFAULT_ADMIN_ROLE", "MINTER_ROLE", "PAUSER_ROLE", "FREEZER_ROLE"];
    const [owner, pending, ...flags] = await Promise.all([
      token.owner(), token.pendingOwner(), ...names.map((name, i) => token.hasRole(i ? ethers.id(name) : ethers.ZeroHash, address)),
    ]);
    const roles = names.filter((_, i) => flags[i]);
    if (owner === address) roles.unshift("Owner");
    if (pending === address) roles.push("Pending Owner");
    return roles;
  }
  return {
    auditScope: [artifact.chainId, token.target, authority?.address].join(":"),
    adminReceipt: hash => provider.getTransactionReceipt(hash),
    async accounts() {
      await ensureNetwork();
      return (await provider.listAccounts()).map(signer => signer.address);
    },
    async privileged(address) {
      return (await walletRoles(address)).length > 0;
    },
    async reservedForRegistration(address) {
      const [roles, frozen] = await Promise.all([walletRoles(address), token.isFrozen(address)]);
      return frozen || roles.length > 0;
    },
    async hasAdminRole(address) {
      return (await walletRoles(address)).some(role => role !== "Pending Owner");
    },
    async walletDetail(address) {
      await ensureNetwork();
      const [balance, roles, frozen] = await Promise.all([token.balanceOf(address), walletRoles(address), token.isFrozen(address)]);
      let freeze = null;
      if (frozen) {
        const logs = await token.queryFilter(token.filters.AccountFrozen(address));
        const last = logs.at(-1);
        if (last) freeze = { admin: last.args.admin, reason: last.args.reason, code: Number(last.args.reasonCode),
          timestamp: Number(last.args.timestamp), hash: last.transactionHash };
      }
      return { address, balance: balance.toString(), roles, frozen, freeze };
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
    async prepareTransfer(user, { from, to, amount }, requestId) {
      await ensureNetwork();
      const value = ethers.parseEther(amount);
      const block = await provider.getBlock("latest");
      const deadline = Math.max(Math.floor(Date.now() / 1000), block.timestamp) + 120;
      const digest = await token.otpDigest(user.address, from, to, value, deadline);
      const signature = await authority.signMessage(ethers.getBytes(digest));
      // Solidity ignores trailing ABI bytes. The tag identifies this exact request even
      // when another tab orders an identical payment and the RPC response is lost.
      const data = token.interface.encodeFunctionData("transferWithOtp", [from, to, value, deadline, signature])
        + requestId.replaceAll("-", "");
      const nonce = await provider.getTransactionCount(user.address, "pending");
      const tx = { from: user.address, to: token.target, nonce: ethers.toQuantity(nonce), data };
      tx.gas = ethers.toQuantity(await provider.estimateGas(tx));
      return { tx, evidence: { actor: user.address, target: token.target, nonce, dataHash: ethers.keccak256(data),
        block: block.number, anchor: block.hash, deadline } };
    },
    broadcastTransfer: tx => provider.send("eth_sendTransaction", [tx]),
    async inspectTransfer(evidence, knownHash) {
      const anchor = await provider.getBlock(evidence.block);
      if (anchor?.hash !== evidence.anchor) return {};
      let hash = knownHash;
      let receipt = hash && await provider.getTransactionReceipt(hash);
      if (!receipt) {
        const head = await provider.getBlock("latest");
        if (await provider.getTransactionCount(evidence.actor, head.number) <= evidence.nonce) {
          return head.timestamp > evidence.deadline ? { status: "failed" } : {};
        }
        // Find the block that consumed this sender nonce, even after an API restart.
        let low = evidence.block, high = head.number;
        while (low < high) {
          const mid = Math.floor((low + high) / 2);
          if (await provider.getTransactionCount(evidence.actor, mid) > evidence.nonce) high = mid;
          else low = mid + 1;
        }
        const block = await provider.getBlock(low, true);
        const tx = block.prefetchedTransactions.find(t => t.from === evidence.actor && t.nonce === evidence.nonce);
        if (!tx) return {};
        if (tx.to !== ethers.getAddress(evidence.target) || ethers.keccak256(tx.data) !== evidence.dataHash) return { status: "failed" };
        hash = tx.hash;
        receipt = await provider.getTransactionReceipt(hash);
      }
      if (!receipt || receipt.status == null) return { hash };
      return { hash, status: receipt.status === 1 ? "confirmed" : "failed" };
    },
    write: send,
  };
}
