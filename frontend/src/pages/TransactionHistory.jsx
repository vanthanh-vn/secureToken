import React, { useEffect, useMemo, useState } from "react";
import { History } from "lucide-react";
import { useWeb3 } from "../context/Web3Context";
import { api } from "../utils/api";
import { formatTimestamp, formatToken, shortenAddress } from "../utils/format";
import { historyTime, inDateRange, matchesTransfer, mergeHistory, transferStatus } from "../utils/history";

const empty = { search: "", type: "", status: "", start: "", end: "" };
const types = { Transfer: "Chuyển SEC", SENT: "Gửi đi", RECEIVED: "Nhận vào", DELEGATED: "Theo hạn mức",
  Mint: "Phát hành", Burn: "Đốt token" };
const control = "block mt-1 w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white";
const smallButton = "px-3 py-2 rounded-lg border border-slate-700 text-sm text-sky-300 disabled:opacity-40";

function useRequestHistory(account, revision) {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true, running = false, timer;
    const controller = new AbortController();
    async function load() {
      if (running) return;
      running = true;
      clearTimeout(timer);
      try {
        const rows = [];
        let before;
        do {
          const page = await api("transfer-history", { before }, controller.signal);
          if (!active) return;
          rows.push(...page.requests);
          before = page.next;
        } while (before);
        setRequests(rows);
        setError("");
        if (rows.some(r => ["submitted", "waiting", "preparing"].includes(r.status))) timer = setTimeout(load, 7000);
      } catch {
        if (active) setError("Chưa cập nhật được các yêu cầu chuyển SEC. Hãy thử Làm mới.");
      } finally {
        running = false;
        if (active) setLoading(false);
      }
    }
    setLoading(true);
    load();
    window.addEventListener("focus", load);
    window.addEventListener("online", load);
    return () => {
      active = false;
      controller.abort();
      clearTimeout(timer);
      window.removeEventListener("focus", load);
      window.removeEventListener("online", load);
    };
  }, [account, revision]);
  return { requests, loading, error };
}

