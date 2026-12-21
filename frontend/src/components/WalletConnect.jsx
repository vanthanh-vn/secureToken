import React, { useState } from "react";
import {
  Shield,
  User,
  Lock,
  UserPlus,
  LogIn,
  ArrowRight,
  Snowflake,
  KeyRound,
  PauseCircle,
  Eye,
  EyeOff,
} from "lucide-react";
import { useOtp } from "./OtpDialog";
import { GoogleAccountButton } from "./GoogleAccountButton";
import { useWeb3 } from "../context/Web3Context";

export function WalletConnect() {
  const { finishLogin, showToast } = useWeb3();
  const { start, dialog, busy: isConnecting } = useOtp(result => {
    if (!result.passwordChanged) return finishLogin(result);
    setAuthTab("login");
    setLoginUsername(email);
    setLoginPassword("");
    setRegPassword("");
    setRegConfirmPassword("");
    showToast("success", "Đã đổi mật khẩu", "Hãy đăng nhập bằng mật khẩu mới.");
  });
  const [email, setEmail] = useState("");

  const [authTab, setAuthTab] = useState("login"); // "login" | "register"

  // Login form state
  const [loginUsername, setLoginUsername] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [showLoginPwd, setShowLoginPwd] = useState(false);

  // Register form state
  const [regDisplayName, setRegDisplayName] = useState("");
  const [regUsername, setRegUsername] = useState("");
  const [regPassword, setRegPassword] = useState("");
  const [regConfirmPassword, setRegConfirmPassword] = useState("");
  const [showRegPwd, setShowRegPwd] = useState(false);

  const handleLogin = (e) => {
    e.preventDefault();
    start("login", { username: loginUsername, password: loginPassword });
  };

  const handleRegister = (e) => {
    e.preventDefault();
    if (regPassword !== regConfirmPassword) {
      showToast("error", "Mật khẩu không khớp", "Vui lòng nhập lại mật khẩu xác nhận.");
      return;
    }
    if (authTab === "reset") start("reset", { email, password: regPassword });
    else start("register", { displayName: regDisplayName, email, username: regUsername, password: regPassword });
  };

  return (
    <div className="max-w-5xl mx-auto mt-6 sm:mt-12">
      {dialog}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        {/* Left Hero Column */}
        <div className="lg:col-span-5 space-y-6">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-sky-500/10 border border-sky-500/30 text-sky-300 text-xs font-semibold">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            ERC-20 Token Management Platform
          </div>

          <div className="space-y-3">
            <div className="flex items-center gap-3.5">
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-sky-500 via-indigo-500 to-violet-600 flex items-center justify-center shadow-xl shadow-sky-500/25 shrink-0">
                <Shield className="w-7 h-7 text-white" />
              </div>
              <div>
                <h1 className="text-3xl font-extrabold tracking-tight text-white">
                  SecureToken{" "}
                  <span className="text-sky-400 font-mono text-2xl">SEC</span>
                </h1>
                <p className="text-xs text-slate-400">
                  Hệ thống quản lý Token bảo mật trên Blockchain
                </p>
              </div>
            </div>

            <p className="text-sm text-slate-300 leading-relaxed">
              Phát hành, chuyển khoản và kiểm soát an toàn tài sản số chuẩn{" "}
              <strong className="text-white">ERC-20</strong> với cơ chế đóng
              băng tài khoản tức thì và nhật ký minh bạch trực tiếp trên Smart
              Contract.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 gap-3">
            <div className="p-3.5 rounded-2xl bg-slate-900/70 border border-slate-800/90 flex items-start gap-3">
              <div className="p-2 rounded-xl bg-rose-500/15 text-rose-400 shrink-0">
                <Snowflake className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs font-bold text-white">
                  Freezable Account (Code 1–4)
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Chặn gửi, nhận &amp; Allowance khi ví bị xâm nhập, giữ nguyên số dư.
                </p>
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-900/70 border border-slate-800/90 flex items-start gap-3">
              <div className="p-2 rounded-xl bg-indigo-500/15 text-indigo-400 shrink-0">
                <KeyRound className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs font-bold text-white">
                  Multi-Admin RBAC &amp; Ownable2Step
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Phân quyền MINTER, FREEZER, PAUSER và chuyển quyền Owner 2 bước.
                </p>
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-900/70 border border-slate-800/90 flex items-start gap-3">
              <div className="p-2 rounded-xl bg-amber-500/15 text-amber-400 shrink-0">
                <PauseCircle className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs font-bold text-white">
                  Emergency Pause &amp; Analytics
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Tạm dừng toàn hệ thống khi khẩn cấp, theo dõi biểu đồ &amp; Explorer.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Right Auth Card: Clean Login / Register */}
        <div className="lg:col-span-7 p-6 sm:p-8 rounded-3xl bg-slate-900/90 border border-slate-800 shadow-2xl space-y-6">
          {/* Tab Switcher */}
          <div className="grid grid-cols-2 gap-1.5 p-1.5 rounded-2xl bg-slate-950 border border-slate-800">
            <button
              type="button"
              onClick={() => setAuthTab("login")}
              className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-all ${
                authTab === "login"
                  ? "bg-sky-500/20 text-sky-300 border border-sky-500/30 shadow-sm"
                  : "text-slate-400 hover:text-slate-200 border border-transparent"
              }`}
            >
              <LogIn className="w-4 h-4" />
              Đăng nhập
            </button>
            <button
              type="button"
              onClick={() => setAuthTab("register")}
              className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 transition-all ${
                authTab === "register"
                  ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 shadow-sm"
                  : "text-slate-400 hover:text-slate-200 border border-transparent"
              }`}
            >
              <UserPlus className="w-4 h-4" />
              Tạo tài khoản mới
            </button>
          </div>

          {authTab !== "reset" && <GoogleAccountButton register={authTab === "register"} busy={isConnecting || Boolean(dialog)}
            onCredential={credential => start("google", { credential, register: authTab === "register" })} />}
          {authTab === "login" ? (
            <form onSubmit={handleLogin} className="space-y-5">
              <div>
                <h2 className="text-xl font-bold text-white">
                  Đăng nhập hệ thống
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  Nhập mật khẩu tài khoản SecureToken. Bạn sẽ nhận mã xác minh qua Gmail.
                </p>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Gmail hoặc tên đăng nhập
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required maxLength={74}
                      value={loginUsername}
                      onChange={(e) => setLoginUsername(e.target.value)}
                      placeholder="Gmail hoặc tên đăng nhập"
                      autoComplete="username"
                      className="w-full pl-10 pr-4 py-3 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-sky-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Mật khẩu
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type={showLoginPwd ? "text" : "password"}
                      required maxLength={128}
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="Nhập mật khẩu..."
                      autoComplete="current-password"
                      className="w-full pl-10 pr-10 py-3 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-sky-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowLoginPwd((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
                    >
                      {showLoginPwd ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={isConnecting}
                className="w-full py-3.5 px-6 rounded-2xl bg-gradient-to-r from-sky-500 via-indigo-500 to-indigo-600 hover:from-sky-400 hover:to-indigo-500 text-white text-sm font-bold shadow-xl shadow-sky-500/20 transition-all inline-flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {isConnecting ? (
                  "Đang gửi mã…"
                ) : (
                  <>
                    Nhận mã đăng nhập
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
              <button type="button" className="text-sm text-sky-300" onClick={() => setAuthTab("reset")}>Quên mật khẩu?</button>
            </form>
          ) : authTab === "reset" ? (
            <form onSubmit={handleRegister} className="space-y-4">
              <h2 className="text-xl font-bold text-white">Đặt lại mật khẩu</h2>
              <p className="text-sm text-slate-400">Nhập Gmail đã đăng ký bằng mật khẩu. Bạn sẽ xác nhận thay đổi bằng OTP.</p>
              <label className="block text-sm">Gmail đã đăng ký
                <input required type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)}
                  className="mt-1 w-full rounded-xl bg-slate-950 border border-slate-700 p-3" />
              </label>
              <label className="block text-sm">Mật khẩu mới
                <input required type="password" minLength={8} maxLength={128} autoComplete="new-password"
                  value={regPassword} onChange={e => setRegPassword(e.target.value)}
                  className="mt-1 w-full rounded-xl bg-slate-950 border border-slate-700 p-3" />
              </label>
              <label className="block text-sm">Nhập lại mật khẩu mới
                <input required type="password" minLength={8} maxLength={128} autoComplete="new-password"
                  value={regConfirmPassword} onChange={e => setRegConfirmPassword(e.target.value)}
                  className="mt-1 w-full rounded-xl bg-slate-950 border border-slate-700 p-3" />
              </label>
              <button disabled={isConnecting} className="w-full bg-sky-600 rounded-xl py-3 font-semibold">
                {isConnecting ? "Đang gửi mã…" : "Nhận mã đặt lại mật khẩu"}
              </button>
            </form>
          ) : (
            <form onSubmit={handleRegister} className="space-y-5">
              <div>
                <h2 className="text-xl font-bold text-white">
                  Tạo tài khoản mới
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  Xác minh Gmail bằng OTP để nhận ví SEC của bạn.
                </p>
              </div>

              <label className="block text-xs font-medium text-slate-300">
                Địa chỉ Gmail nhận OTP
                <input type="email" required autoComplete="email" maxLength={74}
                  value={email} onChange={e => setEmail(e.target.value)}
                  placeholder="tenban@gmail.com"
                  className="mt-1.5 w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500" />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Họ tên / Tên hiển thị
                  </label>
                  <input
                    type="text"
                    required
                    value={regDisplayName}
                    onChange={(e) => setRegDisplayName(e.target.value)}
                    placeholder="VD: Nguyễn Văn Nam"
                    maxLength={32}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Tên đăng nhập
                  </label>
                  <input
                    type="text"
                    required minLength={3}
                    value={regUsername}
                    onChange={(e) => setRegUsername(e.target.value)}
                    placeholder="VD: namnv"
                    maxLength={24}
                    autoComplete="username"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm font-mono text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Mật khẩu (ít nhất 8 ký tự)
                  </label>
                  <div className="relative">
                    <input
                      type={showRegPwd ? "text" : "password"}
                      required minLength={8} maxLength={128}
                      value={regPassword}
                      onChange={(e) => setRegPassword(e.target.value)}
                      placeholder="Nhập mật khẩu..."
                      autoComplete="new-password"
                      className="w-full pl-3.5 pr-9 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowRegPwd((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
                    >
                      {showRegPwd ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Nhập lại mật khẩu
                  </label>
                  <input
                    type={showRegPwd ? "text" : "password"}
                    value={regConfirmPassword}
                    onChange={(e) => setRegConfirmPassword(e.target.value)}
                    placeholder="Xác nhận mật khẩu..."
                    autoComplete="new-password"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isConnecting}
                className="w-full py-3.5 px-6 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 text-white text-sm font-bold shadow-xl shadow-emerald-500/20 transition-all inline-flex items-center justify-center gap-2 disabled:opacity-60"
              >
                <UserPlus className="w-4 h-4" />
                {isConnecting ? "Đang gửi mã…" : "Nhận mã đăng ký"}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
