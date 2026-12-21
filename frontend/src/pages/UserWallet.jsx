import React, { useRef, useState } from "react";
import { ethers } from "ethers";
import {
  Wallet,
  Send,
  Copy,
  Check,
  Snowflake,
  PauseCircle,
  KeyRound,
  Flame,
  Search,
  Coins,
} from "lucide-react";
import { useOtp } from "../components/OtpDialog";
import { TransferRequests } from "../components/TransferRequests";
import { transferStatus } from "../utils/history";
import { useWeb3 } from "../context/Web3Context";
import { formatToken, shortenAddress } from "../utils/format";
import { StatusBadge } from "../components/StatusBadge";
import { AddressBookInput } from "../components/AddressBookInput";

export function UserWallet({ onHistory }) {
  const {
    account,
    isAdmin,
    tokenInfo,
    userState,
    refreshData,
    approveTokens,
    burnTokens,
    checkAccountStatus,
    checkAllowance,
    getAddressLabel,
    showToast,
  } = useWeb3();

  const [copied, setCopied] = useState(false);
  const [actionTab, setActionTab] = useState("transfer"); // "transfer" | "allowance" | "burn"

  // Quick status lookup
  const [lookupAddr, setLookupAddr] = useState("");
  const [lookupStatus, setLookupStatus] = useState(null);
  const [isCheckingStatus, setIsCheckingStatus] = useState(false);

  // Transfer state
  const [recipient, setRecipient] = useState("");
  const [amount, setAmount] = useState("");

  // Allowance state
  const [spender, setSpender] = useState("");
  const [approveAmount, setApproveAmount] = useState("");
  const [tfFrom, setTfFrom] = useState("");
  const [tfTo, setTfTo] = useState("");
  const [tfAmount, setTfAmount] = useState("");
  const [allowanceResult, setAllowanceResult] = useState(null);

  // Burn state
  const [burnAmount, setBurnAmount] = useState("");

  const [requestRevision, setRequestRevision] = useState(0);
  const drafts = useRef(new Map());
  const draftKey = (from, to, value) => ["securetoken.transfer", account, from.toLowerCase(), to.toLowerCase(),
    ethers.parseEther(value).toString()].join(":");
  function startTransfer(order) {
    let key;
    try { key = draftKey(order.from || account, order.to, order.amount); }
    catch { showToast("error", "Số lượng SEC không hợp lệ", "Nhập số thập phân có tối đa 18 chữ số sau dấu chấm."); return; }
    let requestId = drafts.current.get(key);
    try { requestId ||= sessionStorage.getItem(key); } catch {}
    requestId ||= crypto.randomUUID();
    drafts.current.set(key, requestId);
    try { sessionStorage.setItem(key, requestId); } catch {}
    start("transfer", { ...order, requestId });
  }
  function forgetDraft({ from, to, amount, requestId }) {
    const key = draftKey(from, to, amount);
    if (drafts.current.get(key) === requestId) drafts.current.delete(key);
    try { if (sessionStorage.getItem(key) === requestId) sessionStorage.removeItem(key); } catch {}
  }
  const { start, dialog, busy } = useOtp(async result => {
    const { hash, status, requestId } = result;
    if (["confirmed", "failed", "cancelled", "expired"].includes(status)) {
      forgetDraft(result);
    }
    if (status === "confirmed" && actionTab === "transfer") {
      setRecipient("");
      setAmount("");
    } else if (status === "confirmed") {
      setTfAmount("");
    }
    setRequestRevision(n => n + 1);
    const complete = status === "confirmed";
    showToast(complete ? "success" : status === "failed" ? "error" : "info", transferStatus[status],
      hash ? "Tx: " + hash.slice(0, 18) + "…" : "Mã yêu cầu: " + requestId);
    if (complete) await refreshData();
  }, forgetDraft);

  const myLabel = getAddressLabel(account);

  const handleCopyAddress = async () => {
    if (!account) return;
    await navigator.clipboard.writeText(account);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleTransfer = async (e) => {
    e.preventDefault();
    if (!ethers.isAddress(recipient.trim())) {
      showToast(
        "error",
        "Địa chỉ không hợp lệ",
        "Vui lòng chọn User từ danh bạ hoặc nhập đúng địa chỉ ví người nhận."
      );
      return;
    }
    if (!amount || Number(amount) <= 0) {
      showToast("error", "Số lượng không hợp lệ", "Số lượng token cần lớn hơn 0.");
      return;
    }
    startTransfer({ to: recipient.trim(), amount });
  };

  const handleApprove = async (e) => {
    e.preventDefault();
    if (!ethers.isAddress(spender.trim())) {
      showToast(
        "error",
        "Địa chỉ Spender không hợp lệ",
        "Vui lòng chọn User hoặc nhập đúng địa chỉ ví được cấp quyền."
      );
      return;
    }
    if (!approveAmount || Number(approveAmount) < 0) {
      showToast("error", "Số lượng không hợp lệ", "Vui lòng nhập hạn mức hợp lệ.");
      return;
    }
    const ok = await approveTokens(spender.trim(), approveAmount);
    if (ok) {
      const val = await checkAllowance(account, spender.trim());
      setAllowanceResult(val);
    }
  };

  const handleTransferFrom = async (e) => {
    e.preventDefault();
    if (!ethers.isAddress(tfFrom.trim()) || !ethers.isAddress(tfTo.trim())) {
      showToast(
        "error",
        "Địa chỉ không hợp lệ",
        "Vui lòng chọn User nguồn và User đích hợp lệ."
      );
      return;
    }
    if (!tfAmount || Number(tfAmount) <= 0) {
      showToast("error", "Số lượng không hợp lệ", "Số lượng token phải lớn hơn 0.");
      return;
    }
    startTransfer({ from: tfFrom.trim(), to: tfTo.trim(), amount: tfAmount });
  };

  const handleBurn = async (e) => {
    e.preventDefault();
    if (!burnAmount || Number(burnAmount) <= 0) {
      showToast("error", "Số lượng không hợp lệ", "Vui lòng nhập số lượng token cần đốt.");
      return;
    }
    const ok = await burnTokens(burnAmount);
    if (ok) setBurnAmount("");
  };

  const handleCheckStatus = async (e) => {
    e.preventDefault();
    const addr = lookupAddr.trim();
    if (!ethers.isAddress(addr)) {
      showToast(
        "error",
        "Địa chỉ không hợp lệ",
        "Vui lòng chọn User hoặc nhập đúng địa chỉ ví (0x...)."
      );
      return;
    }
    setIsCheckingStatus(true);
    try {
      const res = await checkAccountStatus(addr);
      setLookupStatus(res);
    } finally {
      setIsCheckingStatus(false);
    }
  };

  return (
    <div className="space-y-6">
      {dialog}
      {/* Frozen / Paused Alert Banners (Mục 5.3) */}
      {userState.isFrozen && (
        <div className="p-5 rounded-2xl bg-rose-500/15 border border-rose-500/40 flex items-start gap-3.5 text-rose-100 shadow-lg shadow-rose-950/30">
          <Snowflake className="w-6 h-6 text-rose-400 shrink-0 mt-0.5" />
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-bold text-base text-rose-200">
                Wallet Frozen
              </h3>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-rose-500/30 text-rose-100 border border-rose-400/40">
                Restricted
              </span>
              {userState.freezeReasonCode > 0 && (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-mono bg-rose-950/80 text-rose-200 border border-rose-500/40">
                  Code #{userState.freezeReasonCode}
                </span>
              )}
            </div>
            <p className="text-sm text-rose-100/95">
              Tài khoản của bạn hiện đang bị đóng băng. Các giao dịch gửi và nhận{" "}
              <strong>{tokenInfo.symbol} Token</strong> không được phép thực hiện.
            </p>
            <p className="text-xs text-rose-200/90">
              Lý do On-chain:{" "}
              <strong className="text-white">
                {userState.freezeReason || "Suspicious Activity"}
              </strong>
            </p>
            <p className="text-xs text-rose-300/80 italic">
              Please contact the administrator for assistance. (Số dư token của bạn vẫn được giữ nguyên trên Blockchain.)
            </p>
          </div>
        </div>
      )}

      {tokenInfo.paused && (
        <div className="p-4 rounded-2xl bg-amber-500/15 border border-amber-500/40 flex items-center gap-3 text-amber-200 text-sm">
          <PauseCircle className="w-5 h-5 text-amber-400 shrink-0" />
          <span>
            <strong>Hệ thống đang tạm dừng khẩn cấp (Emergency Pause):</strong> Mọi giao dịch chuyển token đang bị tạm khóa bởi Admin.
          </span>
        </div>
      )}

      {/* Wallet Overview Hero Card */}
      <div className="p-6 rounded-2xl bg-gradient-to-br from-slate-900 via-slate-900 to-indigo-950/60 border border-slate-800 shadow-xl">
        <div className="flex flex-wrap items-start justify-between gap-6">
          <div className="space-y-3">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-sky-500/15 text-sky-400">
                <Wallet className="w-5 h-5" />
              </div>
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                {myLabel ? `${myLabel} — Ví của bạn` : "Ví của bạn"}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <code className="text-sm sm:text-base font-mono text-slate-100 bg-slate-950/80 px-3.5 py-2 rounded-xl border border-slate-800 break-all">
                {account}
              </code>
              <button
                onClick={handleCopyAddress}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 transition-colors"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    Đã copy
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy địa chỉ
                  </>
                )}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              {userState.isFrozen ? (
                <>
                  <StatusBadge status="frozen" size="lg" />
                  {tokenInfo.paused && <StatusBadge status="paused" size="lg" />}
                </>
              ) : tokenInfo.paused ? (
                <StatusBadge status="paused" size="lg" />
              ) : (
                <StatusBadge status="active" size="lg" />
              )}
            </div>
          </div>

          <div className="text-left sm:text-right">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Số dư {tokenInfo.name}
            </span>
            <p className="text-3xl sm:text-4xl font-extrabold font-mono text-white mt-1">
              {formatToken(userState.balance, tokenInfo.decimals)}{" "}
              <span className="text-lg font-bold text-sky-400">
                {tokenInfo.symbol}
              </span>
            </p>
            <p className="text-xs text-slate-400 font-mono mt-1.5">
              Gas Balance: {formatToken(userState.ethBalance, 18, 4)} ETH
            </p>
            <p className="text-xs text-slate-400 font-mono mt-1 inline-flex items-center gap-1.5">
              <Coins className="w-3.5 h-3.5 text-sky-400" />
              Total Supply:{" "}
              <span className="text-slate-200 font-semibold">
                {formatToken(tokenInfo.totalSupply, tokenInfo.decimals, 2)}{" "}
                {tokenInfo.symbol}
              </span>
            </p>
          </div>
        </div>
      </div>

      {/* Quick Check Freeze Status — Chỉ Admin mới được tìm kiếm mọi địa chỉ ví */}
      {isAdmin && (
        <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-800">
          <form
            onSubmit={handleCheckStatus}
            className="flex flex-wrap items-start gap-3"
          >
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-300 pt-2.5">
              <Search className="w-4 h-4 text-sky-400" />
              Kiểm tra trạng thái ví:
            </div>
            <div className="flex-1 min-w-[240px]">
              <AddressBookInput
                value={lookupAddr}
                onChange={setLookupAddr}
                placeholder="Tìm tên User (VD: User B) hoặc địa chỉ 0x để kiểm tra Active/Frozen..."
                compact
              />
            </div>
            <button
              type="submit"
              disabled={isCheckingStatus || !lookupAddr.trim()}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition-colors disabled:opacity-50"
            >
              {isCheckingStatus ? "Đang tra cứu..." : "Kiểm tra"}
            </button>
          </form>
          {lookupStatus && (
            <div className="mt-3 pt-3 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                {getAddressLabel(lookupStatus.address) && (
                  <span className="font-semibold text-white">
                    {getAddressLabel(lookupStatus.address)}
                  </span>
                )}
                <span className="font-mono text-slate-400">
                  {shortenAddress(lookupStatus.address, 8, 6)}
                </span>
                <StatusBadge status={lookupStatus.isFrozen ? "frozen" : "active"} />
                {lookupStatus.isFrozen && lookupStatus.reason && (
                  <span className="text-rose-300">
                    — Code #{lookupStatus.reasonCode}: {lookupStatus.reason}
                  </span>
                )}
              </div>
              <span className="font-mono text-slate-300">
                Số dư:{" "}
                <strong className="text-white">
                  {formatToken(lookupStatus.balance, tokenInfo.decimals)}{" "}
                  {tokenInfo.symbol}
                </strong>
              </span>
            </div>
          )}
        </div>
      )}

      {/* Action Tabs: Transfer / Allowance / Burn */}
      <div className="rounded-2xl bg-slate-900/80 border border-slate-800 overflow-visible">
        <div className="flex items-center gap-1 p-2 border-b border-slate-800 bg-slate-950/40 rounded-t-2xl">
          <button
            onClick={() => setActionTab("transfer")}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-colors ${
              actionTab === "transfer"
                ? "bg-sky-500/20 text-sky-300 border border-sky-500/30"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <Send className="w-4 h-4" />
            Chuyển Token
          </button>
          <button
            onClick={() => setActionTab("allowance")}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-colors ${
              actionTab === "allowance"
                ? "bg-indigo-500/20 text-indigo-300 border border-indigo-500/30"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <KeyRound className="w-4 h-4" />
            Allowance (Approve / TransferFrom)
          </button>
          <button
            onClick={() => setActionTab("burn")}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-colors ${
              actionTab === "burn"
                ? "bg-amber-500/20 text-amber-300 border border-amber-500/30"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <Flame className="w-4 h-4" />
            Burn Token
          </button>
        </div>

        <div className="p-6">
          {actionTab === "transfer" && (
            <form onSubmit={handleTransfer} className="max-w-xl space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1.5">
                  Người nhận (Tìm theo tên User hoặc nhập địa chỉ 0x...)
                </label>
                <AddressBookInput
                  value={recipient}
                  onChange={setRecipient}
                  excludeAddress={account}
                  placeholder="Gõ tên User (VD: User B, Admin) hoặc dán địa chỉ 0x..."
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-medium text-slate-400">
                    Số lượng {tokenInfo.symbol}
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setAmount(ethers.formatUnits(userState.balance, tokenInfo.decimals))
                    }
                    className="text-xs text-sky-400 hover:text-sky-300 font-medium"
                  >
                    Tối đa: {formatToken(userState.balance, tokenInfo.decimals)}
                  </button>
                </div>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="VD: 100"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700/80 text-sm font-mono text-white placeholder-slate-500 focus:outline-none focus:border-sky-500"
                />
              </div>

              <button
                type="submit" disabled={busy}
                className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-sky-500 to-indigo-600 hover:from-sky-400 hover:to-indigo-500 text-white text-sm font-semibold shadow-lg shadow-sky-500/20 transition-all inline-flex items-center justify-center gap-2"
              >
                <Send className="w-4 h-4" />
                {busy ? "Đang xử lý…" : "Nhận OTP chuyển SEC"}
              </button>
            </form>
          )}

          {actionTab === "allowance" && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <form
                onSubmit={handleApprove}
                className="space-y-4 p-4 rounded-xl bg-slate-950/60 border border-slate-800"
              >
                <h3 className="text-sm font-bold text-white">
                  1. Cấp quyền (Approve)
                </h3>
                <p className="text-xs text-slate-400">
                  Cấp hạn mức cho ví Spender được phép rút token thay bạn. (Ví bị đóng băng không thể approve và cũng bị chặn khi Spender gọi transferFrom.)
                </p>
                <AddressBookInput
                  value={spender}
                  onChange={setSpender}
                  excludeAddress={account}
                  placeholder="Tìm tên User Spender hoặc địa chỉ 0x..."
                  compact
                />
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={approveAmount}
                  onChange={(e) => setApproveAmount(e.target.value)}
                  placeholder={`Số lượng ${tokenInfo.symbol}`}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs font-mono text-white"
                />
                <button
                  type="submit"
                  className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors"
                >
                  Approve Allowance
                </button>
                {allowanceResult !== null && (
                  <p className="text-xs text-emerald-300 font-mono">
                    Hạn mức hiện tại:{" "}
                    {formatToken(allowanceResult, tokenInfo.decimals)}{" "}
                    {tokenInfo.symbol}
                  </p>
                )}
              </form>

              <form
                onSubmit={handleTransferFrom}
                className="space-y-4 p-4 rounded-xl bg-slate-950/60 border border-slate-800"
              >
                <h3 className="text-sm font-bold text-white">
                  2. Chuyển theo quyền (TransferFrom)
                </h3>
                <p className="text-xs text-slate-400">
                  Chuyển token từ ví đã cấp quyền cho bạn. Nếu chủ sở hữu hoặc Spender bị đóng băng sau khi approve, Smart Contract vẫn từ chối!
                </p>
                <AddressBookInput
                  value={tfFrom}
                  onChange={setTfFrom}
                  placeholder="Tìm tên User nguồn (From)..."
                  compact
                />
                <AddressBookInput
                  value={tfTo}
                  onChange={setTfTo}
                  placeholder="Tìm tên User nhận (To)..."
                  compact
                />
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={tfAmount}
                  onChange={(e) => setTfAmount(e.target.value)}
                  placeholder={`Số lượng ${tokenInfo.symbol}`}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs font-mono text-white"
                />
                <button
                  type="submit" disabled={busy}
                  className="w-full py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold transition-colors"
                >
                  {busy ? "Đang xử lý…" : "Nhận OTP chuyển theo hạn mức"}
                </button>
              </form>
            </div>
          )}

          {actionTab === "burn" && (
            <form onSubmit={handleBurn} className="max-w-xl space-y-4">
              <p className="text-xs text-slate-400">
                Đốt (hủy vĩnh viễn) một phần {tokenInfo.symbol} từ ví của bạn, làm giảm tổng nguồn cung (Total Supply). Bị chặn nếu ví đang bị đóng băng.
              </p>
              <input
                type="number"
                step="any"
                min="0"
                value={burnAmount}
                onChange={(e) => setBurnAmount(e.target.value)}
                placeholder={`Số lượng ${tokenInfo.symbol} cần burn`}
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700/80 text-sm font-mono text-white"
              />
              <button
                type="submit"
                className="py-2.5 px-5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors"
              >
                <Flame className="w-4 h-4" />
                Burn {tokenInfo.symbol}
              </button>
            </form>
          )}
        </div>
      </div>
      <TransferRequests onHistory={onHistory} revision={requestRevision + ":" + Boolean(dialog)} busy={busy} onConfirmed={refreshData}
        resume={requestId => start("transfer-resume", { requestId })} />
    </div>
  );
}
