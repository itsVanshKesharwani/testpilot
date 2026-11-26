/**
 * Types mirrored from @testpilot/core. The dashboard deliberately does not
 * import the core package: core pulls in node:crypto and node:fs, which must
 * never enter the browser bundle. The API is the contract.
 */

export type PlanStatus = "draft" | "approved" | "applied" | "started" | "completed" | "rejected";

export interface VariantInput {
  key: string;
  value: string;
  allocation: number;
}

export interface FlagInput {
  name: string;
  description?: string;
  controlValue: string;
  variants: VariantInput[];
}

export interface MetricInput {
  name: string;
  event: string;
  direction: "up" | "down";
  description?: string;
}

export interface ExperimentInput {
  name: string;
  hypothesis: string;
  rolloutPercentage: number;
}

export interface PlanInput {
  flag: FlagInput;
  metric: MetricInput;
  experiment: ExperimentInput;
}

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
  steps: PlanStep[];
  approvalToken: string;
  resources?: {
    projectId?: number;
    flagId?: number;
    variantIds?: Record<string, number>;
    metricId?: number;
    experimentId?: number;
  };
  error?: string;
  mode: "real" | "demo";
}

export interface VariantResult {
  key: string;
  value: string;
  exposures: number;
  conversions?: number;
  conversionRate?: number;
  probabilityBest?: number;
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
  winner?: string;
  winProbability?: number;
  probabilityBest?: Record<string, number>;
  verdict?: string;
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
  warehouseUnknown?: boolean;
}

export interface ActivityEntry {
  at: string;
  kind: "plan" | "approve" | "apply" | "start" | "traffic" | "results" | "error" | "info";
  message: string;
  detail?: string;
}

export interface StatusResponse {
  connected: boolean;
  mode: "real" | "demo";
  info?: ConnectionInfo;
  config: {
    mode: "real" | "demo";
    baseUrl?: string;
    environmentKey?: string;
    hasToken: boolean;
  };
  snippetLanguages: { language: string; label: string }[];
}

export interface Snippet {
  language: string;
  label: string;
  install: string;
  filename: string;
  code: string;
}

export interface TrafficStats {
  sent: number;
  exposures: number;
  conversions: number;
}