export function TransactionHistory({ personal }) {
  const { account, isAdmin, tokenInfo, transfers, freezeHistory, getAddressLabel, openTxExplorer, refreshData } = useWeb3();
  const [tab, setTab] = useState("transfers");
  const [mine, setMine] = useState(Boolean(personal));
  const [filters, setFilters] = useState(empty);
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const { requests, loading, error } = useRequestHistory(account, revision);
  const isToken = tab === "transfers";
  const global = isAdmin && !mine;
  const isMine = address => address?.toLowerCase() === account.toLowerCase();
  const merged = useMemo(() => mergeHistory(transfers, requests), [transfers, requests]);
  const tokens = merged.filter(t => global || [t.actor, t.from, t.to].some(isMine));
  const freezes = freezeHistory.filter(t => global || isMine(t.account));
  const invalid = filters.start && filters.end && filters.start > filters.end;
  const term = filters.search.trim().toLowerCase();
  const filtered = isToken ? tokens.filter(t => matchesTransfer(t, filters, account, getAddressLabel)) :
    freezes.filter(t => inDateRange(t.timestamp * 1000, filters.start, filters.end) &&
      (!filters.type || filters.type === t.action) && (!term ||
        [t.txHash, t.account, t.admin, t.reason, getAddressLabel(t.account), getAddressLabel(t.admin)]
          .some(value => value?.toLowerCase().includes(term))));
  const pages = Math.max(1, Math.ceil(filtered.length / 20));
  const current = Math.min(page, pages);
  const rows = filtered.slice((current - 1) * 20, current * 20);
  function filter(key, value) {
    setFilters(previous => ({ ...previous, [key]: value }));
    setPage(1);
  }
  function changeTab(next) {
    setTab(next);
    setFilters(prev => ({ ...prev, type: "", status: "" }));
    setPage(1);
  }
  function wallet(address) {
    return <span title={address}>{getAddressLabel(address) && <span className="block">{getAddressLabel(address)}</span>}
      <span className="font-mono text-xs text-slate-400">{shortenAddress(address)}</span></span>;
  }
  function kind(tx) {
    if (tx.type !== "Transfer") return types[tx.type];
    if (tx.actor && tx.actor.toLowerCase() !== tx.from.toLowerCase()) return types.DELEGATED;
    if (isMine(tx.from) && isMine(tx.to)) return "Chuyển nội bộ";
    return isMine(tx.from) ? types.SENT : isMine(tx.to) ? types.RECEIVED : types.Transfer;
  }
  return <div className="space-y-5">
    <section className="p-5 rounded-2xl bg-slate-900 border border-slate-800 space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-bold"><History className="w-5 text-sky-400"/>
          {global ? "Lịch sử giao dịch hệ thống" : "Lịch sử ví của tôi"}</h2>
        <button className={smallButton} onClick={() => { setRevision(n => n + 1); refreshData(); }}>Làm mới</button>
      </header>
      <div className="flex flex-wrap items-center gap-3">
        {[["transfers", "Giao dịch SEC"], ["freeze", "Đóng băng / Mở khóa"]].map(([id, name]) =>
          <button key={id} aria-pressed={tab === id} onClick={() => changeTab(id)}
            className={smallButton + (tab === id ? " bg-sky-900/50" : "")}>{name}</button>)}
        {isAdmin && <label className="text-sm text-slate-300"><input type="checkbox" checked={mine}
          onChange={e => { setMine(e.target.checked); setPage(1); }}/> Chỉ ví của tôi</label>}
      </div>
      {global && isToken && <p className="text-xs text-slate-400">Giao dịch toàn mạng và yêu cầu OTP của ví đang đăng nhập.</p>}
      <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 text-xs text-slate-300">
        <label>Từ ngày<input className={control} type="date" value={filters.start} max={filters.end || undefined}
          onChange={e => filter("start", e.target.value)}/></label>
        <label>Đến hết ngày<input className={control} type="date" value={filters.end} min={filters.start || undefined}
          onChange={e => filter("end", e.target.value)}/></label>
        <label>Loại giao dịch<select className={control} value={filters.type} onChange={e => filter("type", e.target.value)}>
          <option value="">Tất cả loại</option>{Object.entries(isToken ? types : { FREEZE: "Đóng băng", UNFREEZE: "Mở khóa" })
            .map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
        {isToken && <label>Trạng thái<select className={control} value={filters.status} onChange={e => filter("status", e.target.value)}>
          <option value="">Tất cả trạng thái</option>{Object.entries(transferStatus).map(([id, name]) =>
            <option key={id} value={id}>{id === "confirmed" ? "Đã xác nhận" : name}</option>)}</select></label>}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <input aria-label="Tìm trong lịch sử" className={control + " flex-1 min-w-48"} type="search" value={filters.search}
          placeholder={isToken ? "Tên, địa chỉ ví, mã yêu cầu hoặc mã giao dịch" : "Ví, lý do hoặc mã giao dịch"}
          onChange={e => filter("search", e.target.value)}/>
        <button className={smallButton} onClick={() => { setFilters(empty); setPage(1); }}>Xóa bộ lọc</button>
      </div>
      {invalid && <p role="alert" className="text-amber-300">Ngày kết thúc phải bằng hoặc sau ngày bắt đầu.</p>}
      {isToken && (filters.start || filters.end) && !invalid &&
        <p className="text-xs text-slate-400">Lọc theo ngày tạo yêu cầu trên máy bạn. Giao dịch chỉ có trên blockchain dùng ngày ghi block.</p>}
    </section>
    <section className="rounded-2xl bg-slate-900 border border-slate-800 overflow-hidden">
      {isToken && error && <p role="alert" className="p-3 text-amber-300">{error}</p>}
      {isToken && loading && <p role="status" className="p-3 text-slate-400">Đang cập nhật lịch sử…</p>}
      <div className="overflow-x-auto"><table className="w-full text-left text-sm">
        <thead className="bg-slate-950 text-slate-400"><tr>{(isToken ?
          ["Thời gian", "Loại", "Từ ví", "Đến ví", "Số lượng", "Trạng thái", ""] :
          ["Thời gian", "Sự kiện", "Ví mục tiêu", "Quản trị viên", "Lý do", ""]).map(h =>
            <th key={h} className="px-4 py-3 whitespace-nowrap">{h || <span className="sr-only">Chi tiết</span>}</th>)}</tr></thead>
        <tbody className="divide-y divide-slate-800">{rows.map(tx => <tr key={tx.id}
          onClick={() => openTxExplorer(tx)} className="cursor-pointer hover:bg-slate-800/60">
          <td className="px-4 py-3 text-xs">{formatTimestamp(historyTime(tx) / 1000)}</td>
          {isToken ? <>
            <td className="px-4">{kind(tx)}</td><td className="px-4">{wallet(tx.from)}</td><td className="px-4">{wallet(tx.to)}</td>
            <td className="px-4 whitespace-nowrap font-mono">{formatToken(tx.value, tokenInfo.decimals)} {tokenInfo.symbol}</td>
            <td className={"px-4 " + (tx.status === "confirmed" ? "text-emerald-300" : "text-slate-300")}>
              {tx.status === "confirmed" ? "Đã xác nhận" : transferStatus[tx.status]}</td>
          </> : <>
            <td className="px-4">{tx.action === "FREEZE" ? "Đóng băng" : "Mở khóa"}</td>
            <td className="px-4">{wallet(tx.account)}</td><td className="px-4">{wallet(tx.admin)}</td>
            <td className="px-4">{tx.reasonCode > 0 && "#" + tx.reasonCode + " "}{tx.reason}</td>
          </>}
          <td className="px-4"><button className="text-sky-300 whitespace-nowrap" onClick={e => {
            e.stopPropagation(); openTxExplorer(tx);
          }}>Xem chi tiết</button></td>
        </tr>)}</tbody>
      </table></div>
      {!rows.length && !(isToken && loading) && !invalid &&
        <p className="p-6 text-center text-slate-400">Không có giao dịch phù hợp với bộ lọc.</p>}
      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 px-4 py-3 text-xs text-slate-400">
        <span>{filtered.length} kết quả · Trang {current}/{pages}</span><div className="flex gap-2">
          <button className={smallButton} disabled={current === 1} onClick={() => setPage(current - 1)}>Trước</button>
          <button className={smallButton} disabled={current === pages} onClick={() => setPage(current + 1)}>Sau</button>
        </div>
      </footer>
    </section>
  </div>;
}
