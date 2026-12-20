import React, { useState, useEffect, useRef } from "react";
import { AlertCircle, Crown } from "lucide-react";
import { Web3Provider, useWeb3 } from "./context/Web3Context";
import { Navbar } from "./components/Navbar";
import { WalletConnect } from "./components/WalletConnect";
import { TxExplorerModal } from "./components/TxExplorerModal";
import { Toast } from "./components/Toast";
import { AdminDashboard } from "./pages/AdminDashboard";
import { FreezeManagement } from "./pages/FreezeManagement";
import { UserWallet } from "./pages/UserWallet";
import { TransactionHistory } from "./pages/TransactionHistory";

function MainApp() {
  const {
    account,
    isAdmin,
    userRoles,
    tokenInfo,
    contractAddress,
    contractDeployed,
    refreshData,
    acceptOwnership2Step,
    toast,
    clearToast,
  } = useWeb3();

  const [activeTab, setActiveTab] = useState("wallet");
  const prevIsAdminRef = useRef(false);

  // Role-based routing:
  // - User (!isAdmin) can access User Wallet and Transaction History
  // - Admin switching from User/disconnected lands on Admin Dashboard by default
  useEffect(() => {
    if (!account || !tokenInfo.owner) return;

    if (!isAdmin) {
      setActiveTab((prev) => (prev === "history" ? "history" : "wallet"));
    } else if (!prevIsAdminRef.current) {
      setActiveTab("admin");
    }
    prevIsAdminRef.current = isAdmin;
  }, [account, isAdmin, tokenInfo.owner]);

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar activeTab={activeTab} setActiveTab={setActiveTab} />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {!account ? (
          <WalletConnect />
        ) : !contractDeployed ? (
          /* Contract Not Deployed / Wrong Network Helper */
          <div className="max-w-2xl mx-auto mt-8 p-7 rounded-3xl bg-slate-900/90 border border-amber-500/30 shadow-2xl space-y-5">
            <div className="flex items-start gap-3">
              <AlertCircle className="w-6 h-6 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-lg font-bold text-white">
                  Không tìm thấy Smart Contract trên mạng hiện tại
                </h2>
                <p className="text-sm text-slate-400 mt-1">
                  Bạn đã kết nối thành công tới{" "}
                  <strong className="text-slate-200">
                    Local Node
                  </strong>
                  , nhưng chưa tìm thấy Contract tại địa chỉ hiện tại. Hãy chọn
                  đúng mạng hoặc deploy lại Contract:
                </p>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 font-mono text-xs text-slate-300 space-y-1.5">
              <p className="text-slate-500">
                # Khởi chạy Hardhat Local Node &amp; deploy Contract:
              </p>
              <p className="text-emerald-300">
                Terminal 1: cd blockchain &amp;&amp; npm run node
              </p>
              <p className="text-sky-300">
                Terminal 2: cd blockchain &amp;&amp; npm run deploy:local
              </p>
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                onClick={() => refreshData()}
                className="px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-sm font-semibold transition-colors"
              >
                Thử tải lại Contract
              </button>
            </div>

          </div>
        ) : (
          /* Active Page (Role-guarded) */
          <>
            {userRoles.isPendingOwner && (
              <div className="mb-6 p-4 rounded-2xl bg-indigo-500/15 border border-indigo-400/40 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 text-sm text-indigo-100">
                  <Crown className="w-5 h-5 text-indigo-300 shrink-0" />
                  <span>
                    Ví hiện tại đang được đề xuất làm{" "}
                    <strong>Owner mới (Ownable2Step)</strong>. Bấm nút bên phải để xác nhận nhận quyền quản trị.
                  </span>
                </div>
                <button
                  onClick={acceptOwnership2Step}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs sm:text-sm font-semibold transition-colors"
                >
                  Chấp nhận quyền Owner (Accept Ownership)
                </button>
              </div>
            )}
            {activeTab === "admin" && isAdmin && <AdminDashboard />}
            {activeTab === "freeze" && userRoles.isFreezer && <FreezeManagement />}
            {activeTab === "history" && <TransactionHistory />}
            {(activeTab === "wallet" ||
              (!isAdmin && activeTab !== "history")) && <UserWallet />}
          </>
        )}
      </main>

      <footer className="border-t border-slate-800/70 py-4 text-center text-xs text-slate-500">
        SecureToken (SEC) — ERC-20 Freezable, Pausable, Ownable2Step &amp; Multi-Admin
        {contractAddress && (
          <span className="ml-2 font-mono text-slate-400">
            | Contract: {contractAddress}
          </span>
        )}
      </footer>

      <TxExplorerModal />
      <Toast toast={toast} onClose={clearToast} />
    </div>
  );
}

export default function App() {
  return (
    <Web3Provider>
      <MainApp />
    </Web3Provider>
  );
}
