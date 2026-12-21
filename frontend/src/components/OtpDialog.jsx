import React, { useEffect, useRef, useState } from "react";
import { MailCheck } from "lucide-react";
import { api } from "../utils/api";
import { useWeb3 } from "../context/Web3Context";

export function useOtp(onSuccess, onCancel) {
  const { showToast } = useWeb3();
  const [challenge, setChallenge] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submitting = useRef(false);

  async function start(action, body) {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      const isTransfer = action === "transfer" || challenge?.kind === "transfer";
      const result = await api(action, body, isTransfer ? AbortSignal.timeout(45000) : undefined);
      if (result.id) setChallenge(result);
      else {
        await onSuccess(result);
        setChallenge(null);
      }
    } catch (err) {
      const message = err.message || "Không kết nối được máy chủ.";
      if (challenge) setError(challenge.kind === "transfer" && (err instanceof TypeError || err.name === "TimeoutError")
        ? "Mất kết nối. Khi có mạng, bấm Tra kết quả để kiểm tra yêu cầu này." : message);
      else showToast("error", action === "google" ? "Chưa thể tiếp tục với Google" : "Không thể gửi OTP", message);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  async function lookup() {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    try {
      const { requests } = await api("transfer-requests", { requestId: challenge.requestId });
      const row = requests[0];
      if (!row) setError("Không tìm thấy yêu cầu trong ví này.");
      else if (row.status === "waiting") setError(row.canVerify
        ? "Máy chủ vẫn đang chờ OTP. Bạn có thể xác nhận lại yêu cầu này." : "Mã OTP không còn trong phiên này.");
      else { setChallenge(null); await onSuccess(row); }
    } catch { setError("Chưa tra được kết quả. Kiểm tra kết nối rồi thử lại."); }
    finally { submitting.current = false; setBusy(false); }
  }

  const dialog = challenge && (
    <OtpDialog key={challenge.id} challenge={challenge} error={error} busy={busy} lookup={lookup}
      verify={code => start("verify", { id: challenge.id, code })}
      resend={() => start("resend", { id: challenge.id })}
      close={() => {
        api("cancel", { id: challenge.id }).then(result => onCancel?.(result)).catch(() => {});
        setChallenge(null);
      }} />
  );
  return { start, dialog, busy };
}

function OtpDialog({ challenge, error, busy, verify, resend, close, lookup }) {
  const ref = useRef(null);
  const [code, setCode] = useState("");
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const modal = ref.current;
    modal.showModal();
    const start = Date.now();
    const timer = setInterval(() => setElapsed(Math.floor((Date.now() - start) / 1000)), 1000);
    return () => { clearInterval(timer); modal.close(); };
  }, []);
  const remaining = Math.max(0, challenge.expiresIn - elapsed);
  const wait = Math.max(0, challenge.resendIn - elapsed);
  const transferring = challenge.kind === "transfer";
  return (
    <dialog ref={ref} aria-labelledby="otp-title"
      onCancel={e => { e.preventDefault(); if (!busy) close(); }}
      className="m-auto w-[calc(100%_-_2rem)] max-w-md rounded-3xl border border-slate-700 bg-slate-900 p-6 text-slate-100 shadow-2xl backdrop:bg-slate-950/80">
      <form className="space-y-4" onSubmit={e => { e.preventDefault(); verify(code); }}>
        <MailCheck className="text-sky-400" size={30} />
        <h2 id="otp-title" className="text-xl font-bold">{challenge.title}</h2>
        <p className="text-sm text-slate-300">
          {challenge.kind === "admin" ? "Mã 2FA đã gửi đến Gmail quản trị " : "Mã OTP đã gửi đến "}
          <strong>{challenge.destination}</strong>. Kiểm tra thông tin trước khi xác nhận.
        </p>
        <pre className="whitespace-pre-wrap break-all text-xs leading-6 bg-slate-950 p-3 rounded-xl text-sky-200">{challenge.details}</pre>
        <label className="block text-sm">
          Mã xác nhận 6 chữ số
          <input autoFocus inputMode="numeric" autoComplete="one-time-code"
            value={code} onChange={e => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
            required pattern="[0-9]{6}" placeholder="000000" disabled={busy}
            className="mt-2 w-full text-center text-2xl tracking-[0.4em] font-mono rounded-xl bg-slate-950 border border-slate-700 py-3 focus:outline-sky-500" />
        </label>
        <div className="flex justify-between text-xs text-slate-300">
          <span>{remaining ? "Còn " + Math.floor(remaining / 60) + ":" + String(remaining % 60).padStart(2, "0") : "Mã đã hết hạn"}</span>
          <button type="button" disabled={busy || wait > 0 || !remaining}
            className="text-sky-300 disabled:text-slate-500" onClick={resend}>
            Gửi lại mã {wait > 0 && "(" + wait + "s)"}
          </button>
        </div>
        {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
        {transferring && <button type="button" onClick={lookup} disabled={busy} className="text-sm text-sky-300">Tra kết quả yêu cầu này</button>}
        {!remaining && <p className="text-sm text-amber-300">{transferring ? "Mã đã hết hạn. Hãy tra kết quả nếu bạn đã bấm xác nhận." : "Bấm Hủy và gửi yêu cầu mới để nhận mã khác."}</p>}
        <div className="flex gap-3">
          <button type="button" disabled={busy} onClick={close} className="rounded-xl px-4 py-3 bg-slate-800 text-sm">Hủy</button>
          <button type="submit" disabled={busy || !remaining || code.length !== 6}
            className="flex-1 rounded-xl py-3 bg-sky-600 disabled:opacity-50 text-sm font-semibold">
            {busy ? "Đang xử lý…" : transferring ? "Xác nhận chuyển SEC" : "Xác nhận mã"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
