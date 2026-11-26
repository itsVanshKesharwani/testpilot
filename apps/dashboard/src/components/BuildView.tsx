import React, { useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  CheckCircle2,
  Flag,
  FlaskConical,
  History,
  Play,
  Plus,
  Rocket,
  Sparkles,
} from "lucide-react";
import { useStore } from "../store";
import type { Plan } from "../types";
import { PlanCard } from "./PlanCard";
import { TrafficPanel } from "./TrafficPanel";
import { ResultsSection } from "./ResultsSection";
import { Wizard } from "./Wizard";
import { Button, Chip, EmptyState, Kicker, StatusDot, cx } from "./ui";
import { num, shortTime, statusTone } from "../lib/util";

/**
 * The main stage. Two modes:
 *  - pipeline: the live plan walks draft -> approved -> applied -> started
 *    -> traffic -> results, and the UI only ever offers the next legal step.
 *  - wizard: the four-round guided flow that produces a new plan.
 */
export function BuildView() {
  const {
    plans,
    activePlan,
    results,
    busy,
    status,
    selectPlan,
    createPlan,
    approveAndApply,
    rejectPlan,
    startExperiment,
    sendTraffic,
    loadResults,
  } = useStore();

  const [mode, setMode] = useState<"pipeline" | "wizard">(
    plans.length === 0 ? "wizard" : "pipeline",
  );

  // First load with no plans -> straight into the wizard.
  useEffect(() => {
    if (plans.length === 0) setMode("wizard");
  }, [plans.length]);

  // Auto-load results once the experiment is running.
  useEffect(() => {
    if (activePlan && (activePlan.status === "started" || activePlan.status === "completed") && !results) {
      void loadResults(activePlan.id).catch(() => undefined);
    }
  }, [activePlan, results, loadResults]);

  const plan = activePlan;

  if (mode === "wizard") {
    return (
      <Wizard
        onBack={plans.length > 0 ? () => setMode("pipeline") : undefined}
        onCreate={async (draft) => {
          const created = await createPlan(draft);
          setMode("pipeline");
          return created;
        }}
      />
    );
  }

  if (!plan) {
    return (
      <EmptyState
        title="No experiment selected"
        body="Pick a plan from the history below, or start a fresh one from hypothesis to winner."
        action={
          <Button variant="primary" onClick={() => setMode("wizard")}>
            <Plus size={15} /> New experiment
          </Button>
        }
      />
    );
  }

  const canApprove = plan.status === "draft";
  const canStart = plan.status === "applied";
  const canTraffic = plan.status === "started" || plan.status === "completed";
  const showResults = canTraffic && results !== null;

  return (
    <div className="space-y-5">
      {/* stage header + new experiment */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <StageRail plan={plan} />
        <Button variant="outline" onClick={() => setMode("wizard")} className="shrink-0">
          <Plus size={15} /> New experiment
        </Button>
      </div>

      {/* plan history */}
      {plans.length > 1 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex items-center gap-1.5 font-mono text-[10.5px] uppercase tracking-widest text-mist">
            <History size={11} /> history
          </span>
          {plans.map((p) => (
            <button
              key={p.id}
              onClick={() => selectPlan(p.id)}
              className={cx(
                "flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[11.5px] transition-all",
                p.id === plan.id
                  ? "border-signal/45 bg-signal/[0.08] text-white"
                  : "border-white/10 text-mist hover:border-white/25 hover:text-white/85",
              )}
            >
              <StatusDot tone={p.status === "rejected" ? "coral" : p.status === "draft" ? "mist" : "signal"} />
              <span className="max-w-[190px] truncate">{p.input.experiment.name}</span>
              <span className="font-mono text-[9.5px] uppercase text-mist">{p.status}</span>
            </button>
          ))}
        </div>
      )}

        <motion.div
          key={plan.id + plan.status}
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22, ease: "easeOut" }}
          className="space-y-5"
        >
          {/* 1. approval gate / applied summary */}
          {plan.status === "draft" || plan.status === "approved" ? (
            <PlanCard
              plan={plan}
              busy={busy}
              onApprove={() => void approveAndApply(plan.id, plan.approvalToken).catch(() => undefined)}
              onReject={() => void rejectPlan(plan.id, plan.approvalToken).catch(() => undefined)}
            />
          ) : plan.status === "rejected" ? (
            <EmptyState
              title="Plan rejected"
              body="Nothing was changed in Flagsmith. Start a new plan whenever you are ready."
              action={
                <Button variant="primary" onClick={() => setMode("wizard")}>
                  <Plus size={15} /> New experiment
                </Button>
              }
            />
          ) : (
            <AppliedPanel plan={plan} busy={busy} onStart={() => void startExperiment(plan.id, plan.approvalToken).catch(() => undefined)} canStart={canStart} />
          )}

          {/* 2. traffic */}
          {(canTraffic || canStart) && (
            <TrafficPanel
              plan={plan}
              traffic={results?.traffic ?? { sent: 0, exposures: 0, conversions: 0 }}
              mode={status?.mode ?? "demo"}
              busy={busy}
              onSend={(count, rate) =>
                void sendTraffic(plan.id, plan.approvalToken, count, rate).catch(() => undefined)
              }
            />
          )}

          {/* 3. results */}
          {canTraffic && (
            <ResultsSection
              results={results?.results ?? null}
              plan={plan}
              busy={busy}
              onRefresh={() => void loadResults(plan.id, { refresh: true }).catch(() => undefined)}
              onMoreTraffic={() => {
                document
                  .querySelector("[data-traffic-panel]")
                  ?.scrollIntoView({ behavior: "smooth", block: "center" });
              }}
            />
          )}
        </motion.div>
    </div>
  );
}

