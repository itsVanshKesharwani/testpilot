import React, { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { FlaskConical, RefreshCw, ExternalLink } from "lucide-react";
import { useStore } from "../store";
import { Button, Chip, EmptyState, Kicker, StatusDot, cx } from "./ui";
import { shortTime, statusTone } from "../lib/util";

/**
 * Every experiment in the connected environment, straight from Flagsmith
 * (or the simulator), alongside TestPilot's own plans.
 */
export function ExperimentsView() {
  const { experiments, plans, refreshAll, busy, setView, selectPlan, status } = useStore();
  const [justRefreshed, setJustRefreshed] = useState(false);

  useEffect(() => {
    if (justRefreshed) {
      const t = window.setTimeout(() => setJustRefreshed(false), 1600);
      return () => window.clearTimeout(t);
    }
  }, [justRefreshed]);

  const loading = busy === null && experiments.length === 0 && plans.length === 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Kicker>{status?.mode === "real" ? "Flagsmith environment" : "Simulator"}</Kicker>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">Experiments</h1>
          <p className="mt-1 max-w-2xl text-[13.5px] leading-relaxed text-mist">
            Everything currently defined in this environment, plus the plans TestPilot has built.
          </p>
        </div>
        <Button
          variant="outline"
          loading={busy === null && justRefreshed}
          onClick={() => {
            setJustRefreshed(true);
            void refreshAll();
          }}
        >
          {!justRefreshed && <RefreshCw size={14} />}
          {justRefreshed ? "Up to date" : "Refresh"}
        </Button>
      </div>

      {experiments.length === 0 && plans.length === 0 && !loading && (
        <EmptyState
          title="Nothing here yet"
          body="Build your first experiment and it will show up here with live status, hypothesis and results."
          action={
            <Button variant="primary" onClick={() => setView("build")}>
              <FlaskConical size={15} /> Build an experiment
            </Button>
          }
        />
      )}

      {experiments.length > 0 && (
        <div className="grid gap-3 md:grid-cols-2">
          {experiments.map((e, i) => {
            const plan = plans.find((p) => p.resources?.experimentId === e.id);
            return (
              <motion.div
                key={e.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.04 }}
                className="glass flex flex-col rounded-2xl p-5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-violet/15 text-violet">
                      <FlaskConical size={15} />
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold">{e.name}</div>
                      <div className="mt-0.5 font-mono text-[10.5px] text-mist">
                        #{e.id}
                        {e.featureName ? ` · ${e.featureName}` : ""}
                        {e.createdAt ? ` · ${shortTime(e.createdAt)}` : ""}
                      </div>
                    </div>
                  </div>
                  <Chip tone={statusTone(e.status)}>{e.status}</Chip>
                </div>

                {e.hypothesis && (
                  <p className="mt-3 line-clamp-3 flex-1 text-[12.5px] leading-relaxed text-white/65">
                    {e.hypothesis}
                  </p>
                )}

                <div className="mt-4 flex items-center justify-between gap-3 border-t border-white/[0.07] pt-3.5">
                  <span className="flex items-center gap-1.5 text-[11.5px] text-mist">
                    <StatusDot
                      tone={e.resultsAvailable ? "signal" : "amber"}
                      pulse={e.status === "running" || e.status === "started"}
                    />
                    {e.resultsAvailable ? "results available" : "awaiting data"}
                  </span>
                  {plan ? (
                    <button
                      onClick={() => {
                        selectPlan(plan.id);
                        setView("build");
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 px-3 py-1.5 text-[12px] text-mist transition-colors hover:border-signal/45 hover:text-signal"
                    >
                      Open in TestPilot →
                    </button>
                  ) : (
                    <span className={cx("font-mono text-[10.5px]", "text-white/30")}>
                      created outside TestPilot
                    </span>
                  )}
                </div>
              </motion.div>
            );
          })}
        </div>
      )}

      {plans.length > 0 && (
        <div className="glass rounded-2xl p-5">
          <div className="mb-3 flex items-center justify-between">
            <Kicker tone="violet">TestPilot plans</Kicker>
            <a
              href="https://docs.flagsmith.com/experimentation"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[11.5px] text-mist transition-colors hover:text-signal"
            >
              experimentation docs <ExternalLink size={11} />
            </a>
          </div>
          <div className="space-y-2">
            {plans.map((p) => (
              <button
                key={p.id}
                onClick={() => {
                  selectPlan(p.id);
                  setView("build");
                }}
                className="flex w-full flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-white/[0.03] px-4 py-3 text-left transition-colors hover:border-white/20"
              >
                <div className="min-w-0">
                  <div className="truncate text-[13.5px] font-medium">{p.input.experiment.name}</div>
                  <div className="mt-0.5 font-mono text-[10.5px] text-mist">
                    {p.id} · flag {p.input.flag.name} · {shortTime(p.createdAt)}
                  </div>
                </div>
                <div className="flex items-center gap-2.5">
                  <span className="font-mono text-[10.5px] text-mist">{p.mode}</span>
                  <Chip tone={statusTone(p.status)}>{p.status}</Chip>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
