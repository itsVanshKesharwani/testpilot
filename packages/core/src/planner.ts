/**
 * Turns a PlanInput into a validated Plan with the exact API steps
 * TestPilot will perform once a human approves it.
 */
import { randomBytes } from "node:crypto";
import type { Plan, PlanInput, PlanStep } from "./types.js";
import { TestPilotError } from "./types.js";

const FLAG_NAME_RE = /^[a-z][a-z0-9_]{2,63}$/;
const EVENT_NAME_RE = /^[a-z][a-z0-9_]{1,63}$/;

export interface ValidationIssue {
  field: string;
  message: string;
}

export function validatePlanInput(input: PlanInput): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const { flag, metric, experiment } = input;

  if (!flag) {
    issues.push({ field: "flag", message: "Flag configuration is required." });
  } else {
    if (!flag.name?.trim()) {
      issues.push({ field: "flag.name", message: "Flag name is required." });
    } else if (!FLAG_NAME_RE.test(flag.name)) {
      issues.push({
        field: "flag.name",
        message:
          "Flag name must be snake_case: lowercase letters, numbers and underscores (e.g. checkout_cta_test).",
      });
    }
    if (!flag.controlValue?.trim()) {
      issues.push({
        field: "flag.controlValue",
        message: "Control value is required - it is what control users see.",
      });
    }
    if (!flag.variants?.length) {
      issues.push({
        field: "flag.variants",
        message: "Add at least one variation to compare against control.",
      });
    } else {
      const keys = new Set<string>();
      let total = 0;
      for (const [i, v] of flag.variants.entries()) {
        if (!v.key?.trim()) {
          issues.push({ field: `flag.variants[${i}].key`, message: "Every variation needs a key - exposures are attributed by key." });
        } else if (v.key === "control") {
          issues.push({ field: `flag.variants[${i}].key`, message: '"control" is reserved for the control variation.' });
        } else if (keys.has(v.key)) {
          issues.push({ field: `flag.variants[${i}].key`, message: `Duplicate key "${v.key}".` });
        } else {
          keys.add(v.key);
        }
        if (!v.value?.trim()) {
          issues.push({ field: `flag.variants[${i}].value`, message: "Every variation needs a value." });
        }
        if (!(v.allocation > 0)) {
          issues.push({ field: `flag.variants[${i}].allocation`, message: "Allocation must be greater than 0." });
        }
        total += Number(v.allocation) || 0;
      }
      if (flag.variants.length && total >= 100) {
        issues.push({
          field: "flag.variants",
          message: `Variations take ${total}% - leave some for control (control gets ${100 - total}%).`,
        });
      }
    }
  }

  if (!metric) {
    issues.push({ field: "metric", message: "Metric configuration is required." });
  } else {
    if (!metric.name?.trim()) {
      issues.push({ field: "metric.name", message: "Metric name is required." });
    }
    if (!metric.event?.trim()) {
      issues.push({
        field: "metric.event",
        message: "Event name is required - this is the event your app will send.",
      });
    } else if (!EVENT_NAME_RE.test(metric.event)) {
      issues.push({
        field: "metric.event",
        message:
          "Event name must be snake_case and match exactly what your code sends (e.g. purchase_completed).",
      });
    }
    if (metric.direction !== "up" && metric.direction !== "down") {
      issues.push({ field: "metric.direction", message: 'Direction must be "up" or "down".' });
    }
  }

  if (!experiment) {
    issues.push({ field: "experiment", message: "Experiment configuration is required." });
  } else {
    if (!experiment.name?.trim()) {
      issues.push({ field: "experiment.name", message: "Experiment name is required." });
    }
    if (!experiment.hypothesis?.trim()) {
      issues.push({
        field: "experiment.hypothesis",
        message: "A hypothesis is required: what change, on which metric, by how much.",
      });
    } else if (experiment.hypothesis.trim().length < 20) {
      issues.push({
        field: "experiment.hypothesis",
        message: "Hypothesis is too short - name the change, the metric and the expected effect.",
      });
    }
    const rollout = experiment.rolloutPercentage ?? 100;
    if (!(rollout >= 1 && rollout <= 100)) {
      issues.push({ field: "experiment.rolloutPercentage", message: "Rollout must be between 1 and 100." });
    }
  }

  return issues;
}

