import React from "react";

const TONE_MAP = {
  sky: {
    iconBg: "bg-sky-500/15 text-sky-400",
    value: "text-white",
  },
  indigo: {
    iconBg: "bg-indigo-500/15 text-indigo-400",
    value: "text-white",
  },
  rose: {
    iconBg: "bg-rose-500/15 text-rose-400",
    value: "text-rose-300",
  },
  emerald: {
    iconBg: "bg-emerald-500/15 text-emerald-400",
    value: "text-emerald-300",
  },
  amber: {
    iconBg: "bg-amber-500/15 text-amber-400",
    value: "text-amber-300",
  },
};

export function StatCard({
  title,
  value,
  subtitle,
  icon: Icon,
  tone = "sky",
  mono = true,
}) {
  const colors = TONE_MAP[tone] || TONE_MAP.sky;

  return (
    <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 shadow-lg hover:border-slate-700/80 transition-colors">
      <div className="flex items-center justify-between mb-3">
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
          {title}
        </span>
        {Icon && (
          <div className={`p-2 rounded-lg ${colors.iconBg}`}>
            <Icon className="w-4 h-4" />
          </div>
        )}
      </div>
      <p
        className={`text-2xl font-bold ${colors.value} ${
          mono ? "font-mono" : ""
        }`}
      >
        {value}
      </p>
      {subtitle && (
        <div className="text-xs text-slate-400 mt-1">{subtitle}</div>
      )}
    </div>
  );
}
