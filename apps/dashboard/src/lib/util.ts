import type { PlanInput } from "../types";

/** Palette for variations - control always gets mist grey. */
export const VARIANT_COLORS = ["#35f08a", "#8b7cff", "#ffc53d", "#ff6b4a", "#7ec8ff", "#f78fb3"];
export const CONTROL_COLOR = "#98a1b0";

export function variantColor(index: number): string {
  return VARIANT_COLORS[index % VARIANT_COLORS.length];
}

export function colorForKey(key: string, variants: { key: string }[], controlValue: string): string {
  if (key === "__control__" || key === "control" || key === controlValue) return CONTROL_COLOR;
  const idx = variants.findIndex((v) => v.key === key);
  return idx >= 0 ? variantColor(idx) : CONTROL_COLOR;
}

/** A ready-to-run default so anyone can click through in seconds. */
export const DEFAULT_PLAN: PlanInput = {
  flag: {
    name: "checkout_cta_test",
    controlValue: "orange",
    variants: [{ key: "green", value: "green", allocation: 50 }],
  },
  metric: {
    name: "Purchase completed",
    event: "purchase_completed",
    direction: "up",
  },
  experiment: {
    name: "Green vs Orange CTA",
    hypothesis:
      "A clearer green checkout CTA will lift purchases by at least 10% within 7 days.",
    rolloutPercentage: 100,
  },
};

export const FLAG_NAME_RE = /^[a-z][a-z0-9_]{2,63}$/;
export const EVENT_NAME_RE = /^[a-z][a-z0-9_]{1,63}$/;

export function validateDraft(draft: PlanInput): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!FLAG_NAME_RE.test(draft.flag.name)) {
    errors.flagName = "snake_case only: lowercase, numbers, underscores (min 3 chars).";
  }
  if (!draft.flag.controlValue.trim()) errors.controlValue = "Control value is required.";
  if (!draft.flag.variants.length) errors.variants = "Add at least one variation.";
  const sum = draft.flag.variants.reduce((s, v) => s + (Number(v.allocation) || 0), 0);
  if (sum >= 100) errors.variants = `Variations take ${sum}% - leave room for control.`;
  if (new Set(draft.flag.variants.map((v) => v.key)).size !== draft.flag.variants.length) {
    errors.variants = "Variation keys must be unique.";
  }
  if (draft.flag.variants.some((v) => v.key === "control")) {
    errors.variants = '"control" is reserved.';
  }
  if (!draft.metric.name.trim()) errors.metricName = "Metric name is required.";
  if (!EVENT_NAME_RE.test(draft.metric.event)) {
    errors.event = "snake_case, exactly what your code will send.";
  }
  if (!draft.experiment.name.trim()) errors.experimentName = "Experiment name is required.";
  if (draft.experiment.hypothesis.trim().length < 20) {
    errors.hypothesis = "Name the change, the metric and the expected effect (20+ chars).";
  }
  return errors;
}

export function pct(x: number | undefined, digits = 1): string {
  if (x === undefined || Number.isNaN(x)) return "—";
  return `${(x * 100).toFixed(digits)}%`;
}

export function num(x: number | undefined): string {
  if (x === undefined || Number.isNaN(x)) return "—";
  return x.toLocaleString("en-US");
}

export function shortTime(iso?: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return d.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

export function statusTone(status: string): "neutral" | "signal" | "coral" | "violet" | "amber" | "mist" {
  switch (status) {
    case "applied":
      return "violet";
    case "started":
    case "running":
      return "signal";
    case "completed":
      return "amber";
    case "rejected":
      return "coral";
    case "draft":
      return "neutral";
    default:
      return "mist";
  }
}
