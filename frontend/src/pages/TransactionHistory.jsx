import React, { useState, useMemo, useEffect } from "react";
import {
  History,
  Search,
  ArrowUpRight,
  ArrowDownLeft,
  Snowflake,
  Unlock,
  Filter,
} from "lucide-react";
import { useWeb3 } from "../context/Web3Context";
import {
  formatToken,
  shortenAddress,
  formatTimestamp,
} from "../utils/format";

export function TransactionHistory() {
  const {
    account,
    isAdmin,
    tokenInfo,
    transfers,
    freezeHistory,
    getAddressLabel,
    openTxExplorer,
  } = useWeb3();

  const [tab, setTab] = useState("transfers"); // "transfers" | "freeze"
  const [searchQuery, setSearchQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("ALL");
  const [onlyMine, setOnlyMine] = useState(false);

  // Reset filter when switching between Admin and User
  useEffect(() => {
    setTypeFilter("ALL");
    setSearchQuery("");
    if (!isAdmin) setOnlyMine(true);
  }, [isAdmin, account]);

  const meLower = (account || "").toLowerCase();

  // Base scoped datasets according to Role Permission Matrix:
  // - Admin: all transactions, all Mint/Burn, all Freeze/Unfreeze, search any wallet
  // - User: ONLY own sent/received transactions, ONLY own wallet's Freeze/Unfreeze history
  const scopedTransfers = useMemo(() => {
    if (isAdmin && !onlyMine) return transfers;
    return transfers.filter(
      (tx) =>
        tx.from.toLowerCase() === meLower || tx.to.toLowerCase() === meLower
    );
  }, [transfers, isAdmin, onlyMine, meLower]);

  const scopedFreeze = useMemo(() => {
    if (isAdmin && !onlyMine) return freezeHistory;
    return freezeHistory.filter(
      (item) => item.account.toLowerCase() === meLower
    );
  }, [freezeHistory, isAdmin, onlyMine, meLower]);

  const filteredTransfers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scopedTransfers.filter((tx) => {
      if (isAdmin) {
        if (typeFilter !== "ALL" && tx.type.toUpperCase() !== typeFilter) {
          return false;
        }
      } else {
        if (typeFilter === "SENT" && tx.from.toLowerCase() !== meLower) {
          return false;
        }
        if (typeFilter === "RECEIVED" && tx.to.toLowerCase() !== meLower) {
          return false;
        }
      }

      if (q) {
        if (isAdmin) {
          const fromName = (getAddressLabel(tx.from) || "").toLowerCase();
          const toName = (getAddressLabel(tx.to) || "").toLowerCase();
          return (
            fromName.includes(q) ||
            toName.includes(q) ||
            tx.from.toLowerCase().includes(q) ||
            tx.to.toLowerCase().includes(q) ||
            tx.txHash.toLowerCase().includes(q)
          );
        }
        // User can only search by Tx Hash within their own related transactions
        return tx.txHash.toLowerCase().includes(q);
      }
      return true;
    });
  }, [scopedTransfers, isAdmin, typeFilter, searchQuery, meLower, getAddressLabel]);

  const filteredFreeze = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scopedFreeze.filter((item) => {
      if (!q) return true;
      if (isAdmin) {
        const accName = (getAddressLabel(item.account) || "").toLowerCase();
        const adminName = (getAddressLabel(item.admin) || "").toLowerCase();
        return (
          accName.includes(q) ||
          adminName.includes(q) ||
          item.account.toLowerCase().includes(q) ||
          item.admin.toLowerCase().includes(q) ||
          (item.reason || "").toLowerCase().includes(q) ||
          item.txHash.toLowerCase().includes(q)
        );
      }
      return (
        (item.reason || "").toLowerCase().includes(q) ||
        item.txHash.toLowerCase().includes(q)
      );
    });
  }, [scopedFreeze, isAdmin, searchQuery, getAddressLabel]);

  const adminFilterOptions = [
    { id: "ALL", label: "ALL" },
    { id: "TRANSFER", label: "TRANSFER" },
    { id: "MINT", label: "MINT" },
    { id: "BURN", label: "BURN" },
  ];

  const userFilterOptions = [
    { id: "ALL", label: "Tất cả" },
    { id: "SENT", label: "Gửi đi" },
    { id: "RECEIVED", label: "Nhận vào" },
  ];

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="p-6 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-sky-500/15 text-sky-400">
              <History className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white">
                {isAdmin
                  ? "Lịch sử giao dịch & Sự kiện toàn hệ thống"
                  : "Lịch sử giao dịch cá nhân"}
              </h2>
              <p className="text-xs text-slate-400">
                {isAdmin
                  ? "Quyền Admin: xem toàn bộ giao dịch, Mint/Burn, Freeze/Unfreeze và tìm kiếm mọi địa chỉ ví"
                  : "Chế độ bảo mật User: chỉ hiển thị giao dịch gửi/nhận và lịch sử đóng băng liên quan đến ví của bạn"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setTab("transfers")}
              className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors ${
                tab === "transfers"
                  ? "bg-sky-500/20 text-sky-300 border border-sky-500/30"
                  : "bg-slate-950 text-slate-400 border border-slate-800 hover:text-slate-200"
              }`}
            >
              {isAdmin
                ? `Giao dịch Token (${scopedTransfers.length})`
                : `Giao dịch của tôi (${scopedTransfers.length})`}
            </button>
            <button
              onClick={() => setTab("freeze")}
              className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors ${
                tab === "freeze"
                  ? "bg-rose-500/20 text-rose-300 border border-rose-500/30"
                  : "bg-slate-950 text-slate-400 border border-slate-800 hover:text-slate-200"
              }`}
            >
              {isAdmin
                ? `Lịch sử Freeze/Unfreeze (${scopedFreeze.length})`
                : `Lịch sử Freeze ví tôi (${scopedFreeze.length})`}
            </button>
          </div>
        </div>

        {/* Search & Filters */}
        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-800/80">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                isAdmin
                  ? "Tìm mọi địa chỉ ví (0x...), tên User, Tx Hash hoặc lý do..."
                  : "Tìm theo Transaction Hash trong giao dịch của ví bạn..."
              }
              className="w-full pl-10 pr-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none focus:border-sky-500"
            />
          </div>

          {tab === "transfers" && (
            <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs">
              <Filter className="w-3.5 h-3.5 text-slate-500 ml-2 mr-1" />
              {(isAdmin ? adminFilterOptions : userFilterOptions).map((f) => (
                <button
                  key={f.id}
                  onClick={() => setTypeFilter(f.id)}
                  className={`px-2.5 py-1 rounded-lg font-medium transition-colors ${
                    typeFilter === f.id
                      ? "bg-slate-800 text-white"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          )}

          {isAdmin && (
            <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={onlyMine}
                onChange={(e) => setOnlyMine(e.target.checked)}
                className="rounded border-slate-700 bg-slate-900 text-sky-500 focus:ring-0"
              />
              Chỉ ví Admin hiện tại
            </label>
          )}
        </div>
      </div>

      {/* Table */}
      <div className="rounded-2xl bg-slate-900/80 border border-slate-800 overflow-hidden">
        <div className="overflow-x-auto">
          {tab === "transfers" ? (
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-950/60 text-xs uppercase text-slate-400">
                <tr>
                  <th className="px-6 py-3">Loại</th>
                  <th className="px-6 py-3">Từ ví (From)</th>
                  <th className="px-6 py-3">Đến ví (To)</th>
                  <th className="px-6 py-3 text-right">Số lượng</th>
                  <th className="px-6 py-3">Block</th>
                  <th className="px-6 py-3">Thời gian</th>
                  <th className="px-6 py-3">Tx Hash</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filteredTransfers.length === 0 ? (
                  <tr>
                    <td
                      colSpan="7"
                      className="px-6 py-10 text-center text-slate-500"
                    >
                      {isAdmin
                        ? "Không tìm thấy giao dịch token phù hợp."
                        : "Ví của bạn chưa có giao dịch gửi hoặc nhận nào."}
                    </td>
                  </tr>
                ) : (
                  filteredTransfers.map((tx) => {
                    const isMineSent =
                      account &&
                      tx.from.toLowerCase() === account.toLowerCase();
                    return (
                      <tr
                        key={tx.id}
                        className="hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="px-6 py-3.5">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                              tx.type === "Mint"
                                ? "bg-sky-500/15 text-sky-300 border-sky-500/30"
                                : tx.type === "Burn"
                                ? "bg-amber-500/15 text-amber-300 border-amber-500/30"
                                : isMineSent
                                ? "bg-rose-500/15 text-rose-300 border-rose-500/30"
                                : "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                            }`}
                          >
                            {tx.type === "Transfer" &&
                              (isMineSent ? (
                                <ArrowUpRight className="w-3 h-3" />
                              ) : (
                                <ArrowDownLeft className="w-3 h-3" />
                              ))}
                            {!isAdmin && tx.type === "Transfer"
                              ? isMineSent
                                ? "Gửi đi"
                                : "Nhận vào"
                              : tx.type}
                          </span>
                        </td>
                        <td className="px-6 py-3.5 text-xs">
                          {getAddressLabel(tx.from) && (
                            <div className="font-semibold text-white">
                              {getAddressLabel(tx.from)}
                            </div>
                          )}
                          <div className="font-mono text-slate-400">
                            {shortenAddress(tx.from)}
                          </div>
                        </td>
                        <td className="px-6 py-3.5 text-xs">
                          {getAddressLabel(tx.to) && (
                            <div className="font-semibold text-white">
                              {getAddressLabel(tx.to)}
                            </div>
                          )}
                          <div className="font-mono text-slate-400">
                            {shortenAddress(tx.to)}
                          </div>
                        </td>
                        <td className="px-6 py-3.5 text-right font-mono font-semibold text-white">
                          {formatToken(tx.value, tokenInfo.decimals)}{" "}
                          <span className="text-xs text-slate-400">
                            {tokenInfo.symbol}
                          </span>
                        </td>
                        <td className="px-6 py-3.5 font-mono text-xs text-slate-400">
                          #{tx.blockNumber}
                        </td>
                        <td className="px-6 py-3.5 text-xs text-slate-400">
                          {formatTimestamp(tx.timestamp)}
                        </td>
                        <td className="px-6 py-3.5 font-mono text-xs">
                          <button
                            onClick={() => openTxExplorer(tx)}
                            title="Mở Blockchain Explorer"
                            className="inline-flex items-center gap-1 text-sky-400 hover:text-sky-300 transition-colors"
                          >
                            {shortenAddress(tx.txHash, 8, 6)}
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-950/60 text-xs uppercase text-slate-400">
                <tr>
                  <th className="px-6 py-3">Sự kiện</th>
                  <th className="px-6 py-3">Ví mục tiêu</th>
                  <th className="px-6 py-3">Lý do / Ghi chú</th>
                  <th className="px-6 py-3">Admin</th>
                  <th className="px-6 py-3">Thời gian</th>
                  <th className="px-6 py-3">Tx Hash</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filteredFreeze.length === 0 ? (
                  <tr>
                    <td
                      colSpan="6"
                      className="px-6 py-10 text-center text-slate-500"
                    >
                      {isAdmin
                        ? "Chưa có sự kiện Freeze/Unfreeze nào trên toàn hệ thống."
                        : "Ví của bạn chưa từng có lịch sử bị đóng băng hoặc mở khóa."}
                    </td>
                  </tr>
                ) : (
                  filteredFreeze.map((item) => (
                    <tr
                      key={item.id}
                      className="hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="px-6 py-3.5">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                            item.action === "FREEZE"
                              ? "bg-rose-500/15 text-rose-300 border-rose-500/30"
                              : "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                          }`}
                        >
                          {item.action === "FREEZE" ? (
                            <Snowflake className="w-3 h-3" />
                          ) : (
                            <Unlock className="w-3 h-3" />
                          )}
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
                      <td className="px-6 py-3.5 text-xs text-slate-300">
                        {getAddressLabel(item.admin) ||
                          shortenAddress(item.admin)}
                      </td>
                      <td className="px-6 py-3.5 text-xs text-slate-400">
                        {formatTimestamp(item.timestamp)}
                      </td>
                      <td className="px-6 py-3.5 font-mono text-xs">
                        <button
                          onClick={() => openTxExplorer(item)}
                          title="Mở Blockchain Explorer"
                          className="inline-flex items-center gap-1 text-sky-400 hover:text-sky-300 transition-colors"
                        >
                          {shortenAddress(item.txHash, 8, 6)}
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
