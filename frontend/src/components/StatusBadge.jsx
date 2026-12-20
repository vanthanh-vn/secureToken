import React from "react";
import { ShieldCheck, Snowflake, PauseCircle, Crown, User } from "lucide-react";

export function StatusBadge({ status, size = "sm" }) {
  const sizeClass =
    size === "lg"
      ? "px-3.5 py-1.5 text-sm gap-2"
      : "px-2.5 py-0.5 text-xs gap-1.5";

  const configs = {
    active: {
      cls: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
      icon: ShieldCheck,
      label: "Hoạt động bình thường",
    },
    frozen: {
      cls: "bg-rose-500/15 text-rose-300 border-rose-500/30",
      icon: Snowflake,
      label: "Đã bị đóng băng",
    },
    paused: {
      cls: "bg-amber-500/15 text-amber-300 border-amber-500/30",
      icon: PauseCircle,
      label: "Hệ thống tạm dừng",
    },
    admin: {
      cls: "bg-indigo-500/20 text-indigo-300 border-indigo-400/30",
      icon: Crown,
      label: "ADMIN",
    },
    user: {
      cls: "bg-sky-500/15 text-sky-300 border-sky-400/30",
      icon: User,
      label: "USER",
    },
  };

  const cfg = configs[status] || configs.active;
  const Icon = cfg.icon;

  return (
    <span
      className={`inline-flex items-center font-semibold rounded-full border ${cfg.cls} ${sizeClass}`}
    >
      <Icon className={size === "lg" ? "w-4 h-4" : "w-3.5 h-3.5"} />
      {cfg.label}
    </span>
  );
}
