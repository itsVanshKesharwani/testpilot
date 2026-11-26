/**
 * TestPilot core types.
 *
 * Everything in TestPilot flows through a Plan:
 *   draft -> approved -> applied -> started -> completed
 *
 * A Plan is a pure description of an experiment. Nothing touches
 * Flagsmith until a human approves it (approval token required).
 */

export type PlanStatus =
  | "draft"
  | "approved"
  | "applied"
  | "started"
  | "completed"
  | "rejected";

/** A non-control variation of the multivariate flag. */
export interface VariantInput {
  /** Unique label used to attribute exposures. Must NOT be "control" (reserved). */
  key: string;
  /** The value the flag returns for this variation, e.g. "green". */
  value: string;
  /** Percentage of identities inside the rollout that see this variation. */
  allocation: number;
}

export interface FlagInput {
  name: string;
  description?: string;
  /** The flag's own value = the control variation. */
  controlValue: string;
  variants: VariantInput[];
}

export interface MetricInput {
  name: string;
  /** Case-sensitive event name the app will send. */
  event: string;
  direction: "up" | "down";
  description?: string;
}

export interface ExperimentInput {
  name: string;
  hypothesis: string;
  /** Percentage of identities that enter the experiment at all (0-100). */
  rolloutPercentage: number;
}

export interface PlanInput {
  flag: FlagInput;
  metric: MetricInput;
  experiment: ExperimentInput;
}

/** One step TestPilot will perform, for the approval screen. */
export interface PlanStep {
  id: string;
  title: string;
  detail: string;
  method: "POST" | "GET" | "PUT";
  path: string;
  body?: unknown;
}

export interface Plan {
  id: string;
  createdAt: string;
  status: PlanStatus;
  input: PlanInput;
  /** Human-readable steps shown before approval. */
  steps: PlanStep[];
  /** Token that must accompany any mutating call. Issued on creation. */
  approvalToken: string;
  /** Populated once applied. */
  resources?: {
    projectId?: number;
    flagId?: number;
    variantIds?: Record<string, number>;
    metricId?: number;
    experimentId?: number;
  };
  /** Last error, if any step failed. */
  error?: string;
  /** Where the plan ran: real Flagsmith or the built-in simulator. */
  mode: "real" | "demo";
}

export interface VariantResult {
  key: string;
  value: string;
  /** Identities that saw this variation. */
  exposures: number;
  /** Conversions attributed to this variation. */
  conversions?: number;
  conversionRate?: number;
  /** Probability this variation is the best, 0-1. */
  probabilityBest?: number;
  /** Relative lift vs control, e.g. 0.082 = +8.2%. */
  lift?: number;
  allocation?: number;
}

export interface ExperimentResults {
  experimentId: number;
  name: string;
  status: string;
  metricName?: string;
  updatedAt?: string;
  variants: VariantResult[];
  /** Overall winner key, when the engine is confident enough. */
  winner?: string;
  /** 0-1 confidence that the winner beats control. */
  winProbability?: number;
  /** Probability each variation is the best, keyed by variation (control included). */
  probabilityBest?: Record<string, number>;
  /** Plain-English verdict for humans. */
  verdict?: string;
  /** The unmodified API payload, surfaced for transparency/debugging. */
  raw?: unknown;
}

export interface ExperimentSummary {
  id: number;
  name: string;
  status: string;
  featureName?: string;
  hypothesis?: string;
  createdAt?: string;
  resultsAvailable?: boolean;
}

export interface ConnectionInfo {
  mode: "real" | "demo";
  baseUrl?: string;
  environmentKey?: string;
  environmentName?: string;
  projectName?: string;
  projectId?: number;
  warehouseConnected?: boolean;
  /** True when we could not verify the warehouse (still usable for flags). */
  warehouseUnknown?: boolean;
}

export interface ActivityEntry {
  at: string;
  kind: "plan" | "approve" | "apply" | "start" | "traffic" | "results" | "error" | "info";
  message: string;
  detail?: string;
}

export class TestPilotError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
    public readonly body?: unknown,
  ) {
    super(message);
    this.name = "TestPilotError";
  }
}
