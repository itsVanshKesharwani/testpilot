import React, { useState } from "react";
import { Play, Send, Users } from "lucide-react";
import type { Plan, TrafficStats } from "../types";
import { Button, Chip, Kicker, cx, inputCls } from "./ui";
import { num } from "../lib/util";

const PRESETS = [200, 500, 1000, 2500];

/**
 * Sends simulated identities through the real flag evaluation path.
 * In simulator mode the conversions follow each variation's hidden
 * truth; in real mode they go through the official Flagsmith Node SDK.
 */
export function TrafficPanel({
  plan,
  traffic,
  onSend,
  busy,
  mode,
}: {
  plan: Plan;
  traffic: TrafficStats;
  onSend: (count: number, rate?: number) => void;
  busy?: string | null;
  mode: "demo" | "real";
}) {
  const [count, setCount] = useState(500);
  const [rate, setRate] = useState(0.05);
  const running = Boolean(busy);
  const done = traffic.sent > 0;

  return (
    <div data-traffic-panel className="glass rounded-2xl p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Kicker tone="violet">Round 03 · Split the traffic</Kicker>
          <h3 className="mt-1 text-base font-semibold">Send simulated users</h3>
        </div>
        <div className="flex flex-wrap gap-2">
          <Chip tone="mist">
            <Users size={11} /> {num(traffic.sent)} sent
          </Chip>
          <Chip tone="signal">{num(traffic.exposures)} exposures</Chip>
          <Chip tone="amber">{num(traffic.conversions)} conversions</Chip>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-end gap-5">
        <div className="min-w-[240px] flex-1">
          <div className="mb-2 flex items-baseline justify-between">
            <span className="text-[12.5px] text-white/75">Identities per run</span>
            <span className="font-display text-xl font-bold text-signal">{num(count)}</span>
          </div>
          <div className="mb-2.5 flex gap-1.5">
            {PRESETS.map((p) => (
              <button
                key={p}
                onClick={() => setCount(p)}
                className={cx(
                  "rounded-lg border px-2.5 py-1 font-mono text-[11px] transition-colors",
                  count === p
                    ? "border-signal/50 bg-signal/10 text-signal"
                    : "border-white/10 text-mist hover:border-white/25",
                )}
              >
                {p}
              </button>
            ))}
          </div>
          <input
            type="range"
            min={50}
            max={5000}
            step={50}
            value={count}
            onChange={(e) => setCount(Number(e.target.value))}
          />
        </div>

        {mode === "real" && (
          <div className="min-w-[200px] flex-1">
            <div className="mb-2 flex items-baseline justify-between">
              <span className="text-[12.5px] text-white/75">Conversion chance</span>
              <span className="font-display text-xl font-bold text-amber">{(rate * 100).toFixed(0)}%</span>
            </div>
            <input
              type="range"
              min={1}
              max={20}
              step={1}
              value={Math.round(rate * 100)}
              onChange={(e) => setRate(Number(e.target.value) / 100)}
            />
            <div className="mt-1.5 text-[10.5px] text-mist">
              Applied to every simulated user in real mode.
            </div>
          </div>
        )}

        <Button
          variant="primary"
          onClick={() => onSend(count, mode === "real" ? rate : undefined)}
          disabled={running}
          loading={running}
          className="min-w-[170px]"
        >
          {!running && <Send size={15} />}
          {busy ?? (done ? "Send more traffic" : "Launch traffic")}
        </Button>
      </div>

      {plan.status === "applied" && (
        <div className="mt-4 flex items-center gap-2 text-[12px] text-mist">
          <Play size={12} className="text-amber" /> Start the experiment first - then traffic can flow.
        </div>
      )}
    </div>
  );
}
