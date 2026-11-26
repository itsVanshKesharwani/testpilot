import React, { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { AlertTriangle, ChevronDown, Rocket, RefreshCw, TrendingDown, TrendingUp } from "lucide-react";
import type { ExperimentResults, Plan, VariantResult } from "../types";
import { Chip, Kicker, cx } from "./ui";
import { colorForKey, num, pct, shortTime } from "../lib/util";

/**
 * The payoff screen: verdict banner, per-variation scorecards, a
 * stacked chance-to-be-best bar and Bayesian density curves drawn
 * straight from the exposure/conversion counts.
 */
export function ResultsSection({
  results,
  plan,
  onRefresh,
  onMoreTraffic,
  busy,
}: {
  results: ExperimentResults | null;
  plan: Plan;
  onRefresh: () => void;
  onMoreTraffic: () => void;
  busy?: string | null;
}) {
  const [rawOpen, setRawOpen] = useState(false);

  if (!results) {
    return (
      <div className="glass flex items-center gap-3 rounded-2xl px-5 py-6 text-sm text-mist">
        <RefreshCw size={15} className="animate-spin text-signal" />
        Waiting for the first results from the warehouse…
      </div>
    );
  }

  const { variants, winner, winProbability, verdict } = results;
  const controlKey = controlKeyFor(results, plan);
  const winnerVariant = variants.find((v) => v.key === winner);
  const isClose = winner === controlKey || (winProbability ?? 0) < 0.8;
  const isWin = !isClose && winner !== controlKey;
  const insufficient = (winProbability ?? 0) < 0.8 || variants.every((v) => v.exposures < 50);

  return (
    <div className="space-y-4">
      {/* verdict banner */}
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: "spring", stiffness: 260, damping: 26 }}
        className={cx(
          "relative overflow-hidden rounded-2xl border p-6",
          isWin
            ? "border-signal/40 bg-gradient-to-br from-signal/[0.14] via-signal/[0.05] to-transparent"
            : insufficient
              ? "border-amber/35 bg-gradient-to-br from-amber/[0.1] to-transparent"
              : "border-white/12 bg-gradient-to-br from-white/[0.07] to-transparent",
        )}
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <Kicker tone={isWin ? "signal" : insufficient ? "amber" : "mist"}>
              {isWin ? "Round 04 · Ship the winner" : insufficient ? "Collecting data" : "Too close to call"}
            </Kicker>
            <div className="mt-2 flex flex-wrap items-baseline gap-3">
              <span
                className="font-display text-4xl font-bold tracking-tight sm:text-5xl"
                style={{ color: winner ? colorForKey(winner, plan.input.flag.variants, plan.input.flag.controlValue) : undefined }}
              >
                {winner === controlKey ? "CONTROL" : (winner ?? "—").toUpperCase()}
              </span>
              <span className="font-display text-3xl font-bold text-white/85 sm:text-4xl">
                {winProbability !== undefined ? `${Math.round(winProbability * 100)}%` : "…"}
              </span>
              <span className="text-sm text-mist">chance to be best</span>
            </div>
            <p className="mt-3 max-w-2xl text-[14.5px] leading-relaxed text-white/80">{verdict}</p>
          </div>

          <div className="flex flex-col items-end gap-2">
            <div className="flex gap-2">
              <Chip tone="signal">
                {num(results.variants.reduce((s, v) => s + v.exposures, 0))} enrolled
              </Chip>
              <Chip tone="amber">{results.metricName ?? "metric"}</Chip>
            </div>
            <div className="flex gap-2">
              <button
                onClick={onRefresh}
                disabled={Boolean(busy)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 px-3 py-1.5 text-[12px] text-mist transition-colors hover:border-signal/40 hover:text-signal disabled:opacity-40"
              >
                <RefreshCw size={12} className={cx(busy && "animate-spin")} /> Refresh
              </button>
              <button
                onClick={onMoreTraffic}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 px-3 py-1.5 text-[12px] text-mist transition-colors hover:border-violet/40 hover:text-violet"
              >
                More traffic
              </button>
            </div>
            {results.updatedAt && (
              <div className="font-mono text-[10px] text-mist">as of {shortTime(results.updatedAt)}</div>
            )}
          </div>
        </div>

        {isWin && winnerVariant && (
          <div className="mt-4 flex items-center gap-2 text-[13px] text-signal">
            <Rocket size={14} />
            Roll out <strong className="font-semibold">{winnerVariant.value}</strong> to 100% with the same flag - the
            experiment locks it until you end it.
          </div>
        )}
      </motion.div>

      {/* chance-to-be-best stacked bar */}
      <ChanceBar results={results} plan={plan} />

      {/* scorecards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {variants.map((v, i) => (
          <VariantCard
            key={v.key}
            variant={v}
            index={i}
            plan={plan}
            isControl={v.key === controlKey}
            isWinner={v.key === winner}
          />
        ))}
      </div>

      {/* density curves */}
      <DensityChart variants={variants} controlKey={controlKey} plan={plan} />

      {/* raw payload */}
      <div className="glass overflow-hidden rounded-2xl">
        <button
          onClick={() => setRawOpen(!rawOpen)}
          className="flex w-full items-center justify-between px-5 py-3.5 text-left text-[13px] text-mist transition-colors hover:text-white/80"
        >
          <span className="font-mono text-[11.5px]">
            raw results payload (transparency: this is exactly what Flagsmith returned)
          </span>
          <ChevronDown size={15} className={cx("transition-transform", rawOpen && "rotate-180")} />
        </button>
        {rawOpen && (
          <pre className="codeblock max-h-80 overflow-auto border-t border-white/[0.07] bg-black/45 px-5 py-4 text-white/65">
            {JSON.stringify(results.raw ?? results, null, 2)}
          </pre>
        )}
      </div>
    </div>
  );
}

