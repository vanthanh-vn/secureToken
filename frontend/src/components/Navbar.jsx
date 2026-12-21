import React from "react";
import {
  Shield,
  LayoutDashboard,
  Snowflake,
  Wallet,
  History,
  RefreshCw,
  LogOut,
} from "lucide-react";
import { useWeb3 } from "../context/Web3Context";
import { shortenAddress } from "../utils/format";
import { StatusBadge } from "./StatusBadge";

export function Navbar({ activeTab, setActiveTab }) {
  const {
    currentUser,
    account,
    chainId,
    isAdmin,
    userRoles,
    isRefreshing,
    contractDeployed,
    restoring,
    disconnectWallet,
    refreshData,
  } = useWeb3();

  const allNavItems = [
    { id: "admin", label: "Dashboard Admin", icon: LayoutDashboard, visible: isAdmin },
    { id: "admin-wallets", label: "Quản trị ví", icon: Wallet, visible: isAdmin },
    { id: "freeze", label: "Quản lý Đóng băng", icon: Snowflake, visible: userRoles.isFreezer },
    { id: "wallet", label: "User Wallet", icon: Wallet, visible: true },
    { id: "history", label: "Lịch sử giao dịch", icon: History, visible: true },
  ];

  const navItems = account && contractDeployed && !restoring ? allNavItems.filter((item) => item.visible) : [];

  const networkLabel =
    chainId === 31337
      ? "SecureToken Local (31337)"
      : chainId === 1337
      ? "Ganache Local (1337)"
      : chainId === 11155111
      ? "Sepolia Testnet"
      : chainId
      ? `Chain #${chainId}`
      : "Chưa kết nối";

  return (
    <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-slate-950/85 backdrop-blur-xl">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-4 py-3.5">
          {/* Brand */}
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-sky-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-sky-500/20">
              <Shield className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-bold tracking-tight text-white">
                  SecureToken
                </h1>
                <span className="px-2 py-0.5 text-[11px] font-mono font-semibold rounded-md bg-sky-500/15 text-sky-300 border border-sky-500/30">
                  SEC
                </span>
              </div>
              <p className="text-xs text-slate-400">
                ERC-20 Freezable Management System
              </p>
            </div>
          </div>

          {/* Navigation Tabs */}
          {navItems.length > 0 && (
            <nav className="flex flex-wrap items-center gap-1 bg-slate-900/90 p-1 rounded-xl border border-slate-800">
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => setActiveTab(item.id)}
                    className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-medium transition-all ${
                      isActive
                        ? "bg-sky-500/20 text-sky-300 border border-sky-500/30 shadow-sm"
                        : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/70 border border-transparent"
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          )}

          {/* Wallet Controls */}
          <div className="flex items-center gap-2">
            {account ? (
              <>
                <button
                  onClick={() => refreshData()}
                  disabled={isRefreshing}
                  title="Làm mới dữ liệu Blockchain"
                  className="p-2 rounded-lg border border-slate-800 bg-slate-900 hover:bg-slate-800 text-slate-300 transition-colors disabled:opacity-50"
                >
                  <RefreshCw
                    className={`w-4 h-4 ${isRefreshing ? "animate-spin" : ""}`}
                  />
                </button>

                <span
                  title="Mạng Blockchain đang kết nối"
                  className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-900 border border-slate-800 text-slate-300 hover:border-sky-500/40 transition-colors"
                >
                  <span className="w-2 h-2 rounded-full bg-emerald-400" />
                  {networkLabel}
                </span>

                <StatusBadge status={isAdmin ? "admin" : "user"} />

                <div className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700/80 text-xs flex items-center gap-2">
                  <span className="font-semibold text-white">
                    {currentUser?.displayName || "Tài khoản"}
                  </span>
                  {currentUser?.username && (
                    <span className="text-slate-400 font-mono">
                      @{currentUser.username}
                    </span>
                  )}
                  <span className="hidden sm:inline font-mono text-sky-400">
                    ({shortenAddress(account, 5, 4)})
                  </span>
                </div>

                <button
                  onClick={disconnectWallet}
                  title="Đăng xuất / Đổi tài khoản"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-800 bg-slate-900 hover:bg-rose-950/60 hover:border-rose-500/40 text-xs text-slate-300 hover:text-rose-300 transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Đăng xuất</span>
                </button>
              </>
            ) : (
              <span className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs text-slate-400">
                Chưa đăng nhập
              </span>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
