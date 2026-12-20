import React, { useState } from "react";
import {
  X,
  ExternalLink,
  Copy,
  Check,
  CheckCircle2,
  XCircle,
  Loader2,
  Blocks,
} from "lucide-react";
import { useWeb3 } from "../context/Web3Context";
import { formatToken, formatTimestamp } from "../utils/format";

export function TxExplorerModal() {
  const { explorerTx, closeTxExplorer, chainId, tokenInfo, getAddressLabel } =
    useWeb3();
  const [copied, setCopied] = useState(false);

  if (!explorerTx) return null;

  const isSepolia = chainId === 11155111;
  const etherscanUrl = isSepolia
    ? `https://sepolia.etherscan.io/tx/${explorerTx.txHash}`
    : null;

  const handleCopy = async () => {
    await navigator.clipboard.writeText(explorerTx.txHash);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const fromAddr = explorerTx.from || explorerTx.admin || explorerTx.receipt?.from;
  const toAddr = explorerTx.to || explorerTx.account || explorerTx.target || explorerTx.receipt?.to;
  const fromLabel = getAddressLabel(fromAddr);
  const toLabel = getAddressLabel(toAddr);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm"
      onClick={closeTxExplorer}
    >
      <div
        className="w-full max-w-xl rounded-2xl bg-slate-900 border border-slate-700/80 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-950/60">
          <div className="flex items-center gap-2.5">
            <Blocks className="w-5 h-5 text-sky-400" />
            <div>
              <h3 className="text-sm font-bold text-white">
                Blockchain Explorer — Chi tiết giao dịch
              </h3>
              <p className="text-[11px] text-slate-400">
                {chainId === 31337
                  ? "Hardhat Localhost (Chain ID: 31337)"
                  : chainId === 1337
                  ? "Ganache Local (Chain ID: 1337)"
                  : isSepolia
                  ? "Ethereum Sepolia Testnet (11155111)"
                  : `Chain #${chainId}`}
              </p>
            </div>
          </div>
          <button
            onClick={closeTxExplorer}
            className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-4 text-xs">
          {/* Tx Hash */}
          <div>
            <span className="text-slate-400 block mb-1">Transaction Hash</span>
            <div className="flex items-center gap-2 bg-slate-950 p-2.5 rounded-xl border border-slate-800">
              <code className="font-mono text-sky-300 break-all flex-1">
                {explorerTx.txHash}
              </code>
              <button
                onClick={handleCopy}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 shrink-0"
                title="Copy Tx Hash"
              >
                {copied ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>

          {/* Status & Block */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800">
              <span className="text-slate-400 block mb-1">Trạng thái</span>
              {explorerTx.loadingReceipt ? (
                <span className="inline-flex items-center gap-1.5 text-sky-300">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" /> Đang tải...
                </span>
              ) : explorerTx.receipt?.status === "Failed" ? (
                <span className="inline-flex items-center gap-1 text-rose-400 font-semibold">
                  <XCircle className="w-3.5 h-3.5" /> Failed
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Confirmed
                </span>
              )}
            </div>

            <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800">
              <span className="text-slate-400 block mb-1">Block Number</span>
              <span className="font-mono text-white font-semibold">
                #{explorerTx.receipt?.blockNumber || explorerTx.blockNumber || "—"}
              </span>
            </div>

            <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 col-span-2 sm:col-span-1">
              <span className="text-slate-400 block mb-1">Gas Used</span>
              <span className="font-mono text-white font-semibold">
                {explorerTx.receipt?.gasUsed
                  ? Number(explorerTx.receipt.gasUsed).toLocaleString("en-US")
                  : "—"}
              </span>
            </div>
          </div>

          {/* From / To */}
          <div className="space-y-2.5 p-3.5 rounded-xl bg-slate-950/70 border border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-slate-400">Từ ví (From):</span>
              <div className="text-right">
                {fromLabel && (
                  <span className="mr-2 px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 font-semibold">
                    {fromLabel}
                  </span>
                )}
                <span className="font-mono text-slate-200 break-all">
                  {fromAddr || "—"}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
              <span className="text-slate-400">Đến ví / Mục tiêu (To):</span>
              <div className="text-right">
                {toLabel && (
                  <span className="mr-2 px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-300 font-semibold">
                    {toLabel}
                  </span>
                )}
                <span className="font-mono text-slate-200 break-all">
                  {toAddr || "—"}
                </span>
              </div>
            </div>

            {explorerTx.value !== undefined && (
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
                <span className="text-slate-400">Số lượng Token:</span>
                <span className="font-mono text-sm font-bold text-white">
                  {formatToken(explorerTx.value, tokenInfo.decimals)}{" "}
                  <span className="text-sky-400">{tokenInfo.symbol}</span>
                </span>
              </div>
            )}

            {explorerTx.detail && (
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
                <span className="text-slate-400">Chi tiết / Lý do:</span>
                <span className="text-slate-200 text-right">{explorerTx.detail}</span>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
              <span className="text-slate-400">Thời gian:</span>
              <span className="text-slate-300">
                {formatTimestamp(explorerTx.timestamp)}
              </span>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-slate-800 bg-slate-950/60 flex items-center justify-between">
          {etherscanUrl ? (
            <a
              href={etherscanUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-400 hover:text-sky-300"
            >
              Xem trên Sepolia Etherscan
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          ) : (
            <span className="text-[11px] text-slate-500">
              Mạng Local — dữ liệu đọc trực tiếp từ RPC Node
            </span>
          )}
          <button
            onClick={closeTxExplorer}
            className="px-4 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
}
