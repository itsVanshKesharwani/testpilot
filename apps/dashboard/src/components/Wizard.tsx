import React, { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, ArrowRight, Flag, Plus, Split, Target, Trash2, Wand2 } from "lucide-react";
import { useStore } from "../store";
import type { Plan, PlanInput, VariantInput } from "../types";
import { Button, Card, Chip, Field, Kicker, Toggle, cx, inputCls } from "./ui";
import { DEFAULT_PLAN, VARIANT_COLORS, validateDraft } from "../lib/util";

const ROUNDS = [
  { n: "01", title: "Create a flag", icon: Flag },
  { n: "02", title: "Pick a metric", icon: Target },
  { n: "03", title: "Split the traffic", icon: Split },
  { n: "04", title: "Review & ship", icon: Wand2 },
];

/**
 * The four rounds from the hackathon brief, as one guided flow.
 * Every field is prefilled so the whole wizard can be clicked through
 * in fifteen seconds - or edited into a real hypothesis.
 */
export function Wizard({
  initial,
  onBack,
  onCreate,
}: {
  initial?: PlanInput;
  onBack?: () => void;
  onCreate?: (input: PlanInput) => Promise<Plan>;
}) {
  const { createPlan: storeCreatePlan, busy } = useStore();
  const [round, setRound] = useState(0);
  const [draft, setDraft] = useState<PlanInput>(initial ?? DEFAULT_PLAN);
  const [submitted, setSubmitted] = useState(false);

  const errors = useMemo(() => validateDraft(draft), [draft]);
  const roundErrors = [
    Object.keys(errors).some((k) => ["flagName", "controlValue", "variants"].includes(k)),
    Object.keys(errors).some((k) => ["metricName", "event"].includes(k)),
    Object.keys(errors).some((k) => ["experimentName", "hypothesis"].includes(k)),
    false,
  ];

  const set = (patch: Partial<PlanInput>) => setDraft((d) => ({ ...d, ...patch }));
  const setFlag = (patch: Partial<PlanInput["flag"]>) => set({ flag: { ...draft.flag, ...patch } });
  const setMetric = (patch: Partial<PlanInput["metric"]>) => set({ metric: { ...draft.metric, ...patch } });
  const setExperiment = (patch: Partial<PlanInput["experiment"]>) =>
    set({ experiment: { ...draft.experiment, ...patch } });

  const variantSum = draft.flag.variants.reduce((s, v) => s + (Number(v.allocation) || 0), 0);
  const controlShare = Math.max(0, 100 - variantSum);

  const updateVariant = (i: number, patch: Partial<VariantInput>) => {
    const variants = draft.flag.variants.map((v, idx) => (idx === i ? { ...v, ...patch } : v));
    setFlag({ variants });
  };

  const submit = async () => {
    setSubmitted(true);
    if (Object.keys(errors).length) {
      const firstBad = roundErrors.findIndex(Boolean);
      if (firstBad >= 0 && firstBad !== round) setRound(firstBad);
      return;
    }
    try {
      await (onCreate ?? storeCreatePlan)(draft);
    } catch {
      // store holds the error banner
    }
  };

  const go = (next: number) => {
    setSubmitted(false);
    setRound(Math.max(0, Math.min(ROUNDS.length - 1, next)));
  };

  return (
    <div className="space-y-6">
      {/* round navigator */}
      <div className="flex flex-wrap items-center gap-2.5">
        {ROUNDS.map((r, i) => {
          const active = i === round;
          const done = i < round && !roundErrors[i];
          return (
            <button
              key={r.n}
              onClick={() => go(i)}
              className={cx(
                "group flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-left transition-all",
                active
                  ? "border-signal/50 bg-signal/[0.08] shadow-[0_0_24px_rgba(53,240,138,0.12)]"
                  : "border-white/10 bg-white/[0.03] hover:border-white/22",
              )}
            >
              <span
                className={cx(
                  "flex h-8 w-8 items-center justify-center rounded-lg font-mono text-[11px] font-bold",
                  active ? "bg-signal text-ink" : done ? "bg-signal/15 text-signal" : "bg-white/[0.07] text-mist",
                )}
              >
                {done && !active ? "✓" : r.n}
              </span>
              <span>
                <span className={cx("block text-[13px] font-semibold", active ? "text-white" : "text-white/70")}>
                  {r.title}
                </span>
                <span className="mt-0.5 flex items-center gap-1.5 font-mono text-[9.5px] uppercase tracking-widest text-mist">
                  round {r.n}
                  {roundErrors[i] && <span className="text-coral">· needs attention</span>}
                </span>
              </span>
            </button>
          );
        })}
        <div className="ml-auto">
          <Toggle on={round === ROUNDS.length - 1} onClick={() => go(round === ROUNDS.length - 1 ? 0 : 3)} />
        </div>
      </div>

      {/* round body */}
      <AnimatePresence mode="wait">
        <motion.div
          key={round}
          initial={{ opacity: 0, x: 24 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -24 }}
          transition={{ duration: 0.22, ease: "easeOut" }}
        >
          {round === 0 && (
            <Card className="p-6">
              <Kicker>Round 01 · Multivariate flag</Kicker>
              <h2 className="mt-1.5 text-xl font-semibold">What are we comparing?</h2>
              <p className="mt-1.5 max-w-2xl text-[13.5px] leading-relaxed text-mist">
                The flag holds every version you want to compare. Its own value is the{" "}
                <strong className="text-white/80">control</strong> - what users see today. Each variation needs a{" "}
                <strong className="text-white/80">key</strong>: exposures are attributed by it, and a variation without
                one records nothing.
              </p>

              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <Field
                  label="Flag name"
                  hint="snake_case"
                  error={submitted ? errors.flagName : undefined}
                >
                  <input
                    className={cx(inputCls, "font-mono")}
                    value={draft.flag.name}
                    onChange={(e) => setFlag({ name: e.target.value })}
                    placeholder="checkout_cta_test"
                  />
                </Field>
                <Field
                  label="Control value"
                  hint="what today's users see"
                  error={submitted ? errors.controlValue : undefined}
                >
                  <input
                    className={cx(inputCls, "font-mono")}
                    value={draft.flag.controlValue}
                    onChange={(e) => setFlag({ controlValue: e.target.value })}
                    placeholder="orange"
                  />
                </Field>
              </div>

              <div className="mt-5">
                <div className="mb-2.5 flex items-center justify-between">
                  <span className="text-[13px] font-medium text-white/80">Variations</span>
                  <button
                    onClick={() =>
                      setFlag({
                        variants: [
                          ...draft.flag.variants,
                          {
                            key: `variant_${draft.flag.variants.length + 1}`,
                            value: `value_${draft.flag.variants.length + 1}`,
                            allocation: Math.max(5, Math.floor((100 - variantSum) / (draft.flag.variants.length + 1))),
                          },
                        ],
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 px-3 py-1.5 text-[12px] text-mist transition-colors hover:border-signal/45 hover:text-signal"
                  >
                    <Plus size={13} /> Add variation
                  </button>
                </div>

                <div className="space-y-2.5">
                  {draft.flag.variants.map((v, i) => (
                    <div
                      key={i}
                      className="flex flex-wrap items-center gap-3 rounded-xl border border-white/[0.09] bg-white/[0.03] p-3"
                    >
                      <span
                        className="h-3 w-3 shrink-0 rounded-full"
                        style={{ backgroundColor: VARIANT_COLORS[i % VARIANT_COLORS.length] }}
                      />
                      <input
                        className={cx(inputCls, "w-36 font-mono")}
                        value={v.key}
                        onChange={(e) => updateVariant(i, { key: e.target.value })}
                        placeholder="green"
                        title="Exposure key"
                      />
                      <input
                        className={cx(inputCls, "w-36 font-mono")}
                        value={v.value}
                        onChange={(e) => updateVariant(i, { value: e.target.value })}
                        placeholder="green"
                        title="Flag value"
                      />
                      <div className="min-w-[170px] flex-1">
                        <div className="mb-1 flex justify-between font-mono text-[10.5px] text-mist">
                          <span>allocation</span>
                          <span className="text-white/80">{v.allocation}%</span>
                        </div>
                        <input
                          type="range"
                          min={5}
                          max={95}
                          step={5}
                          value={v.allocation}
                          onChange={(e) => updateVariant(i, { allocation: Number(e.target.value) })}
                        />
                      </div>
                      {draft.flag.variants.length > 1 && (
                        <button
                          onClick={() => setFlag({ variants: draft.flag.variants.filter((_, idx) => idx !== i) })}
                          className="rounded-lg p-2 text-mist transition-colors hover:bg-coral/10 hover:text-coral"
                          title="Remove"
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                {submitted && errors.variants && <div className="mt-2 text-[12px] text-coral">{errors.variants}</div>}

                {/* live allocation bar */}
                <div className="mt-4">
                  <div className="mb-1.5 flex justify-between font-mono text-[10.5px] uppercase tracking-wider text-mist">
                    <span>Traffic split inside the rollout</span>
                    <span>
                      control keeps <span className="text-white/85">{controlShare}%</span>
                    </span>
                  </div>
                  <div className="flex h-8 overflow-hidden rounded-lg border border-white/10 bg-white/[0.04]">
                    {draft.flag.variants.map((v, i) => (
                      <motion.div
                        key={i}
                        layout
                        className="flex items-center justify-center overflow-hidden font-mono text-[10.5px] font-bold text-ink"
                        style={{
                          width: `${v.allocation}%`,
                          backgroundColor: VARIANT_COLORS[i % VARIANT_COLORS.length],
                        }}
                      >
                        {v.allocation >= 12 && `${v.key} ${v.allocation}%`}
                      </motion.div>
                    ))}
                    <div
                      className="flex items-center justify-center overflow-hidden font-mono text-[10.5px] font-bold text-white/75"
                      style={{ width: `${controlShare}%`, backgroundColor: "rgba(255,255,255,0.1)" }}
                    >
                      {controlShare >= 12 && `control ${controlShare}%`}
                    </div>
                  </div>
                </div>
              </div>
            </Card>
          )}

          {round === 1 && (
            <Card className="p-6">
              <Kicker>Round 02 · Metric</Kicker>
              <h2 className="mt-1.5 text-xl font-semibold">What counts as success?</h2>
              <p className="mt-1.5 max-w-2xl text-[13.5px] leading-relaxed text-mist">
                One event, judged in one direction. The event name is{" "}
                <strong className="text-white/80">case-sensitive</strong> and must match your code exactly - unmatched
                events are silently ignored.
              </p>

              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <Field label="Metric name" error={submitted ? errors.metricName : undefined}>
                  <input
                    className={inputCls}
                    value={draft.metric.name}
                    onChange={(e) => setMetric({ name: e.target.value })}
                    placeholder="Purchase completed"
                  />
                </Field>
                <Field
                  label="Event name"
                  hint="sent by your app"
                  error={submitted ? errors.event : undefined}
                >
                  <input
                    className={cx(inputCls, "font-mono")}
                    value={draft.metric.event}
                    onChange={(e) => setMetric({ event: e.target.value })}
                    placeholder="purchase_completed"
                  />
                </Field>
              </div>

              <div className="mt-4">
                <div className="mb-2 text-[13px] font-medium text-white/80">Success means this metric…</div>
                <div className="inline-flex rounded-xl border border-white/10 bg-white/[0.04] p-1">
                  {(["up", "down"] as const).map((d) => (
                    <button
                      key={d}
                      onClick={() => setMetric({ direction: d })}
                      className={cx(
                        "flex items-center gap-2 rounded-lg px-4 py-2.5 text-[13px] font-medium transition-all",
                        draft.metric.direction === d
                          ? d === "up"
                            ? "bg-signal text-ink"
                            : "bg-coral text-ink"
                          : "text-mist hover:text-white",
                      )}
                    >
                      {d === "up" ? "↑ goes up" : "↓ goes down"}
                    </button>
                  ))}
                </div>
                <p className="mt-2.5 text-[12.5px] text-mist">
                  {draft.metric.direction === "up"
                    ? `More "${draft.metric.event}" events = the variation is winning.`
                    : `Fewer "${draft.metric.event}" events = the variation is winning.`}
                </p>
              </div>
            </Card>
          )}

          {round === 2 && (
            <Card className="p-6">
              <Kicker>Round 03 · Rollout & hypothesis</Kicker>
              <h2 className="mt-1.5 text-xl font-semibold">Who joins, and what do you expect?</h2>

              <div className="mt-5 grid gap-6 lg:grid-cols-2">
                <div>
                  <div className="flex items-baseline justify-between">
                    <span className="text-[13px] font-medium text-white/80">Rollout</span>
                    <span className="font-display text-3xl font-bold text-signal">
                      {draft.experiment.rolloutPercentage}%
                    </span>
                  </div>
                  <input
                    className="mt-3"
                    type="range"
                    min={10}
                    max={100}
                    step={10}
                    value={draft.experiment.rolloutPercentage}
                    onChange={(e) => setExperiment({ rolloutPercentage: Number(e.target.value) })}
                  />
                  <p className="mt-2.5 text-[12.5px] leading-relaxed text-mist">
                    {draft.experiment.rolloutPercentage === 100
                      ? "Everyone is eligible. Inside the rollout, the split from Round 01 applies."
                      : `${draft.experiment.rolloutPercentage}% of identities enter the experiment; the rest keep the normal flag behaviour and are not counted.`}
                  </p>

                  <div className="mt-4 rounded-xl border border-white/[0.09] bg-white/[0.03] p-4">
                    <div className="font-mono text-[10.5px] uppercase tracking-wider text-mist">experiment name</div>
                    <input
                      className={cx(inputCls, "mt-1.5")}
                      value={draft.experiment.name}
                      onChange={(e) => setExperiment({ name: e.target.value })}
                      placeholder="Green vs Orange CTA"
                    />
                    {submitted && errors.experimentName && (
                      <div className="mt-1.5 text-[12px] text-coral">{errors.experimentName}</div>
                    )}
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 flex items-baseline justify-between">
                    <span className="text-[13px] font-medium text-white/80">Hypothesis</span>
                    <span className="font-mono text-[10.5px] text-mist">required</span>
                  </div>
                  <textarea
                    className={cx(inputCls, "min-h-[150px] resize-y leading-relaxed")}
                    value={draft.experiment.hypothesis}
                    onChange={(e) => setExperiment({ hypothesis: e.target.value })}
                    placeholder="A clearer green checkout CTA will lift purchases by at least 10% within 7 days."
                  />
                  <div className="mt-1.5 flex items-baseline justify-between">
                    <span className="text-[11.5px] text-mist">
                      Name the change, the metric, the expected magnitude and the timeframe.
                    </span>
                    <span
                      className={cx(
                        "font-mono text-[10.5px]",
                        draft.experiment.hypothesis.trim().length >= 20 ? "text-signal" : "text-coral",
                      )}
                    >
                      {draft.experiment.hypothesis.trim().length}/20+
                    </span>
                  </div>
                  {submitted && errors.hypothesis && (
                    <div className="mt-1.5 text-[12px] text-coral">{errors.hypothesis}</div>
                  )}
                </div>
              </div>
            </Card>
          )}

          {round === 3 && (
            <div className="space-y-4">
              <Card className="p-6">
                <Kicker>Round 04 · Review</Kicker>
                <h2 className="mt-1.5 text-xl font-semibold">Ready to generate the plan?</h2>
                <p className="mt-1.5 max-w-2xl text-[13.5px] leading-relaxed text-mist">
                  TestPilot will write out every API call first. You approve it, <em>then</em> it touches Flagsmith -
                  that approval gate is enforced by the engine, not just this UI.
                </p>

                <div className="mt-5 grid gap-3 sm:grid-cols-3">
                  <SummaryCard
                    label="Flag"
                    onEdit={() => go(0)}
                    rows={[
                      ["name", draft.flag.name],
                      ["control", draft.flag.controlValue],
                      ["variations", draft.flag.variants.map((v) => `${v.key} ${v.allocation}%`).join(", ") || "—"],
                    ]}
                  />
                  <SummaryCard
                    label="Metric"
                    onEdit={() => go(1)}
                    rows={[
                      ["name", draft.metric.name],
                      ["event", draft.metric.event],
                      ["direction", draft.metric.direction === "up" ? "↑ increase" : "↓ decrease"],
                    ]}
                  />
                  <SummaryCard
                    label="Experiment"
                    onEdit={() => go(2)}
                    rows={[
                      ["name", draft.experiment.name],
                      ["rollout", `${draft.experiment.rolloutPercentage}%`],
                      ["hypothesis", draft.experiment.hypothesis],
                    ]}
                  />
                </div>

                {submitted && Object.keys(errors).length > 0 && (
                  <div className="mt-4 rounded-xl border border-coral/30 bg-coral/[0.07] px-4 py-3 text-[12.5px] text-coral">
                    Fix these first: {Object.values(errors).join(" · ")}
                  </div>
                )}
              </Card>
            </div>
          )}
        </motion.div>
      </AnimatePresence>

      {/* nav */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex gap-2.5">
          {onBack && (
            <Button variant="outline" onClick={onBack}>
              ← Back to pipeline
            </Button>
          )}
          {round > 0 && (
            <Button variant="ghost" onClick={() => go(round - 1)}>
              <ArrowLeft size={15} /> Previous
            </Button>
          )}
        </div>

        {round < ROUNDS.length - 1 ? (
          <Button
            variant="primary"
            onClick={() => go(round + 1)}
            disabled={roundErrors[round] && submitted}
          >
            Next: {ROUNDS[round + 1].title} <ArrowRight size={15} />
          </Button>
        ) : (
          <Button variant="primary" loading={busy === "Building the plan"} onClick={submit} className="px-6">
            <Wand2 size={16} /> Generate plan
          </Button>
        )}
      </div>

      {round === 3 && (
        <div className="flex items-center gap-2.5 font-mono text-[11px] text-mist">
          <Chip tone="violet">nothing is created yet</Chip>
          generating a plan is free - it only lists the calls. Approval comes next.
        </div>
      )}
    </div>
  );
}

function SummaryCard({
  label,
  rows,
  onEdit,
}: {
  label: string;
  rows: [string, string][];
  onEdit: () => void;
}) {
  return (
    <div className="rounded-xl border border-white/[0.09] bg-white/[0.03] p-4">
      <div className="mb-2 flex items-center justify-between">
        <span className="font-mono text-[10.5px] uppercase tracking-widest text-signal">{label}</span>
        <button
          onClick={onEdit}
          className="rounded px-1.5 py-0.5 text-[11px] text-mist transition-colors hover:bg-white/10 hover:text-white"
        >
          edit
        </button>
      </div>
      <dl className="space-y-1.5">
        {rows.map(([k, v]) => (
          <div key={k} className="flex gap-2 text-[12px] leading-relaxed">
            <dt className="w-20 shrink-0 text-mist">{k}</dt>
            <dd className="min-w-0 flex-1 break-words text-white/85">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