/* ---------------- chance bar ---------------- */

function ChanceBar({ results, plan }: { results: ExperimentResults; plan: Plan }) {
  const entries = results.variants
    .map((v) => ({
      key: v.key,
      chance: results.probabilityBest?.[v.key] ?? v.probabilityBest ?? 0,
      color: colorForKey(v.key, plan.input.flag.variants, plan.input.flag.controlValue),
      label: v.key === "__control__" ? "control" : v.key,
    }))
    .filter((e) => e.chance > 0)
    .sort((a, b) => b.chance - a.chance);

  if (!entries.length) return null;

  return (
    <div className="glass rounded-2xl p-5">
      <div className="mb-3 flex items-baseline justify-between">
        <Kicker>Chance to be best</Kicker>
        <span className="text-[11.5px] text-mist">Bayesian posterior · {entries.length} variations</span>
      </div>
      <div className="flex h-7 overflow-hidden rounded-lg border border-white/10 bg-white/[0.04]">
        {entries.map((e) => (
          <motion.div
            key={e.key}
            initial={{ width: 0 }}
            animate={{ width: `${Math.max(e.chance * 100, 1.5)}%` }}
            transition={{ type: "spring", stiffness: 140, damping: 24, delay: 0.1 }}
            className="relative flex items-center justify-center"
            style={{ backgroundColor: `${e.color}${e.chance > 0.12 ? "cc" : "66"}` }}
            title={`${e.label}: ${pct(e.chance, 0)}`}
          >
            {e.chance > 0.12 && (
              <span className="truncate px-1 font-mono text-[10.5px] font-bold text-ink">
                {e.label} {pct(e.chance, 0)}
              </span>
            )}
          </motion.div>
        ))}
      </div>
    </div>
  );
}

/* ---------------- variant scorecard ---------------- */

function VariantCard({
  variant,
  index,
  plan,
  isControl,
  isWinner,
}: {
  variant: VariantResult;
  index: number;
  plan: Plan;
  isControl: boolean;
  isWinner: boolean;
}) {
  const color = colorForKey(variant.key, plan.input.flag.variants, plan.input.flag.controlValue);
  const chance = variant.probabilityBest ?? 0;
  const rate = variant.conversionRate ?? 0;

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.05 * index }}
      className={cx(
        "glass relative overflow-hidden rounded-2xl p-5",
        isWinner && "border-signal/40 shadow-[0_0_30px_rgba(53,240,138,0.12)]",
      )}
    >
      <div className="absolute inset-x-0 top-0 h-[3px]" style={{ backgroundColor: color }} />
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: color }} />
          <span className="font-display text-[15px] font-semibold">
            {isControl ? "control" : variant.key}
          </span>
          {isControl && <Chip tone="mist">baseline</Chip>}
          {isWinner && <Chip tone="signal">leading</Chip>}
        </div>
        <span className="font-mono text-[11px] text-mist">{variant.value}</span>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-3">
        <Stat label="exposures" value={num(variant.exposures)} />
        <Stat
          label="conversions"
          value={variant.conversions !== undefined ? num(variant.conversions) : "—"}
        />
        <Stat label="rate" value={pct(rate, 2)} />
      </div>

      <div className="mt-4">
        <div className="mb-1.5 flex items-baseline justify-between text-[11.5px]">
          <span className="text-mist">chance to be best</span>
          <span className="font-mono font-medium" style={{ color }}>
            {pct(chance, 0)}
          </span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-white/[0.07]">
          <motion.div
            initial={{ width: 0 }}
            animate={{ width: `${chance * 100}%` }}
            transition={{ type: "spring", stiffness: 150, damping: 25, delay: 0.15 }}
            className="h-full rounded-full"
            style={{ backgroundColor: color }}
          />
        </div>
      </div>

      {!isControl && variant.lift !== undefined && (
        <div
          className={cx(
            "mt-3 flex items-center gap-1.5 text-[12.5px] font-medium",
            variant.lift >= 0 ? "text-signal" : "text-coral",
          )}
        >
          {variant.lift >= 0 ? <TrendingUp size={14} /> : <TrendingDown size={14} />}
          {variant.lift >= 0 ? "+" : ""}
          {(variant.lift * 100).toFixed(1)}% vs control
        </div>
      )}
    </motion.div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-white/[0.04] px-3 py-2.5">
      <div className="font-mono text-[10px] uppercase tracking-wider text-mist">{label}</div>
      <div className="mt-0.5 font-display text-lg font-semibold">{value}</div>
    </div>
  );
}

