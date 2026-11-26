import React, { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, ChevronDown, FlaskConical, ShieldQuestion } from "lucide-react";
import type { Plan } from "../types";
import { Chip, Kicker, cx } from "./ui";
import { shortTime, statusTone } from "../lib/util";

/**
 * The approval screen: every API call TestPilot will make, in order,
 * with bodies expandable. Nothing runs without the token that was
 * issued alongside this plan.
 */
export function PlanCard({
  plan,
  onApprove,
  onReject,
  busy,
}: {
  plan: Plan;
  onApprove?: () => void;
  onReject?: () => void;
  busy?: string | null;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const showActions = plan.status === "draft" && onApprove;

  return (
    <div className="glass overflow-hidden rounded-2xl">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] px-5 py-4">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet/15 text-violet">
            <FlaskConical size={17} />
          </span>
          <div>
            <div className="text-sm font-semibold">{plan.input.experiment.name}</div>
            <div className="mt-0.5 font-mono text-[10.5px] text-mist">
              {plan.id} · {shortTime(plan.createdAt)} · {plan.mode === "demo" ? "simulator" : "flagsmith"}
            </div>
          </div>
        </div>
        <Chip tone={statusTone(plan.status)}>{plan.status}</Chip>
      </div>

      {showActions && (
        <div className="flex items-start gap-2.5 border-b border-white/[0.08] bg-amber/[0.05] px-5 py-3.5">
          <ShieldQuestion size={16} className="mt-0.5 shrink-0 text-amber" />
          <p className="text-[12.5px] leading-relaxed text-amber/90">
            <strong className="font-semibold text-amber">Nothing has touched Flagsmith yet.</strong> Review each call
            below - flag, variations, metric, experiment - then approve. TestPilot refuses to apply an unapproved plan.
          </p>
        </div>
      )}

      <ol className="divide-y divide-white/[0.06]">
        {plan.steps.map((step, i) => {
          const isOpen = open === step.id;
          const isLast = i === plan.steps.length - 1;
          return (
            <li key={step.id}>
              <button
                onClick={() => setOpen(isOpen ? null : step.id)}
                className="flex w-full items-start gap-3.5 px-5 py-3.5 text-left transition-colors hover:bg-white/[0.03]"
              >
                <span
                  className={cx(
                    "mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border font-mono text-[10.5px]",
                    isLast
                      ? "border-amber/40 bg-amber/10 text-amber"
                      : "border-signal/35 bg-signal/10 text-signal",
                  )}
                >
                  {isLast ? "?" : i + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="text-[13.5px] font-medium text-white/90">{step.title}</span>
                    <span
                      className={cx(
                        "rounded border px-1.5 py-px font-mono text-[9.5px] font-bold tracking-wider",
                        step.method === "POST"
                          ? "border-signal/40 bg-signal/10 text-signal"
                          : "border-white/20 text-mist",
                      )}
                    >
                      {step.method}
                    </span>
                  </span>
                  <span className="mt-1 block text-[12px] leading-relaxed text-mist">{step.detail}</span>
                  <span className="mt-1 block truncate font-mono text-[10.5px] text-white/35">{step.path}</span>
                </span>
                <ChevronDown
                  size={15}
                  className={cx("mt-1 shrink-0 text-mist transition-transform", isOpen && "rotate-180")}
                />
              </button>
              <AnimatePresence initial={false}>
                {isOpen && step.body !== undefined && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.2 }}
                    className="overflow-hidden"
                  >
                    <pre className="codeblock mx-5 mb-4 overflow-x-auto rounded-xl border border-white/[0.08] bg-black/45 p-4 text-white/70">
                      {JSON.stringify(step.body, null, 2)}
                    </pre>
                  </motion.div>
                )}
              </AnimatePresence>
            </li>
          );
        })}
      </ol>

      {showActions && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] px-5 py-4">
          <div className="font-mono text-[10.5px] text-mist">
            approval token · {plan.approvalToken.slice(0, 12)}…
          </div>
          <div className="flex gap-2.5">
            {onReject && (
              <button
                onClick={onReject}
                disabled={Boolean(busy)}
                className="rounded-xl border border-white/12 px-4 py-2.5 text-sm text-mist transition-colors hover:border-coral/50 hover:text-coral disabled:opacity-40"
              >
                Reject
              </button>
            )}
            <button
              onClick={onApprove}
              disabled={Boolean(busy)}
              className="glow-signal inline-flex items-center gap-2 rounded-xl bg-signal px-5 py-2.5 text-sm font-semibold text-ink transition-all hover:brightness-110 disabled:opacity-50"
            >
              <Check size={15} />
              {busy ?? "Approve & create in Flagsmith"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
