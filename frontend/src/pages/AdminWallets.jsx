import React, { useEffect, useState } from "react";
import { ethers } from "ethers";
import { useWeb3 } from "../context/Web3Context";
import { api } from "../utils/api";
import { AdminAudit } from "../components/AdminAudit";
import { formatTimestamp, formatToken, shortenAddress } from "../utils/format";

const states = { system: "Ví hệ thống", assigned: "Đã cấp", available: "Còn cấp được", reserved: "Dành riêng" };
const box = "rounded-2xl border border-slate-800 bg-slate-900 p-5";
const button = "rounded-lg border border-slate-700 px-3 py-2 text-sm text-sky-300";

export function AdminWallets() {
  const { tokenInfo, transfers, adminLogs, openTxExplorer, refreshData } = useWeb3();
  const [query, setQuery] = useState("");
  const [address, setAddress] = useState("");
  const [revision, setRevision] = useState(0);
  const [slots, setSlots] = useState(null);
  const [detail, setDetail] = useState(null);
  const [inventoryError, setInventoryError] = useState("");
  const [detailError, setDetailError] = useState("");
  const [limit, setLimit] = useState(10);
  useEffect(() => {
    const controller = new AbortController();
    setInventoryError(""); setSlots(null);
    api("admin-wallets", {}, controller.signal).then(result => {
      if (!controller.signal.aborted) setSlots(result.slots);
    }).catch(err => { if (!controller.signal.aborted) setInventoryError(err.message); });
    return () => controller.abort();
  }, [revision]);
  useEffect(() => {
    const controller = new AbortController();
    setDetail(null); setDetailError(""); setLimit(10);
    if (address) api("admin-wallet-detail", { address }, controller.signal).then(result => {
      if (!controller.signal.aborted) setDetail(result);
    }).catch(err => { if (!controller.signal.aborted) setDetailError(err.message); });
    return () => controller.abort();
  }, [address, revision]);
  const term = query.trim().toLowerCase();
  const matches = (slots || []).filter(s => [s.address, s.username, s.displayName].some(v => v?.toLowerCase().includes(term)));
  const validAddress = ethers.isAddress(query.trim()) && query.trim() !== ethers.ZeroAddress;
  const selected = slots?.find(s => s.address === address);
  const counts = Object.fromEntries(Object.keys(states).map(key => [key, slots?.filter(s => s.state === key).length]));
  const activity = address ? [...transfers, ...adminLogs].filter(row =>
    [row.from, row.to, row.actor, row.account, row.admin, row.target].some(a => a?.toLowerCase() === address.toLowerCase()))
    .sort((a,b) => b.blockNumber - a.blockNumber) : [];

  return <div className="space-y-5">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-xl font-bold">Quản trị ví</h2>
      <button className={button} onClick={() => { setRevision(n => n + 1); refreshData(); }}>Làm mới</button>
    </header>
    {inventoryError && <p role="alert" className="text-amber-300">{inventoryError}</p>}
    <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {Object.entries(states).map(([key, label]) => <div key={key} className={box}>
        <div className="text-xs text-slate-400">{label}</div><strong className="text-2xl">{counts[key] ?? "—"}</strong>
      </div>)}
    </section>
    {slots && counts.available <= 2 && <p role="status" className="rounded-xl bg-amber-950 p-3 text-amber-200">
      {counts.available === 0 ? "Đã hết ví để đăng ký tài khoản mới." : "Sắp hết ví thử nghiệm. Số ví còn cấp được: " + counts.available}
    </p>}
    <div className="grid gap-4 lg:grid-cols-[minmax(15rem,1fr)_2fr]">
      <section className={box}>
        <label className="text-sm font-semibold">Tìm ví
          <input value={query} onChange={e => setQuery(e.target.value)} type="search"
            placeholder="Tên, tài khoản hoặc địa chỉ ví" className="mt-2 w-full rounded-lg bg-slate-950 p-3 text-sm"/>
        </label>
        <div className="mt-3 max-h-96 space-y-1 overflow-y-auto">
          {matches.map(s => <button key={s.address} aria-pressed={address === s.address} onClick={() => setAddress(s.address)}
            className={"block w-full rounded-lg p-2 text-left text-sm " + (address === s.address ? "bg-sky-950" : "hover:bg-slate-800")}>
            <strong>{s.displayName || "Ví #" + s.idx}</strong> · {states[s.state]}
            <span className="block font-mono text-xs text-slate-400">{shortenAddress(s.address)} {s.username && "· @" + s.username}</span>
          </button>)}
          {validAddress && !matches.length && <button className={button} onClick={() => setAddress(ethers.getAddress(query.trim()))}>Tra địa chỉ trên blockchain</button>}
          {!slots && !inventoryError && <p role="status">Đang tải danh sách ví…</p>}
          {slots && !matches.length && !validAddress && <p className="text-sm text-slate-400">Không tìm thấy ví phù hợp.</p>}
        </div>
      </section>
      <section className={box + " space-y-3"}>
        <h3 className="font-semibold">Chi tiết ví {selected?.displayName}</h3>
        {!address && <p className="text-sm text-slate-400">Chọn ví để xem số dư, quyền và trạng thái đóng băng.</p>}
        {address && <p className="break-all font-mono text-sm">{address}</p>}
        {detailError && <p role="alert" className="text-amber-300">{detailError}</p>}
        {detail?.address === address ? <>
          <p className="text-xl font-bold">{formatToken(detail.balance, tokenInfo.decimals, Number(tokenInfo.decimals))} {tokenInfo.symbol}</p>
          <p>Vai trò · {detail.roles.join(", ") || "Người dùng"}</p>
          <p>Trạng thái · {detail.frozen ? "Đã đóng băng" : "Đang hoạt động"}</p>
          {detail.freeze && <div className="space-y-1 rounded-lg bg-slate-950 p-3 text-sm">
            <p>Lý do #{detail.freeze.code} · {detail.freeze.reason}</p>
            <p className="break-all">Đóng băng bởi {detail.freeze.admin}</p><p>{formatTimestamp(detail.freeze.timestamp)}</p>
            <p className="break-words">Ghi chú nội bộ · {detail.freeze.note || "Chưa có"}</p>
            <button className={button} onClick={() => openTxExplorer({ account: address, admin: detail.freeze.admin,
              timestamp: detail.freeze.timestamp, detail: detail.freeze.reason, txHash: detail.freeze.hash })}>Xem giao dịch đóng băng</button>
          </div>}
          <h4 className="pt-2 font-semibold">Hoạt động liên quan ({activity.length})</h4>
          {!activity.length && <p className="text-sm text-slate-400">Chưa có hoạt động được ghi nhận.</p>}
          {activity.slice(0,limit).map(row => <button key={row.id} className="flex w-full justify-between gap-2 border-t border-slate-800 py-2 text-left text-sm" onClick={() => openTxExplorer(row)}>
            <span>{row.action || row.type} · {formatTimestamp(row.timestamp)}</span><span className="text-sky-300">{shortenAddress(row.txHash)}</span>
          </button>)}
          {activity.length > limit && <button className={button} onClick={() => setLimit(n => n + 10)}>Xem thêm</button>}
        </> : address && !detailError && <p role="status">Đang đọc thông tin ví…</p>}
      </section>
    </div>
    <AdminAudit key={address} wallet={address} revision={revision} />
  </div>;
}