/* ---------------- density chart ---------------- */

function DensityChart({
  variants,
  controlKey,
  plan,
}: {
  variants: VariantResult[];
  controlKey: string;
  plan: Plan;
}) {
  const curves = useMemo(() => {
    const points = variants
      .filter((v) => v.exposures >= 10)
      .map((v) => {
        const n = v.exposures;
        const c = v.conversions ?? 0;
        const mean = (c + 1) / (n + 2);
        const sd = Math.sqrt(Math.max((mean * (1 - mean)) / (n + 4), 1e-8));
        return {
          key: v.key,
          mean,
          sd,
          color: colorForKey(v.key, plan.input.flag.variants, plan.input.flag.controlValue),
          isControl: v.key === controlKey,
        };
      });
    if (!points.length) return null;
    const maxMean = Math.max(...points.map((p) => p.mean + 4 * p.sd));
    return { points, maxX: Math.max(maxMean * 1.15, 0.01) };
  }, [variants, controlKey, plan]);

  if (!curves) return null;

  const W = 720;
  const H = 170;
  const PAD = { l: 40, r: 16, t: 14, b: 30 };

  const xScale = (x: number) => PAD.l + (x / curves.maxX) * (W - PAD.l - PAD.r);
  const peak = Math.max(
    ...curves.points.map((p) => (1 / (p.sd * Math.sqrt(2 * Math.PI))) * Math.exp(0)),
  );
  const yScale = (y: number) => H - PAD.b - (y / peak) * (H - PAD.t - PAD.b);

  const pathFor = (mean: number, sd: number): string => {
    const steps = 90;
    let d = "";
    for (let i = 0; i <= steps; i++) {
      const x = (i / steps) * curves.maxX;
      const y = (1 / (sd * Math.sqrt(2 * Math.PI))) * Math.exp(-((x - mean) ** 2) / (2 * sd * sd));
      d += `${i === 0 ? "M" : "L"}${xScale(x).toFixed(1)},${yScale(y).toFixed(1)}`;
    }
    return d;
  };

  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * curves.maxX);

  return (
    <div className="glass rounded-2xl p-5">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <Kicker>Posterior distributions</Kicker>
        <span className="text-[11.5px] text-mist">
          Conversion rate per variation - overlap means "not decisive yet"
        </span>
      </div>
      <div className="overflow-x-auto">
        <svg viewBox={`0 0 ${W} ${H}`} className="h-[190px] w-full min-w-[560px]">
          {ticks.map((t, i) => (
            <g key={i}>
              <line
                x1={xScale(t)}
                x2={xScale(t)}
                y1={PAD.t}
                y2={H - PAD.b}
                stroke="rgba(255,255,255,0.07)"
                strokeDasharray="3 5"
              />
              <text x={xScale(t)} y={H - 10} fill="#98a1b0" fontSize="10" textAnchor="middle" fontFamily="JetBrains Mono">
                {(t * 100).toFixed(1)}%
              </text>
            </g>
          ))}
          {curves.points.map((p) => (
            <g key={p.key}>
              <path
                d={`${pathFor(p.mean, p.sd)}L${xScale(curves.maxX)},${H - PAD.b}L${xScale(0)},${H - PAD.b}Z`}
                fill={p.color}
                opacity={p.isControl ? 0.1 : 0.16}
              />
              <path
                d={pathFor(p.mean, p.sd)}
                fill="none"
                stroke={p.color}
                strokeWidth={p.isControl ? 1.6 : 2.2}
                strokeDasharray={p.isControl ? "5 4" : undefined}
                opacity={0.95}
              />
              <circle cx={xScale(p.mean)} cy={yScale(1 / (p.sd * Math.sqrt(2 * Math.PI)))} r="3.5" fill={p.color} />
            </g>
          ))}
        </svg>
      </div>
      <div className="mt-2 flex flex-wrap gap-4">
        {curves.points.map((p) => (
          <span key={p.key} className="flex items-center gap-1.5 text-[11.5px] text-mist">
            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: p.color }} />
            {p.key === controlKey ? "control" : p.key}
          </span>
        ))}
      </div>
    </div>
  );
}

/* ---------------- helpers ---------------- */

function controlKeyFor(results: ExperimentResults, plan: Plan): string {
  const explicit = results.variants.find(
    (v) => v.key === "__control__" || v.key === "control" || v.key === plan.input.flag.controlValue,
  );
  return explicit?.key ?? "__control__";
}

export function Warning({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2 rounded-xl border border-coral/30 bg-coral/[0.07] px-4 py-3 text-[12.5px] text-coral">
      <AlertTriangle size={15} className="mt-0.5 shrink-0" />
      <span>{children}</span>
    </div>
  );
}
