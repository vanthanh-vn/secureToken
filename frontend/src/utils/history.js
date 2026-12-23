import { parseEther } from "ethers";

export const transferStatus = {
  waiting: "Chờ OTP", preparing: "Đã nhận OTP · đang chuẩn bị",
  submitted: "Đang đối chiếu với blockchain", confirmed: "Đã chuyển SEC",
  failed: "Chuyển không thành công", expired: "OTP đã hết hạn", cancelled: "Đã hủy",
};

export function requestTransaction(request) {
  return { id: request.requestId, requestId: request.requestId, actor: request.actor,
    from: request.from, to: request.to, value: parseEther(request.amount), type: "Transfer",
    createdAt: request.createdAt, status: request.status, txHash: request.hash };
}

export function mergeHistory(events, requests) {
  const rows = events.map(event => ({ ...event, status: "confirmed" }));
  const byHash = new Map();
  for (const row of rows) {
    const key = row.txHash.toLowerCase();
    if (!byHash.has(key)) byHash.set(key, []);
    byHash.get(key).push(row);
  }
  for (const request of requests) {
    const tx = requestTransaction(request);
    const match = byHash.get(tx.txHash?.toLowerCase())?.find(event => !event.requestId &&
      event.from.toLowerCase() === tx.from.toLowerCase() && event.to.toLowerCase() === tx.to.toLowerCase() &&
      event.value === tx.value && event.type === "Transfer");
    if (match) Object.assign(match, { requestId: tx.requestId, actor: tx.actor, createdAt: tx.createdAt });
    else rows.push(tx);
  }
  return rows.sort((a, b) => historyTime(b) - historyTime(a));
}

export const historyTime = tx => tx.createdAt ?? (tx.timestamp || 0) * 1000;

export function indexTransferActors(transactions, contractAddress, actors) {
  for (const tx of transactions) {
    if (tx.to?.toLowerCase() === contractAddress.toLowerCase()) actors.set(tx.hash, tx.from);
  }
}

export function inDateRange(time, start, end) {
  if (!start && !end) return true;
  if (!time) return false;
  const day = new Date(time);
  const local = [day.getFullYear(), String(day.getMonth() + 1).padStart(2, "0"),
    String(day.getDate()).padStart(2, "0")].join("-");
  return (!start || local >= start) && (!end || local <= end);
}

export function matchesTransfer(tx, filters, account, label) {
  const { type, status, start, end, search } = filters;
  if (!inDateRange(historyTime(tx), start, end) || (status && tx.status !== status)) return false;
  const me = account.toLowerCase();
  if (type === "SENT" && tx.from.toLowerCase() !== me) return false;
  if (type === "RECEIVED" && tx.to.toLowerCase() !== me) return false;
  if (type === "DELEGATED" && (!tx.actor || tx.actor.toLowerCase() === tx.from.toLowerCase())) return false;
  if (["Transfer", "Mint", "Burn"].includes(type) && tx.type !== type) return false;
  const term = search.trim().toLowerCase();
  return !term || [tx.from, tx.to, tx.actor, tx.txHash, tx.requestId, label(tx.from), label(tx.to)]
    .some(value => value?.toLowerCase().includes(term));
}
