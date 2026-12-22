import React, { useEffect, useState } from "react";
import { api } from "../utils/api";
import { useWeb3 } from "../context/Web3Context";
import { shortenAddress } from "../utils/format";

const actions = { mint: "Phát hành SEC", freezeAccount: "Đóng băng ví", unfreezeAccount: "Mở khóa ví",
  grantRole: "Cấp quyền", revokeRole: "Thu hồi quyền", pause: "Tạm dừng hệ thống", unpause: "Tiếp tục hệ thống",
  transferOwnership: "Đề nghị chuyển quyền Owner", acceptOwnership: "Nhận quyền Owner" };
const statuses = { confirmed: "Đã xác nhận", failed: "Thất bại", submitted: "Chờ biên nhận", unverified: "Chưa xác minh kết quả" };
const button = "rounded-lg border border-slate-700 px-3 py-1.5 text-sm text-sky-300 disabled:opacity-40";

export function AdminAudit({ wallet, revision }) {
  const { openTxExplorer } = useWeb3();
  const [onlyWallet, setOnlyWallet] = useState(true);
  const [pages, setPages] = useState([]);
  const before = pages.at(-1);
  const scope = onlyWallet && wallet ? wallet : undefined;
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    let timer;
    async function load() {
      try {
        const page = await api("admin-audit", { wallet: scope, before }, controller.signal);
        if (controller.signal.aborted) return;
        setResult(page); setError("");
        if (page.entries.some(e => e.status === "submitted")) timer = setTimeout(load, 5000);
      } catch (err) { if (!controller.signal.aborted) setError(err.message); }
    }
    setResult(null); setError(""); load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [scope, before, revision]);
  return <section className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900 p-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h3 className="font-semibold">Nhật ký thao tác quản trị</h3>
      {wallet && <label className="text-sm"><input type="checkbox" checked={onlyWallet}
        onChange={e => { setOnlyWallet(e.target.checked); setPages([]); }}/> Chỉ ví đang chọn</label>}
    </div>
    {error && <p role="alert" className="text-amber-300">{error}</p>}
    {!result && !error && <p role="status">Đang đọc nhật ký…</p>}
    {result && !result.entries.length && <p className="text-sm text-slate-400">Chưa có thao tác quản trị được ghi trong phạm vi này.</p>}
    {!!result?.entries.length && <div className="overflow-x-auto"><table className="w-full text-left text-sm">
      <thead className="text-xs text-slate-400"><tr>{["Thời điểm", "Quản trị viên", "Thao tác", "Ví liên quan", "Kết quả", "Giao dịch"].map(h =>
        <th key={h} className="px-2 py-2">{h}</th>)}</tr></thead>
      <tbody>{result.entries.map(row => <tr key={row.id} className="border-t border-slate-800">
        <td className="p-2">{new Date(row.createdAt).toLocaleString("vi-VN")}</td>
        <td className="p-2" title={row.actor}>@{row.username}<small className="block font-mono">{shortenAddress(row.actor)}</small></td>
        <td className="p-2">{actions[row.method]}</td><td className="p-2" title={row.target || ""}>{row.target ? shortenAddress(row.target) : "Hệ thống"}</td>
        <td className="p-2">{statuses[row.status]}</td>
        <td className="p-2">{row.hash ? <button title={row.hash} className="text-sky-300" onClick={() => openTxExplorer({
          txHash: row.hash, from: row.actor, to: row.target, detail: actions[row.method],
        })}>{shortenAddress(row.hash)}</button> : "Chưa có mã"}</td>
      </tr>)}</tbody>
    </table></div>}
    {(before || result?.next) && <div className="flex items-center gap-2">
      <button className={button} disabled={!before} onClick={() => setPages(p => p.slice(0,-1))}>Trước</button>
      <span className="text-xs">Trang {pages.length + 1}</span>
      <button className={button} disabled={!result?.next} onClick={() => setPages(p => [...p, result.next])}>Sau</button>
    </div>}
  </section>;
}