export function assertValidPlanInput(input: PlanInput): void {
  const issues = validatePlanInput(input);
  if (issues.length) {
    throw new TestPilotError(
      issues.map((i) => `${i.field}: ${i.message}`).join("\n"),
    );
  }
}

/** Build the ordered list of API calls that apply this plan. */
export function buildSteps(input: PlanInput): PlanStep[] {
  const { flag, metric, experiment } = input;
  const variantAllocationSum = flag.variants.reduce((s, v) => s + v.allocation, 0);
  const controlAllocation = 100 - variantAllocationSum;

  const steps: PlanStep[] = [
    {
      id: "create-flag",
      title: "Create multivariate flag",
      detail: `Flag "${flag.name}" with control value "${flag.controlValue}" (${controlAllocation}% of identities).`,
      method: "POST",
      path: "/api/v1/projects/{projectId}/features/",
      body: {
        name: flag.name,
        type: "MULTIVARIATE",
        initial_value: flag.controlValue,
        default_enabled: true,
        description: flag.description ?? `TestPilot experiment flag for ${experiment.name}`,
      },
    },
  ];

  for (const v of flag.variants) {
    steps.push({
      id: `create-variant-${v.key}`,
      title: `Add variation "${v.key}"`,
      detail: `Value "${v.value}", ${v.allocation}% of identities. The key labels every exposure.`,
      method: "POST",
      path: "/api/v1/projects/{projectId}/features/{flagId}/mv-options/",
      body: {
        type: "unicode",
        string_value: v.value,
        key: v.key,
        default_percentage_allocation: v.allocation,
      },
    });
  }

  steps.push({
    id: "create-metric",
    title: "Create metric",
    detail: `Event "${metric.event}" counted as ${metric.direction === "up" ? "success going up" : "success going down"} - name is case-sensitive.`,
    method: "POST",
    path: "/api/v1/environments/{environmentKey}/experiment-metrics/",
    body: {
      name: metric.name,
      aggregation: "occurrence",
      direction: metric.direction,
      description: metric.description,
      definition: { version: 1, event: metric.event },
    },
  });

  steps.push({
    id: "create-experiment",
    title: "Create experiment (draft)",
    detail: `"${experiment.name}" at ${experiment.rolloutPercentage}% rollout, variations split ${flag.variants
      .map((v) => `${v.key} ${v.allocation}%`)
      .join(", ")}, control ${controlAllocation}%. Not started yet - starting locks the flag.`,
    method: "POST",
    path: "/api/v1/environments/{environmentKey}/experiments/",
    body: {
      feature: "{flagId}",
      name: experiment.name,
      hypothesis: experiment.hypothesis,
      metrics: [{ metric: "{metricId}", expected_direction: metric.direction === "up" ? "increase" : "decrease" }],
      experiment_rollout: {
        enabled: true,
        rollout_percentage: experiment.rolloutPercentage,
        feature_state_value: { type: "string", value: flag.controlValue },
        multivariate_feature_state_values: flag.variants.map((v) => ({
          "{multivariate_feature_option}": "{variantId:" + v.key + "}",
          percentage_allocation: v.allocation,
        })),
      },
    },
  });

  steps.push({
    id: "start-experiment",
    title: "Start experiment",
    detail: "Locks the flag, turns on the rollout and begins collecting exposures. Only after your approval.",
    method: "POST",
    path: "/api/v1/environments/{environmentKey}/experiments/{experimentId}/start/",
  });

  return steps;
}

export function createPlanObject(input: PlanInput, mode: "real" | "demo"): Plan {
  assertValidPlanInput(input);
  return {
    id: `plan_${randomBytes(6).toString("hex")}`,
    createdAt: new Date().toISOString(),
    status: "draft",
    input,
    steps: buildSteps(input),
    approvalToken: randomBytes(16).toString("hex"),
    mode,
  };
}
