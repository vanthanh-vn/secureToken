import React from "react";
import { CheckCircle2, AlertTriangle, Loader2, X } from "lucide-react";

export function Toast({ toast, onClose }) {
  if (!toast) return null;

  const styles = {
    success: "bg-emerald-950/95 border-emerald-500/40 text-emerald-100",
    error: "bg-rose-950/95 border-rose-500/40 text-rose-100",
    loading: "bg-slate-900/95 border-sky-500/40 text-sky-100",
  };

  const Icon =
    toast.type === "success"
      ? CheckCircle2
      : toast.type === "error"
      ? AlertTriangle
      : Loader2;

  return (
    <div className="fixed bottom-5 right-5 z-50 max-w-md w-full animate-in fade-in slide-in-from-bottom-4">
      <div
        className={`flex items-start gap-3 p-4 rounded-xl border shadow-2xl backdrop-blur-md ${
          styles[toast.type] || styles.loading
        }`}
      >
        <Icon
          className={`w-5 h-5 mt-0.5 shrink-0 ${
            toast.type === "loading" ? "animate-spin text-sky-400" : ""
          } ${toast.type === "success" ? "text-emerald-400" : ""} ${
            toast.type === "error" ? "text-rose-400" : ""
          }`}
        />
        <div className="flex-1 text-sm">
          {toast.title && <p className="font-semibold mb-0.5">{toast.title}</p>}
          <p className="text-slate-200/90 leading-relaxed break-words">
            {toast.message}
          </p>
        </div>
        {toast.type !== "loading" && (
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-white transition-colors"
            aria-label="Đóng thông báo"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
}
