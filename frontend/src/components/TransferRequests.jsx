import React, { useEffect, useRef, useState } from "react";
import { api } from "../utils/api";

import { requestTransaction, transferStatus } from "../utils/history";
import { useWeb3 } from "../context/Web3Context";

export function TransferRequests({ revision, resume, busy, onConfirmed, onHistory }) {
  const { openTxExplorer } = useWeb3();
  const [rows, setRows] = useState([]);
  const [input, setInput] = useState("");
  const [query, setQuery] = useState("");
  const [reload, setReload] = useState(0);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const tracked = useRef(new Set());
  const updateBalance = useRef(onConfirmed);
  updateBalance.current = onConfirmed;
  useEffect(() => {
    let active = true, running = false, timer;
    async function load() {
      if (running) return;
      running = true;
      clearTimeout(timer);
      try {
        const { requests } = await api("transfer-requests", query ? { requestId: query } : {});
        if (!active) return;
        setError("");
        setRows(requests);
        let confirmed = false;
        for (const row of requests) {
          if (["waiting", "preparing", "submitted"].includes(row.status)) tracked.current.add(row.requestId);
          else if (tracked.current.delete(row.requestId) && row.status === "confirmed") confirmed = true;
        }
        if (confirmed) updateBalance.current?.();
        if (requests.some(r => ["waiting", "preparing", "submitted"].includes(r.status))) timer = setTimeout(load, 5000);
      } catch (err) {
        if (active) setError("Chưa cập nhật được kết quả. " + err.message);
      } finally {
        running = false;
        if (active) setLoading(false);
      }
    }
    setLoading(true);
    setRows([]);
    load();
    window.addEventListener("online", load);
    window.addEventListener("focus", load);
    return () => {
      active = false;
      clearTimeout(timer);
      window.removeEventListener("online", load);
      window.removeEventListener("focus", load);
    };
  }, [query, revision, reload]);

  return <section className="p-5 rounded-2xl border border-slate-800 bg-slate-900 space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-bold">Yêu cầu chuyển SEC của bạn</h3>
      {onHistory && <button onClick={onHistory} className="text-sm text-sky-300">Xem và lọc lịch sử ví</button>}
    </div>
    <form className="flex flex-wrap gap-2" onSubmit={e => {
      e.preventDefault(); setQuery(input.trim()); setReload(n => n + 1);
    }}>
      <input aria-label="Mã yêu cầu chuyển SEC" placeholder="Mã yêu cầu trong email OTP" value={input}
        onChange={e => setInput(e.target.value)} className="flex-1 min-w-40 rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm"/>
      <button className="rounded-lg bg-sky-700 px-3 py-2 text-sm">Tra kết quả</button>
      {query && <button type="button" onClick={() => { setQuery(""); setInput(""); }} className="text-sm text-sky-300">Xem gần đây</button>}
    </form>
    {error && <p role="alert" className="text-sm text-amber-300">{error}</p>}
    {loading ? <p role="status">Đang tra cứu…</p> : !error && !rows.length &&
      <p className="text-sm text-slate-400">{query ? "Không tìm thấy yêu cầu này trong ví của bạn." : "Chưa có yêu cầu chuyển SEC."}</p>}
    {!loading && rows.map(row => <article key={row.requestId} className="rounded-xl p-3 bg-slate-950 text-xs space-y-1.5">
      <div className="flex flex-wrap justify-between gap-2"><strong>{row.amount} SEC</strong>
        <span className={row.status === "confirmed" ? "text-emerald-300" : "text-slate-300"}>{transferStatus[row.status]}</span></div>
      <p>{new Date(row.createdAt).toLocaleString("vi-VN")}</p>
      <p className="break-all">Từ {row.from}</p><p className="break-all">Đến {row.to}</p>
      <p className="break-all">Mã yêu cầu · {row.requestId}</p>
      {row.hash && <p className="break-all">Mã giao dịch · {row.hash}</p>}
      <button onClick={() => openTxExplorer(requestTransaction(row))} className="mr-4 text-sky-300">Xem chi tiết</button>
      {row.canVerify && resume && <button disabled={busy} onClick={() => resume(row.requestId)} className="text-sky-300">Nhập OTP cho yêu cầu này</button>}
    </article>)}
  </section>;
}
