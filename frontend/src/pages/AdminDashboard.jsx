import React, { useState, useMemo } from "react";
import { ethers } from "ethers";
import {
  Coins,
  Users,
  Snowflake,
  ShieldAlert,
  ShieldCheck,
  PlusCircle,
  PauseCircle,
  PlayCircle,
  ArrowUpRight,
  History,
  Activity,
  Lock,
  BarChart3,
  KeyRound,
  Crown,
  Trash2,
} from "lucide-react";
import { useWeb3 } from "../context/Web3Context";
import { StatCard } from "../components/StatCard";
import { StatusBadge } from "../components/StatusBadge";
import { AddressBookInput } from "../components/AddressBookInput";
import {
  formatToken,
  shortenAddress,
  formatTimestamp,
} from "../utils/format";

export function AdminDashboard({ onWallets }) {
  const {
    account,
    isAdmin,
    userRoles,
    roleMembers,
    tokenInfo,
    frozenAccounts,
    holders,
    activeWalletsCount,
    transfers,
    adminLogs,
    mintTokens,
    togglePause,
    grantAdminRole,
    revokeAdminRole,
    revokeAllAdminRoles,
    transferOwnership2Step,
    getAddressLabel,
    openTxExplorer,
    showToast,
  } = useWeb3();

  const [mintTo, setMintTo] = useState("");
  const [mintAmount, setMintAmount] = useState("");
  const [logTab, setLogTab] = useState("transfers"); // "transfers" | "adminLogs"
  const [actionFilter, setActionFilter] = useState("ALL");

  // Multi-Admin RBAC state
  const [roleTarget, setRoleTarget] = useState("");
  const [selectedRole, setSelectedRole] = useState("FREEZER_ROLE");

  // Ownable2Step state
  const [newOwnerAddr, setNewOwnerAddr] = useState("");

  const analytics = useMemo(() => {
    const frozenBalance = frozenAccounts.reduce(
      (acc, item) => acc + (item.balance || 0n),
      0n
    );
    const totalSupply = tokenInfo.totalSupply || 0n;
    const maxSupply = tokenInfo.maxSupply || 10_000_000n * 10n ** 18n;
    const remainingMintable =
      maxSupply > totalSupply ? maxSupply - totalSupply : 0n;
    const supplyCapPercent =
      maxSupply > 0n ? Number((totalSupply * 10000n) / maxSupply) / 100 : 0;
    const activeBalance =
      totalSupply > frozenBalance ? totalSupply - frozenBalance : 0n;
    const frozenPercent =
      totalSupply > 0n
        ? Number((frozenBalance * 10000n) / totalSupply) / 100
        : 0;
    const transferVolume = transfers
      .filter((tx) => tx.type === "Transfer")
      .reduce((acc, tx) => acc + (tx.value || 0n), 0n);

    // Chart data: last 10 transactions in chronological order
    const recentForChart = transfers.slice(0, 10).reverse();
    const maxTxValue = recentForChart.reduce(
      (max, tx) => (tx.value > max ? tx.value : max),
      1n
    );

    return {
      frozenBalance,
      activeBalance,
      frozenPercent,
      remainingMintable,
      supplyCapPercent,
      transferVolume,
      recentForChart,
      maxTxValue,
    };
  }, [frozenAccounts, tokenInfo.totalSupply, tokenInfo.maxSupply, transfers]);

  if (!isAdmin) {
    return (
      <div className="max-w-lg mx-auto mt-10 p-8 rounded-2xl bg-slate-900/90 border border-rose-500/30 text-center space-y-3">
        <Lock className="w-10 h-10 text-rose-400 mx-auto" />
        <h2 className="text-lg font-bold text-white">Chỉ dành cho Admin</h2>
        <p className="text-sm text-slate-400">
          Tài khoản User không có quyền truy cập trang quản trị và phát hành token.
        </p>
      </div>
    );
  }

  const handleMint = async (e) => {
    e.preventDefault();
    const target = mintTo.trim() || account;
    if (!ethers.isAddress(target)) {
      showToast(
        "error",
        "Địa chỉ không hợp lệ",
        "Vui lòng chọn User hoặc nhập địa chỉ ví nhận hợp lệ."
      );
      return;
    }
    if (!mintAmount || Number(mintAmount) <= 0) {
      showToast(
        "error",
        "Số lượng không hợp lệ",
        "Vui lòng nhập số lượng token lớn hơn 0."
      );
      return;
    }
    const ok = await mintTokens(target, mintAmount);
    if (ok) {
      setMintTo("");
      setMintAmount("");
    }
  };

  const handleGrantRole = async (e) => {
    e.preventDefault();
    const target = roleTarget.trim();
    if (!ethers.isAddress(target)) {
      showToast("error", "Địa chỉ không hợp lệ", "Vui lòng chọn User hoặc nhập địa chỉ ví hợp lệ.");
      return;
    }
    const ok = await grantAdminRole(selectedRole, target);
    if (ok) setRoleTarget("");
  };

  const handleTransferOwnership = async (e) => {
    e.preventDefault();
    const target = newOwnerAddr.trim();
    if (!ethers.isAddress(target)) {
      showToast("error", "Địa chỉ không hợp lệ", "Vui lòng chọn User hoặc nhập địa chỉ Owner mới hợp lệ.");
      return;
    }
    const ok = await transferOwnership2Step(target);
    if (ok) setNewOwnerAddr("");
  };

  // Group non-owner Sub-Admins and their active roles for easy revocation
  const subAdmins = useMemo(() => {
    const ownerLower = (tokenInfo.owner || "").toLowerCase();
    const map = new Map();
    ["FREEZER_ROLE", "MINTER_ROLE", "PAUSER_ROLE"].forEach((roleName) => {
      (roleMembers[roleName] || []).forEach((addr) => {
        const lower = addr.toLowerCase();
        if (lower === ownerLower) return;
        if (!map.has(lower)) {
          map.set(lower, { address: addr, roles: [] });
        }
        map.get(lower).roles.push(roleName);
      });
    });
    return Array.from(map.values());
  }, [roleMembers, tokenInfo.owner]);

  const filteredAdminLogs =
    actionFilter === "ALL"
      ? adminLogs
      : adminLogs.filter((l) => l.action === actionFilter);

  const actionColors = {
    FREEZE: "bg-rose-500/15 text-rose-300 border-rose-500/30",
    UNFREEZE: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
    MINT: "bg-sky-500/15 text-sky-300 border-sky-500/30",
    PAUSE: "bg-amber-500/15 text-amber-300 border-amber-500/30",
    UNPAUSE: "bg-indigo-500/15 text-indigo-300 border-indigo-500/30",
  };

  return (
    <div className="space-y-6">
      {/* KPI Stat Cards */}
      <div className="flex justify-end"><button className="rounded-xl border border-sky-700 px-4 py-2 text-sm text-sky-300" onClick={onWallets}>
        Tra cứu ví và sức chứa
      </button></div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Tổng nguồn cung (Total Supply)"
          value={formatToken(tokenInfo.totalSupply, tokenInfo.decimals, 2)}
          subtitle={`Tối đa (MAX_SUPPLY): ${formatToken(tokenInfo.maxSupply, tokenInfo.decimals, 0)} ${tokenInfo.symbol}`}
          icon={Coins}
          tone="sky"
        />
        <StatCard
          title="Tổng số ví nắm giữ (Holders)"
          value={activeWalletsCount}
          subtitle={`Tổng giao dịch On-chain: ${transfers.length}`}
          icon={Users}
          tone="indigo"
        />
        <StatCard
          title="Ví đang bị đóng băng"
          value={frozenAccounts.length}
          subtitle="Bị chặn gửi, nhận & allowance"
          icon={Snowflake}
          tone="rose"
        />
        <StatCard
          title="Trạng thái hệ thống"
          value={tokenInfo.paused ? "ĐANG TẠM DỪNG" : "HOẠT ĐỘNG"}
          subtitle={
            <span className="font-mono">
              Owner: {getAddressLabel(tokenInfo.owner) || shortenAddress(tokenInfo.owner)}
            </span>
          }
          icon={tokenInfo.paused ? ShieldAlert : ShieldCheck}
          tone={tokenInfo.paused ? "amber" : "emerald"}
          mono={false}
        />
      </div>

      {/* Token Analytics Panel (MAX_SUPPLY + Active/Frozen + Chart + Top Holders) */}
      <div className="p-6 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <BarChart3 className="w-5 h-5 text-sky-400" />
            <h2 className="text-base font-bold text-white">
              Thống kê Token Analytics
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-400 font-mono">
            <span>
              Tổng giao dịch: <strong className="text-white">{transfers.length}</strong>
            </span>
            <span>
              Khối lượng chuyển:{" "}
              <strong className="text-sky-300">
                {formatToken(analytics.transferVolume, tokenInfo.decimals, 2)}{" "}
                {tokenInfo.symbol}
              </strong>
            </span>
          </div>
        </div>

        {/* 2 Progress Bars: MAX_SUPPLY & Active vs Frozen */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-sky-300 font-medium">
                Nguồn cung đã phát hành ({analytics.supplyCapPercent.toFixed(1)}%)
              </span>
              <span className="text-slate-400 font-mono">
                Còn có thể Mint: {formatToken(analytics.remainingMintable, tokenInfo.decimals, 0)} {tokenInfo.symbol}
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-slate-900 overflow-hidden border border-slate-800">
              <div
                className="h-full bg-gradient-to-r from-sky-500 to-indigo-500 transition-all duration-500"
                style={{ width: `${Math.min(100, analytics.supplyCapPercent)}%` }}
              />
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-emerald-300 font-medium">
                Active: {(100 - analytics.frozenPercent).toFixed(2)}%
              </span>
              <span className="text-rose-300 font-medium">
                Frozen: {formatToken(analytics.frozenBalance, tokenInfo.decimals, 2)} {tokenInfo.symbol} ({analytics.frozenPercent.toFixed(2)}%)
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-slate-900 overflow-hidden border border-slate-800 flex">
              <div
                className="h-full bg-emerald-500 transition-all duration-500"
                style={{ width: `${Math.max(0, 100 - analytics.frozenPercent)}%` }}
              />
              {analytics.frozenPercent > 0 && (
                <div
                  className="h-full bg-rose-500 transition-all duration-500"
                  style={{ width: `${analytics.frozenPercent}%` }}
                />
              )}
            </div>
          </div>
        </div>

        {/* Transaction Volume Chart (Last 10 On-chain Transactions) */}
        {analytics.recentForChart.length > 0 && (
          <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-300">
                Biểu đồ giao dịch theo thời gian (10 giao dịch gần nhất)
              </span>
              <div className="flex items-center gap-3 text-[11px] text-slate-400">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-sm bg-emerald-400" /> Transfer
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-sm bg-sky-400" /> Mint
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-sm bg-amber-400" /> Burn
                </span>
              </div>
            </div>
            <div className="h-28 flex items-end gap-2 pt-2">
              {analytics.recentForChart.map((tx) => {
                const heightPct = Math.max(
                  12,
                  Number((tx.value * 100n) / analytics.maxTxValue)
                );
                const barColor =
                  tx.type === "Mint"
                    ? "bg-sky-500/80 hover:bg-sky-400"
                    : tx.type === "Burn"
                    ? "bg-amber-500/80 hover:bg-amber-400"
                    : "bg-emerald-500/80 hover:bg-emerald-400";
                return (
                  <button
                    key={tx.id}
                    type="button"
                    onClick={() => openTxExplorer(tx)}
                    title={`${tx.type}: ${formatToken(tx.value, tokenInfo.decimals)} ${tokenInfo.symbol} (Block #${tx.blockNumber})`}
                    className="flex-1 flex flex-col items-center gap-1 group h-full justify-end"
                  >
                    <div
                      className={`w-full max-w-[36px] rounded-t-md transition-all ${barColor}`}
                      style={{ height: `${heightPct}%` }}
                    />
                    <span className="text-[10px] font-mono text-slate-500 group-hover:text-slate-200">
                      #{tx.blockNumber}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Top Holders Breakdown */}
        {holders.length > 0 && (
          <div className="overflow-x-auto pt-1">
            <table className="w-full text-left text-xs">
              <thead className="text-slate-400 uppercase border-b border-slate-800">
                <tr>
                  <th className="py-2 pr-4">#</th>
                  <th className="py-2 pr-4">User / Địa chỉ Holder</th>
                  <th className="py-2 pr-4 text-right">Số dư</th>
                  <th className="py-2 pr-4 text-right">Tỷ lệ</th>
                  <th className="py-2 text-right">Trạng thái</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {holders.slice(0, 5).map((h, idx) => (
                  <tr key={h.address} className="hover:bg-slate-800/30">
                    <td className="py-2.5 pr-4 text-slate-500 font-mono">
                      {idx + 1}
                    </td>
                    <td className="py-2.5 pr-4">
                      <span className="font-semibold text-white mr-2">
                        {getAddressLabel(h.address) || "Ví chưa đặt tên"}
                      </span>
                      <span className="font-mono text-slate-400">
                        {shortenAddress(h.address, 6, 4)}
                      </span>
                    </td>
                    <td className="py-2.5 pr-4 text-right font-mono font-semibold text-white">
                      {formatToken(h.balance, tokenInfo.decimals, 2)}{" "}
                      <span className="text-slate-400">{tokenInfo.symbol}</span>
                    </td>
                    <td className="py-2.5 pr-4 text-right font-mono text-sky-300">
                      {h.sharePercent.toFixed(2)}%
                    </td>
                    <td className="py-2.5 text-right">
                      <StatusBadge status={h.isFrozen ? "frozen" : "active"} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Admin Controls: Mint & Emergency Pause */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Mint Token Card */}
        <div className="p-6 rounded-2xl bg-slate-900/80 border border-slate-800">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2.5">
              <PlusCircle className="w-5 h-5 text-sky-400" />
              <h2 className="text-base font-bold text-white">
                Phát hành thêm Token (Mint)
              </h2>
            </div>
            <span className="text-[11px] font-mono px-2.5 py-1 rounded-full bg-sky-500/10 text-sky-300 border border-sky-500/30">
              MINTER_ROLE
            </span>
          </div>

          <form onSubmit={handleMint} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">
                Tìm theo tên User hoặc địa chỉ nhận (để trống sẽ Mint vào ví hiện tại)
              </label>
              <AddressBookInput
                value={mintTo}
                onChange={setMintTo}
                placeholder={`Tìm tên User hoặc để trống (${shortenAddress(account)})`}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">
                Số lượng {tokenInfo.symbol} cần phát hành (giới hạn MAX_SUPPLY)
              </label>
              <input
                type="number"
                step="any"
                min="0"
                value={mintAmount}
                onChange={(e) => setMintAmount(e.target.value)}
                placeholder="VD: 50000"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700/80 text-sm font-mono text-white placeholder-slate-500 focus:outline-none focus:border-sky-500"
              />
            </div>
            <button
              type="submit"
              disabled={!userRoles.isMinter}
              className="w-full py-2.5 px-4 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-sm font-semibold transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <PlusCircle className="w-4 h-4" />
              {userRoles.isMinter
                ? `Phát hành ${tokenInfo.symbol} Token`
                : "Ví không có quyền MINTER_ROLE"}
            </button>
          </form>
        </div>

        {/* Emergency Pause Card */}
        <div className="p-6 rounded-2xl bg-slate-900/80 border border-slate-800 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2.5">
                <ShieldAlert className="w-5 h-5 text-amber-400" />
                <h2 className="text-base font-bold text-white">
                  Emergency Pause (Khẩn cấp toàn hệ thống)
                </h2>
              </div>
              <span className="text-[11px] font-mono px-2.5 py-1 rounded-full bg-amber-500/10 text-amber-300 border border-amber-500/30">
                PAUSER_ROLE
              </span>
            </div>

            <p className="text-sm text-slate-300 leading-relaxed mb-4">
              Khác với <strong className="text-rose-300">Freeze</strong> (khóa từng ví nghi vấn), cơ chế{" "}
              <strong className="text-amber-300">Emergency Pause</strong> cho phép tạm dừng toàn bộ hoạt động chuyển, cấp quyền, mint và burn trên toàn hệ thống khi phát hiện sự cố bảo mật nghiêm trọng.
            </p>

            <div
              className={`p-3.5 rounded-xl border text-sm mb-5 ${
                tokenInfo.paused
                  ? "bg-amber-500/10 border-amber-500/30 text-amber-200"
                  : "bg-emerald-500/10 border-emerald-500/30 text-emerald-200"
              }`}
            >
              Trạng thái hiện tại:{" "}
              <strong>
                {tokenInfo.paused
                  ? "HỆ THỐNG ĐANG TẠM DỪNG — Mọi giao dịch token đang bị chặn."
                  : "BÌNH THƯỜNG — Các ví không bị đóng băng có thể giao dịch."}
              </strong>
            </div>
          </div>

          <button
            onClick={togglePause}
            disabled={!userRoles.isPauser}
            className={`w-full py-2.5 px-4 rounded-xl text-sm font-semibold transition-colors flex items-center justify-center gap-2 disabled:opacity-50 ${
              tokenInfo.paused
                ? "bg-emerald-600 hover:bg-emerald-500 text-white"
                : "bg-amber-600 hover:bg-amber-500 text-white"
            }`}
          >
            {tokenInfo.paused ? (
              <>
                <PlayCircle className="w-4 h-4" />
                Mở lại hệ thống (Unpause)
              </>
            ) : (
              <>
                <PauseCircle className="w-4 h-4" />
                Tạm dừng khẩn cấp (Emergency Pause)
              </>
            )}
          </button>
        </div>
      </div>

      {/* Multi-Admin RBAC & Ownable2Step Panel (Mục 1.1 & 2.1) */}
      {(userRoles.isOwner || userRoles.isRoleAdmin) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Role-Based Multi-Admin */}
          {userRoles.isRoleAdmin && <div className="p-6 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-4">
            <div className="flex items-center gap-2.5">
              <KeyRound className="w-5 h-5 text-indigo-400" />
              <div>
                <h2 className="text-base font-bold text-white">
                  Phân quyền Multi-Admin (AccessControl)
                </h2>
                <p className="text-xs text-slate-400">
                  Cấp/thu hồi quyền MINTER, FREEZER, PAUSER để không phụ thuộc 1 ví duy nhất
                </p>
              </div>
            </div>

            <form onSubmit={handleGrantRole} className="space-y-3">
              <AddressBookInput
                value={roleTarget}
                onChange={setRoleTarget}
                excludeAddress={account}
                placeholder="Tìm tên User cần cấp quyền Admin..."
                compact
              />
              <div className="flex gap-2">
                <select
                  value={selectedRole}
                  onChange={(e) => setSelectedRole(e.target.value)}
                  className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs font-mono text-white focus:outline-none focus:border-indigo-500"
                >
                  <option value="FREEZER_ROLE">FREEZER_ROLE (Freeze/Unfreeze)</option>
                  <option value="MINTER_ROLE">MINTER_ROLE (Phát hành Token)</option>
                  <option value="PAUSER_ROLE">PAUSER_ROLE (Emergency Pause)</option>
                </select>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors"
                >
                  Cấp quyền
                </button>
              </div>
            </form>

            <div className="space-y-3 pt-3 border-t border-slate-800 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-300">
                  Danh sách Admin phụ đang hoạt động ({subAdmins.length})
                </span>
                <span className="text-[11px] text-slate-500">
                  Quyền quản lý vai trò · DEFAULT_ADMIN_ROLE
                </span>
              </div>

              {subAdmins.length === 0 ? (
                <div className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800/80 text-center text-slate-500">
                  Hiện chưa có Admin phụ nào được cấp quyền.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {subAdmins.map((sub) => (
                    <div
                      key={sub.address}
                      className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-bold text-white mr-2">
                            {getAddressLabel(sub.address) || "Admin phụ"}
                          </span>
                          <span className="font-mono text-slate-400">
                            {shortenAddress(sub.address, 8, 6)}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => revokeAllAdminRoles(sub.address, sub.roles)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-600/20 hover:bg-rose-600 text-rose-300 hover:text-white border border-rose-500/40 text-[11px] font-semibold transition-colors"
                        >
                          <Trash2 className="w-3 h-3" />
                          Hủy toàn bộ quyền
                        </button>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {sub.roles.map((rName) => (
                          <span
                            key={`${sub.address}-${rName}`}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-500/15 border border-indigo-500/30 font-mono text-[11px] text-indigo-200"
                          >
                            {rName}
                            <button
                              type="button"
                              onClick={() => revokeAdminRole(rName, sub.address)}
                              title={`Thu hồi ${rName}`}
                              className="text-rose-400 hover:text-rose-200 font-sans font-bold"
                            >
                              ×
                            </button>
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>}

          {/* Ownable2Step Safe Ownership Transfer */}
          {userRoles.isOwner && <div className="p-6 rounded-2xl bg-slate-900/80 border border-slate-800 flex flex-col justify-between space-y-4">
            <div className="space-y-3">
              <div className="flex items-center gap-2.5">
                <Crown className="w-5 h-5 text-amber-400" />
                <div>
                  <h2 className="text-base font-bold text-white">
                    Chuyển quyền Owner an toàn (Ownable2Step)
                  </h2>
                  <p className="text-xs text-slate-400">
                    Ví mới phải bấm Chấp nhận. Với hợp đồng đã cập nhật, sau khi bàn giao, ví cũ mất quyền quản lý vai trò, phát hành, đóng băng và tạm dừng.
                  </p>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-400">Owner hiện tại:</span>
                  <span className="font-mono text-white">
                    {getAddressLabel(tokenInfo.owner) || shortenAddress(tokenInfo.owner)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Pending Owner:</span>
                  <span className="font-mono text-amber-300">
                    {tokenInfo.pendingOwner &&
                    tokenInfo.pendingOwner !== ethers.ZeroAddress
                      ? `${getAddressLabel(tokenInfo.pendingOwner) || ""} (${shortenAddress(tokenInfo.pendingOwner)})`
                      : "Chưa có đề xuất"}
                  </span>
                </div>
              </div>
            </div>

            <form onSubmit={handleTransferOwnership} className="space-y-3">
              <AddressBookInput
                value={newOwnerAddr}
                onChange={setNewOwnerAddr}
                excludeAddress={account}
                placeholder="Tìm tên User làm Owner mới..."
                compact
              />
              <button
                type="submit"
                className="w-full py-2.5 px-4 rounded-xl bg-amber-600/90 hover:bg-amber-500 text-white text-xs sm:text-sm font-semibold transition-colors"
              >
                Đề xuất chuyển quyền Owner (Bước 1/2)
              </button>
            </form>
          </div>}
        </div>
      )}

      {/* Activity Tables: Recent Transfers & Admin Activity Log */}
      <div className="rounded-2xl bg-slate-900/80 border border-slate-800 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setLogTab("transfers")}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-semibold transition-colors ${
                logTab === "transfers"
                  ? "bg-sky-500/20 text-sky-300 border border-sky-500/30"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Activity className="w-4 h-4" />
              Giao dịch Token gần đây ({transfers.length})
            </button>
            <button
              onClick={() => setLogTab("adminLogs")}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-semibold transition-colors ${
                logTab === "adminLogs"
                  ? "bg-indigo-500/20 text-indigo-300 border border-indigo-500/30"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <History className="w-4 h-4" />
              Admin Activity Log ({adminLogs.length})
            </button>
          </div>

          {logTab === "adminLogs" && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              {["ALL", "FREEZE", "UNFREEZE", "MINT", "PAUSE", "UNPAUSE", "GRANT_ROLE", "REVOKE_ROLE", "PROPOSE_OWNER", "CHANGE_OWNER"].map((f) => (
                <button
                  key={f}
                  onClick={() => setActionFilter(f)}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                    actionFilter === f
                      ? "bg-slate-700 text-white"
                      : "bg-slate-950 text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="overflow-x-auto">
          {logTab === "transfers" ? (
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-950/60 text-xs uppercase text-slate-400">
                <tr>
                  <th className="px-6 py-3">Loại</th>
                  <th className="px-6 py-3">Từ User (From)</th>
                  <th className="px-6 py-3">Đến User (To)</th>
                  <th className="px-6 py-3 text-right">Số lượng</th>
                  <th className="px-6 py-3">Thời gian</th>
                  <th className="px-6 py-3">Explorer</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {transfers.length === 0 ? (
                  <tr>
                    <td colSpan="6" className="px-6 py-10 text-center text-slate-500">
                      Chưa có giao dịch token nào được ghi nhận.
                    </td>
                  </tr>
                ) : (
                  transfers.slice(0, 25).map((tx) => (
                    <tr key={tx.id} className="hover:bg-slate-800/40 transition-colors">
                      <td className="px-6 py-3.5">
                        <span
                          className={`px-2 py-0.5 rounded-md text-xs font-semibold border ${
                            tx.type === "Mint"
                              ? "bg-sky-500/15 text-sky-300 border-sky-500/30"
                              : tx.type === "Burn"
                              ? "bg-amber-500/15 text-amber-300 border-amber-500/30"
                              : "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                          }`}
                        >
                          {tx.type}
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
                        <span className="text-slate-400 text-xs">{tokenInfo.symbol}</span>
                      </td>
                      <td className="px-6 py-3.5 text-xs text-slate-400">
                        {formatTimestamp(tx.timestamp)}
                      </td>
                      <td className="px-6 py-3.5 font-mono text-xs">
                        <button
                          onClick={() => openTxExplorer(tx)}
                          className="inline-flex items-center gap-1 text-sky-400 hover:text-sky-300"
                        >
                          {shortenAddress(tx.txHash, 8, 6)}
                          <ArrowUpRight className="w-3 h-3" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-950/60 text-xs uppercase text-slate-400">
                <tr>
                  <th className="px-6 py-3">Hành động</th>
                  <th className="px-6 py-3">Đối tượng</th>
                  <th className="px-6 py-3">Chi tiết / Lý do</th>
                  <th className="px-6 py-3">Admin</th>
                  <th className="px-6 py-3">Thời gian</th>
                  <th className="px-6 py-3">Explorer</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filteredAdminLogs.length === 0 ? (
                  <tr>
                    <td colSpan="6" className="px-6 py-10 text-center text-slate-500">
                      Chưa có nhật ký thao tác Admin nào.
                    </td>
                  </tr>
                ) : (
                  filteredAdminLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-800/40 transition-colors">
                      <td className="px-6 py-3.5">
                        <span
                          className={`px-2 py-0.5 rounded-md text-xs font-semibold border ${
                            actionColors[log.action] || "bg-slate-800 text-slate-300"
                          }`}
                        >
                          {log.action}
                        </span>
                      </td>
                      <td className="px-6 py-3.5 text-xs">
                        {ethers.isAddress(log.target) ? (
                          <>
                            {getAddressLabel(log.target) && (
                              <div className="font-semibold text-white">
                                {getAddressLabel(log.target)}
                              </div>
                            )}
                            <div className="font-mono text-slate-400">
                              {shortenAddress(log.target)}
                            </div>
                          </>
                        ) : (
                          <span className="text-slate-200">{log.target}</span>
                        )}
                      </td>
                      <td className="px-6 py-3.5 text-xs text-slate-300 max-w-xs">
                        {log.detail}
                      </td>
                      <td className="px-6 py-3.5 text-xs text-slate-300">
                        {getAddressLabel(log.admin) || shortenAddress(log.admin)}
                      </td>
                      <td className="px-6 py-3.5 text-xs text-slate-400">
                        {formatTimestamp(log.timestamp)}
                      </td>
                      <td className="px-6 py-3.5 font-mono text-xs">
                        <button
                          onClick={() => openTxExplorer(log)}
                          className="inline-flex items-center gap-1 text-sky-400 hover:text-sky-300"
                        >
                          {shortenAddress(log.txHash, 8, 6)}
                          <ArrowUpRight className="w-3 h-3" />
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
