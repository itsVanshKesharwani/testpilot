/**
 * The contract every Flagsmith client (real or demo) implements.
 * The engine only talks to this interface.
 */
import type {
  ConnectionInfo,
  ExperimentResults,
  ExperimentSummary,
  PlanInput,
} from "../types.js";

export interface ApplyResult {
  flagId: number;
  variantIds: Record<string, number>;
  metricId: number;
  experimentId: number;
}

export interface TrafficResult {
  sent: number;
  exposures: number;
  conversions: number;
}

export interface FlagsmithClient {
  readonly mode: "real" | "demo";
  connect(): Promise<ConnectionInfo>;
  applyPlan(input: PlanInput): Promise<ApplyResult>;
  startExperiment(experimentId: number): Promise<void>;
  listExperiments(): Promise<ExperimentSummary[]>;
  refreshResults(experimentId: number): Promise<void>;
  getResults(
    experimentId: number,
    input: PlanInput,
  ): Promise<ExperimentResults | null>;
  sendTraffic(
    experimentId: number,
    input: PlanInput,
    count: number,
    opts?: { conversionRate?: number },
  ): Promise<TrafficResult>;

  /**
   * Optional persistence for clients that keep their own memory (the
   * simulator). The engine stores whatever this returns in state.json and
   * hands it back on the next boot, so experiments, traffic splits and id
   * sequences survive a restart instead of vanishing or being reissued.
   */
  exportState?(): unknown;
  loadState?(data: unknown): void;
}
