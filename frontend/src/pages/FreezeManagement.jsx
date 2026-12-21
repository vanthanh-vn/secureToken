import React, { useState } from "react";
import { ethers } from "ethers";
import {
  Snowflake,
  Unlock,
  Search,
  History,
  ShieldCheck,
  Lock,
  ArrowUpRight,
  ShieldAlert,
} from "lucide-react";
import { useWeb3 } from "../context/Web3Context";
import {
  FREEZE_REASON_OPTIONS,
  formatToken,
  shortenAddress,
  formatTimestamp,
} from "../utils/format";
import { StatusBadge } from "../components/StatusBadge";
import { AddressBookInput } from "../components/AddressBookInput";

export function FreezeManagement() {
  const {
    account,
    userRoles,
    tokenInfo,
    frozenAccounts,
    offchainFreezeNotes,
    freezeHistory,
    freezeAccount,
    unfreezeAccount,
    checkAccountStatus,
    getAddressLabel,
    openTxExplorer,
    showToast,
  } = useWeb3();

  const [targetAddress, setTargetAddress] = useState("");
  const [reasonCode, setReasonCode] = useState(1);
  const [offchainNote, setOffchainNote] = useState("");
  const [lookupResult, setLookupResult] = useState(null);
  const [isLookingUp, setIsLookingUp] = useState(false);

  if (!userRoles.isFreezer) {
    return (
      <div className="max-w-lg mx-auto mt-10 p-8 rounded-2xl bg-slate-900/90 border border-rose-500/30 text-center space-y-3">
        <Lock className="w-10 h-10 text-rose-400 mx-auto" />
        <h2 className="text-lg font-bold text-white">
          Yêu cầu quyền FREEZER_ROLE hoặc Owner
        </h2>
        <p className="text-sm text-slate-400">
          Tài khoản hiện tại không có quyền đóng băng hoặc mở đóng băng ví.
        </p>
      </div>
    );
  }

  const isAddressValid = ethers.isAddress(targetAddress.trim());

  const handleLookup = async () => {
    const addr = targetAddress.trim();
    if (!ethers.isAddress(addr)) {
      showToast(
        "error",
        "Địa chỉ không hợp lệ",
        "Vui lòng chọn User từ danh bạ hoặc nhập đúng địa chỉ ví Ethereum."
      );
      return;
    }
    setIsLookingUp(true);
    try {
      const status = await checkAccountStatus(addr);
      setLookupResult(status);
    } finally {
      setIsLookingUp(false);
    }
  };

  const handleFreeze = async () => {
    const addr = targetAddress.trim();
    if (!ethers.isAddress(addr)) {
      showToast(
        "error",
        "Địa chỉ không hợp lệ",
        "Vui lòng chọn User hoặc nhập đúng địa chỉ ví cần đóng băng."
      );
      return;
    }
    const ok = await freezeAccount(addr, reasonCode, offchainNote);
    if (ok) {
      const updated = await checkAccountStatus(addr);
      setLookupResult(updated);
      setOffchainNote("");
    }
  };

  const handleUnfreeze = async (addrToUnlock) => {
    const addr = (addrToUnlock || targetAddress).trim();
    if (!ethers.isAddress(addr)) {
      showToast(
        "error",
        "Địa chỉ không hợp lệ",
        "Vui lòng nhập đúng địa chỉ ví cần mở khóa."
      );
      return;
    }
    const ok = await unfreezeAccount(addr);
    if (
      ok &&
      lookupResult &&
      lookupResult.address.toLowerCase() === addr.toLowerCase()
    ) {
      const updated = await checkAccountStatus(addr);
      setLookupResult(updated);
    }
  };

  return (
    <div className="space-y-6">
      {/* Control Panel + Status Lookup */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 p-6 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Snowflake className="w-5 h-5 text-rose-400" />
              <h2 className="text-base font-bold text-white">
                Đóng băng / Mở đóng băng tài khoản
              </h2>
            </div>
            <span className="text-[11px] font-mono px-2.5 py-1 rounded-full bg-rose-500/10 text-rose-300 border border-rose-500/30">
              FREEZER_ROLE
            </span>
          </div>

          {/* Searchable User / Address Input */}
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">
              Tìm theo tên User hoặc địa chỉ ví cần kiểm tra / đóng băng
            </label>
            <div className="flex gap-2 items-start">
              <div className="flex-1">
                <AddressBookInput
                  value={targetAddress}
                  onChange={setTargetAddress}
                  excludeAddress={account}
                  placeholder="Nhập tên User (VD: User A) hoặc địa chỉ 0x..."
                />
              </div>
              <button
                type="button"
                onClick={handleLookup}
                disabled={!isAddressValid || isLookingUp}
                className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-sm font-medium inline-flex items-center gap-2 transition-colors disabled:opacity-50 shrink-0"
              >
                <Search className="w-4 h-4" />
                Kiểm tra
              </button>
            </div>
          </div>

          {/* Standardized Freeze Reason Code (1-4) */}
          <div className="space-y-2.5">
            <label className="block text-xs font-medium text-slate-400">
              Mã lý do đóng băng On-chain (Code 1–4 — bảo vệ dữ liệu riêng tư)
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {FREEZE_REASON_OPTIONS.map((opt) => (
                <button
                  key={opt.code}
                  type="button"
                  onClick={() => setReasonCode(opt.code)}
                  className={`p-3 rounded-xl border text-left transition-all ${
                    reasonCode === opt.code
                      ? "bg-rose-500/15 border-rose-500/50 text-white"
                      : "bg-slate-950/70 border-slate-800 text-slate-400 hover:border-slate-700 hover:text-slate-200"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold">{opt.label}</span>
                    <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-rose-300">
                      Code {opt.code}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-0.5">{opt.vi}</p>
                </button>
              ))}
            </div>
          </div>

          {/* Privacy-safe Off-chain Note */}
          <div>
            <label className="flex items-center gap-1.5 text-xs font-medium text-slate-400 mb-1.5">
              <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
              Ghi chú chi tiết nội bộ (lưu Off-chain, không đẩy thông tin nhạy cảm lên Blockchain)
            </label>
            <input
              type="text"
              value={offchainNote}
              maxLength={2000}
              onChange={(e) => setOffchainNote(e.target.value)}
              placeholder="VD: Yêu cầu xác minh KYC từ bộ phận vận hành..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700/80 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-sky-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              onClick={handleFreeze}
              disabled={!isAddressValid}
              className="py-3 px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-semibold transition-colors inline-flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <Snowflake className="w-4 h-4" />
              Freeze Wallet (Code {reasonCode})
            </button>
            <button
              type="button"
              onClick={() => handleUnfreeze()}
              disabled={!isAddressValid}
              className="py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition-colors inline-flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <Unlock className="w-4 h-4" />
              Unfreeze Wallet (Mở khóa)
            </button>
          </div>
        </div>

        {/* Account Inspection Card */}
        <div className="p-6 rounded-2xl bg-slate-900/80 border border-slate-800 flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-bold uppercase tracking-wider text-slate-400 mb-4">
              Kết quả tra cứu ví
            </h3>

            {!lookupResult ? (
              <div className="py-10 text-center text-slate-500 text-sm">
                <Search className="w-8 h-8 mx-auto mb-2 opacity-40" />
                Chọn User hoặc nhập địa chỉ ví rồi bấm <strong>Kiểm tra</strong>{" "}
                để xem trạng thái bảo mật &amp; số dư hiện tại.
              </div>
            ) : (
              <div className="space-y-4">
                <div>
                  <span className="text-xs text-slate-400 block mb-1">
                    User / Địa chỉ ví
                  </span>
                  {getAddressLabel(lookupResult.address) && (
                    <p className="text-sm font-bold text-sky-300 mb-1">
                      {getAddressLabel(lookupResult.address)}
                    </p>
                  )}
                  <p className="font-mono text-xs text-slate-200 break-all bg-slate-950 p-2.5 rounded-lg border border-slate-800">
                    {lookupResult.address}
                  </p>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-xs text-slate-400">Trạng thái</span>
                  <StatusBadge
                    status={lookupResult.isFrozen ? "frozen" : "active"}
                    size="lg"
                  />
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-800">
                  <span className="text-xs text-slate-400">Số dư hiện tại</span>
                  <span className="font-mono text-base font-bold text-white">
                    {formatToken(lookupResult.balance, tokenInfo.decimals)}{" "}
                    <span className="text-xs text-sky-400">
                      {tokenInfo.symbol}
                    </span>
                  </span>
                </div>

                {lookupResult.isFrozen && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold">Lý do On-chain:</span>
                      <span className="font-mono px-1.5 py-0.5 rounded bg-rose-950 text-rose-200">
                        Code {lookupResult.reasonCode}
                      </span>
                    </div>
                    <p className="font-semibold text-white">
                      {lookupResult.reason || "Suspicious Activity"}
                    </p>
                    {lookupResult.frozenAt > 0 && (
                      <p className="text-[11px] text-rose-300/80">
                        Thời điểm khóa: {formatTimestamp(lookupResult.frozenAt)}
                      </p>
                    )}
                    {lookupResult.offchainNote && (
                      <p className="text-[11px] text-amber-200 pt-1 border-t border-rose-500/20">
                        Ghi chú nội bộ: {lookupResult.offchainNote}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="mt-4 pt-4 border-t border-slate-800 text-xs text-slate-500 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
            Danh sách ví đóng băng được đồng bộ trực tiếp từ Blockchain Events &amp;{" "}
            <code className="font-mono text-slate-300">isFrozen()</code>.
          </div>
        </div>
      </div>

      {/* Currently Frozen Accounts Table (Reconstructed from Events) */}
      <div className="rounded-2xl bg-slate-900/80 border border-slate-800 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Snowflake className="w-5 h-5 text-rose-400" />
            <h2 className="text-base font-bold text-white">
              Danh sách ví đang bị đóng băng ({frozenAccounts.length})
            </h2>
          </div>
          <span className="text-xs text-slate-400">
            Đồng bộ từ Event AccountFrozen (Event-driven)
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-950/60 text-xs uppercase text-slate-400">
              <tr>
                <th className="px-6 py-3">User / Địa chỉ ví</th>
                <th className="px-6 py-3">Mã lý do On-chain</th>
                <th className="px-6 py-3">Ngày đóng băng</th>
                <th className="px-6 py-3 text-right">Số dư bị khóa</th>
                <th className="px-6 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {frozenAccounts.length === 0 ? (
                <tr>
                  <td
                    colSpan="5"
                    className="px-6 py-8 text-center text-slate-500"
                  >
                    Hiện không có ví nào đang bị đóng băng.
                  </td>
                </tr>
              ) : (
                frozenAccounts.map((item) => {
                  const label = getAddressLabel(item.address);
                  const note = offchainFreezeNotes[item.address.toLowerCase()];
                  return (
                    <tr key={item.address} className="hover:bg-slate-800/40">
                      <td className="px-6 py-3.5">
                        {label && (
                          <div className="text-xs font-semibold text-white">
                            {label}
                          </div>
                        )}
                        <div className="font-mono text-xs text-rose-200">
                          {shortenAddress(item.address, 10, 6)}
                        </div>
                      </td>
                      <td className="px-6 py-3.5 text-xs">
                        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-200 border border-rose-500/30 font-semibold">
                          <span className="font-mono">#{item.reasonCode}</span>
                          {item.reason}
                        </span>
                        {note && (
                          <p className="text-[11px] text-amber-300/90 mt-1">
                            Off-chain: {note}
                          </p>
                        )}
                      </td>
                      <td className="px-6 py-3.5 text-xs text-slate-400">
                        {formatTimestamp(item.frozenAt)}
                      </td>
                      <td className="px-6 py-3.5 text-right font-mono font-semibold text-white">
                        {formatToken(item.balance, tokenInfo.decimals)}{" "}
                        <span className="text-xs text-slate-400">
                          {tokenInfo.symbol}
                        </span>
                      </td>
                      <td className="px-6 py-3.5 text-right">
                        <button
                          onClick={() => handleUnfreeze(item.address)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600 text-emerald-300 hover:text-white border border-emerald-500/30 text-xs font-semibold transition-colors"
                        >
                          <Unlock className="w-3.5 h-3.5" />
                          Unfreeze
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Freeze / Unfreeze History Table */}
      <div className="rounded-2xl bg-slate-900/80 border border-slate-800 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-800 flex items-center gap-2.5">
          <History className="w-5 h-5 text-sky-400" />
          <h2 className="text-base font-bold text-white">
            Lịch sử đóng băng / mở đóng băng ({freezeHistory.length})
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-950/60 text-xs uppercase text-slate-400">
              <tr>
                <th className="px-6 py-3">Sự kiện</th>
                <th className="px-6 py-3">User mục tiêu</th>
                <th className="px-6 py-3">Lý do / Mã</th>
                <th className="px-6 py-3">Admin</th>
                <th className="px-6 py-3">Thời gian</th>
                <th className="px-6 py-3">Tx Hash</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {freezeHistory.length === 0 ? (
                <tr>
                  <td
                    colSpan="6"
                    className="px-6 py-8 text-center text-slate-500"
                  >
                    Chưa có sự kiện Freeze/Unfreeze nào trên Blockchain.
                  </td>
                </tr>
              ) : (
                freezeHistory.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-800/40">
                    <td className="px-6 py-3.5">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                          item.action === "FREEZE"
                            ? "bg-rose-500/15 text-rose-300 border-rose-500/30"
                            : "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                        }`}
                      >
                        {item.action === "FREEZE"
                          ? "AccountFrozen"
                          : "AccountUnfrozen"}
                      </span>
                    </td>
                    <td className="px-6 py-3.5 text-xs">
                      {getAddressLabel(item.account) && (
                        <div className="font-semibold text-white">
                          {getAddressLabel(item.account)}
                        </div>
                      )}
                      <div className="font-mono text-slate-400">
                        {shortenAddress(item.account)}
                      </div>
                    </td>
                    <td className="px-6 py-3.5 text-xs text-slate-300">
                      {item.reasonCode > 0 && (
                        <span className="font-mono text-rose-300 mr-1.5">
                          [Code {item.reasonCode}]
                        </span>
                      )}
                      {item.reason}
                    </td>
                    <td className="px-6 py-3.5 text-xs">
                      <div className="text-slate-200">
                        {getAddressLabel(item.admin) || shortenAddress(item.admin)}
                      </div>
                    </td>
                    <td className="px-6 py-3.5 text-xs text-slate-400">
                      {formatTimestamp(item.timestamp)}
                    </td>
                    <td className="px-6 py-3.5 font-mono text-xs">
                      <button
                        onClick={() => openTxExplorer(item)}
                        className="inline-flex items-center gap-1 text-sky-400 hover:text-sky-300"
                      >
                        {shortenAddress(item.txHash, 8, 6)}
                        <ArrowUpRight className="w-3 h-3" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