/* ---------------- stage rail ---------------- */

function StageRail({ plan }: { plan: Plan }) {
  const stages = [
    { id: "plan", label: "Plan", icon: FlaskConical },
    { id: "applied", label: "Applied", icon: Flag },
    { id: "started", label: "Running", icon: Play },
    { id: "results", label: "Verdict", icon: Rocket },
  ];
  const reached: Record<string, boolean> = {
    plan: ["draft", "approved", "applied", "started", "completed"].includes(plan.status),
    applied: ["applied", "started", "completed"].includes(plan.status),
    started: ["started", "completed"].includes(plan.status),
    results: plan.status === "completed" || false,
  };
  const currentIdx = stages.findIndex((s, i) => {
    const next = stages[i + 1];
    return reached[s.id] && (!next || !reached[next.id]);
  });

  return (
    <div className="glass flex flex-wrap items-center gap-1 rounded-2xl px-4 py-3">
      {stages.map((s, i) => {
        const done = reached[s.id];
        const active = i === currentIdx;
        const Icon = s.icon;
        return (
          <React.Fragment key={s.id}>
            {i > 0 && (
              <span className={cx("mx-1 h-px w-6 sm:w-10", done ? "bg-signal/50" : "bg-white/12")} />
            )}
            <span
              className={cx(
                "flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11.5px] font-medium transition-colors",
                active && "bg-signal/12 text-signal",
                done && !active && "text-white/75",
                !done && "text-mist",
              )}
            >
              <Icon size={12.5} />
              {s.label}
              {done && !active && <CheckCircle2 size={11} className="text-signal/70" />}
            </span>
          </React.Fragment>
        );
      })}
      <span className="ml-2 hidden font-mono text-[10px] text-mist sm:inline">
        {plan.id}
      </span>
    </div>
  );
}

/* ---------------- applied panel ---------------- */

function AppliedPanel({
  plan,
  busy,
  onStart,
  canStart,
}: {
  plan: Plan;
  busy: string | null;
  onStart: () => void;
  canStart: boolean;
}) {
  const r = plan.resources;
  return (
    <div className="glass sweep relative overflow-hidden rounded-2xl p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Kicker tone="violet">Created in {plan.mode === "demo" ? "the simulator" : "Flagsmith"}</Kicker>
          <h3 className="mt-1 flex items-center gap-2 text-base font-semibold">
            <Sparkles size={16} className="text-violet" />
            {plan.input.experiment.name}
          </h3>
          <div className="mt-1 text-[12.5px] leading-relaxed text-mist">
            {plan.input.experiment.hypothesis}
          </div>
        </div>
        <Chip tone={statusTone(plan.status)}>{plan.status}</Chip>
      </div>

      <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        <ResourceTile label="flag" value={r?.flagId} sub={plan.input.flag.name} />
        <ResourceTile label="variations" value={r?.variantIds ? Object.keys(r.variantIds).length : undefined} sub={r?.variantIds ? Object.keys(r.variantIds).join(", ") : "—"} />
        <ResourceTile label="metric" value={r?.metricId} sub={plan.input.metric.event} />
        <ResourceTile label="experiment" value={r?.experimentId} sub={`${plan.input.experiment.rolloutPercentage}% rollout`} />
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="max-w-xl text-[12.5px] leading-relaxed text-mist">
          The flag and experiment exist, but nothing is running yet. Starting locks the flag for the
          duration of the experiment - that is deliberate.
        </div>
        {canStart && (
          <Button
            variant="primary"
            loading={busy === "Starting the experiment"}
            onClick={onStart}
            className="min-w-[190px]"
          >
            {!busy && <Play size={15} />}
            {busy ?? "Start experiment"}
          </Button>
        )}
        {plan.status === "started" && (
          <Chip tone="signal">
            <StatusDot tone="signal" pulse /> live · collecting exposures
          </Chip>
        )}
        {plan.status === "completed" && <Chip tone="amber">completed</Chip>}
      </div>
    </div>
  );
}

function ResourceTile({ label, value, sub }: { label: string; value?: number | string; sub?: string }) {
  return (
    <div className="rounded-xl border border-white/[0.09] bg-white/[0.03] px-3.5 py-3">
      <div className="font-mono text-[10px] uppercase tracking-widest text-mist">{label}</div>
      <div className="mt-1 truncate font-display text-lg font-bold text-white/90">
        {value !== undefined ? (typeof value === "number" ? `#${value}` : value) : "…"}
      </div>
      {sub && <div className="mt-0.5 truncate font-mono text-[10.5px] text-white/45">{sub}</div>}
    </div>
  );
}
