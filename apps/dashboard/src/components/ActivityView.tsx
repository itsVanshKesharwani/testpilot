import React, { useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  CheckCircle2,
  FlaskConical,
  Info,
  Play,
  Radio,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { useStore } from "../store";
import type { ActivityEntry } from "../types";
import { Chip, EmptyState, Kicker, cx } from "./ui";
import { shortTime } from "../lib/util";

const KIND_META: Record<
  ActivityEntry["kind"],
  { label: string; color: string; bg: string; icon: LucideIcon }
> = {
  plan: { label: "plan", color: "#8b7cff", bg: "rgba(139,124,255,0.12)", icon: FlaskConical },
  approve: { label: "approve", color: "#35f08a", bg: "rgba(53,240,138,0.1)", icon: ShieldCheck },
  apply: { label: "apply", color: "#35f08a", bg: "rgba(53,240,138,0.1)", icon: Sparkles },
  start: { label: "start", color: "#ffc53d", bg: "rgba(255,197,61,0.1)", icon: Play },
  traffic: { label: "traffic", color: "#7ec8ff", bg: "rgba(126,200,255,0.1)", icon: Radio },
  results: { label: "results", color: "#35f08a", bg: "rgba(53,240,138,0.1)", icon: CheckCircle2 },
  error: { label: "error", color: "#ff6b4a", bg: "rgba(255,107,74,0.1)", icon: XCircle },
  info: { label: "info", color: "#98a1b0", bg: "rgba(152,161,176,0.1)", icon: Info },
};

const FILTERS: ("all" | ActivityEntry["kind"])[] = [
  "all",
  "plan",
  "approve",
  "apply",
  "start",
  "traffic",
  "results",
  "error",
];

/** A live audit trail: every approval, API call and result, in order. */
export function ActivityView() {
  const { activity, refreshActivity } = useStore();
  const [filter, setFilter] = useState<"all" | ActivityEntry["kind"]>("all");

  const visible = useMemo(
    () => (filter === "all" ? activity : activity.filter((a) => a.kind === filter)),
    [activity, filter],
  );

  const counts = useMemo(() => {
    const map: Record<string, number> = { all: activity.length };
    for (const a of activity) map[a.kind] = (map[a.kind] ?? 0) + 1;
    return map;
  }, [activity]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Kicker>audit trail</Kicker>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">Activity</h1>
          <p className="mt-1 max-w-2xl text-[13.5px] leading-relaxed text-mist">
            Every plan, approval, API call and result TestPilot has performed - the same log the
            engine persists to <code className="font-mono text-white/70">.testpilot/state.json</code>.
          </p>
        </div>
        <button
          onClick={() => void refreshActivity()}
          className="inline-flex items-center gap-2 rounded-xl border border-white/12 px-3.5 py-2.5 text-[12.5px] text-mist transition-colors hover:border-signal/40 hover:text-signal"
        >
          <RefreshCw size={13} /> Refresh
        </button>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {FILTERS.map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={cx(
              "flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-mono text-[11px] transition-all",
              filter === f
                ? "border-signal/45 bg-signal/[0.09] text-signal"
                : "border-white/10 text-mist hover:border-white/25",
            )}
          >
            {f}
            <span className="text-white/35">{counts[f] ?? 0}</span>
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <EmptyState
          title="No activity yet"
          body="Actions will appear here as soon as you plan, approve or run an experiment."
        />
      ) : (
        <div className="glass overflow-hidden rounded-2xl">
          <ol className="relative divide-y divide-white/[0.06]">
            {visible.map((entry, i) => {
              const meta = KIND_META[entry.kind] ?? KIND_META.info;
              const Icon = meta.icon;
              return (
                <motion.li
                  key={`${entry.at}-${i}`}
                  initial={{ opacity: 0, x: -8 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: Math.min(i * 0.015, 0.3) }}
                  className="flex items-start gap-3.5 px-5 py-3.5"
                >
                  <span
                    className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg"
                    style={{ backgroundColor: meta.bg, color: meta.color }}
                  >
                    <Icon size={13.5} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                      <span className="text-[13.5px] leading-snug text-white/90">{entry.message}</span>
                      <span className="font-mono text-[10px] uppercase tracking-wider" style={{ color: meta.color }}>
                        {meta.label}
                      </span>
                    </div>
                    {entry.detail && (
                      <div className="mt-1 break-words font-mono text-[11px] leading-relaxed text-mist">
                        {entry.detail}
                      </div>
                    )}
                  </div>
                  <time className="shrink-0 font-mono text-[10.5px] text-white/35">
                    {shortTime(entry.at)}
                  </time>
                </motion.li>
              );
            })}
          </ol>
        </div>
      )}

      {activity.length > 0 && (
        <div className="flex items-center gap-2 text-[11.5px] text-mist">
          <AlertTriangle size={12} className="text-amber" />
          The log is capped at the most recent 300 entries per run.
        </div>
      )}
    </div>
  );
}
