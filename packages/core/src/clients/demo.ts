/**
 * Demo client - a faithful Flagsmith simulator.
 *
 * Lets anyone (judges included) click through the entire experiment
 * lifecycle in seconds, with no Flagsmith account, no warehouse and no
 * code. Behaviour matches the real API: plans are "applied" with fake but
 * plausible ids, traffic produces exposures and conversions per variation,
 * and results run through the same Bayesian verdict engine used everywhere.
 *
 * Each experiment gets a hidden "truth": a conversion rate per variation.
 * Treatment beats control in ~3 of 4 experiments, so results converge the
 * way real A/B tests do rather than always handing over a win.
 */
import type { ConnectionInfo, ExperimentResults, ExperimentSummary, PlanInput, VariantResult } from "../types.js";
import { seededRng, computeVerdict } from "../verdict.js";
import type { ApplyResult, FlagsmithClient, TrafficResult } from "./types.js";

interface DemoVariant {
  key: string;
  value: string;
  allocation: number;
  exposures: number;
  conversions: number;
  /** Hidden true conversion rate - never shown directly. */
  trueRate: number;
}

interface DemoExperiment {
  id: number;
  name: string;
  flagName: string;
  metricEvent: string;
  metricName: string;
  hypothesis: string;
  status: "draft" | "running" | "completed";
  createdAt: string;
  controlValue: string;
  controlAllocation: number;
  controlRate: number;
  controlExposures: number;
  controlConversions: number;
  variants: DemoVariant[];
  rolloutPercentage: number;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const BASE_ID = 4200;

export class DemoFlagsmithClient implements FlagsmithClient {
  readonly mode = "demo" as const;

  private experiments = new Map<number, DemoExperiment>();
  private nextId = BASE_ID;
  private connected = false;

  async connect(): Promise<ConnectionInfo> {
    await sleep(350);
    this.connected = true;
    return {
      mode: "demo",
      baseUrl: "sim://flagsmith",
      environmentKey: "demo_environment_key",
      environmentName: "Production",
      projectName: "Demo Store",
      projectId: 1,
      warehouseConnected: true,
    };
  }

  async applyPlan(input: PlanInput): Promise<ApplyResult> {
    this.ensureConnected();
    await sleep(450);
    const flagId = this.nextId++;
    const variantIds: Record<string, number> = {};
    for (const v of input.flag.variants) variantIds[v.key] = this.nextId++;
    await sleep(250);
    const metricId = this.nextId++;
    await sleep(250);
    const experimentId = this.nextId++;

    // Hidden truth: control converts at ~4.2%. The first variation is usually
    // better (true rate sampled near 5.1%), the rest are noisier.
    const seed = hashString(input.flag.name + input.metric.event);
    const rng = seededRng(seed);
    const treatmentBoost = rng() < 0.75 ? 1 : -1; // usually a real winner
    const controlRate = 0.042;

    const totalAllocation = input.flag.variants.reduce((s, v) => s + v.allocation, 0);
    const variants: DemoVariant[] = input.flag.variants.map((v, i) => {
      const noise = (rng() - 0.5) * 0.02;
      const trueRate =
        i === 0
          ? Math.max(0.005, controlRate + treatmentBoost * (0.006 + rng() * 0.012))
          : Math.max(0.005, controlRate + noise);
      return {
        key: v.key,
        value: v.value,
        allocation: v.allocation,
        exposures: 0,
        conversions: 0,
        trueRate,
      };
    });

    this.experiments.set(experimentId, {
      id: experimentId,
      name: input.experiment.name,
      flagName: input.flag.name,
      metricEvent: input.metric.event,
      metricName: input.metric.name,
      hypothesis: input.experiment.hypothesis,
      status: "draft",
      createdAt: new Date().toISOString(),
      controlValue: input.flag.controlValue,
      controlAllocation: 100 - totalAllocation,
      controlRate,
      controlExposures: 0,
      controlConversions: 0,
      variants,
      rolloutPercentage: input.experiment.rolloutPercentage,
    });

    return { flagId, variantIds, metricId, experimentId };
  }

  async startExperiment(experimentId: number): Promise<void> {
    const exp = this.requireExperiment(experimentId);
    await sleep(400);
    exp.status = "running";
  }

  async listExperiments(): Promise<ExperimentSummary[]> {
    await sleep(200);
    return [...this.experiments.values()]
      .sort((a, b) => b.id - a.id)
      .map((e) => ({
        id: e.id,
        name: e.name,
        status: e.status,
        featureName: e.flagName,
        hypothesis: e.hypothesis,
        createdAt: e.createdAt,
        resultsAvailable: e.variants.some((v) => v.exposures > 0),
      }));
  }

  async refreshResults(): Promise<void> {
    await sleep(500); // simulated warehouse refresh
  }

  async getResults(experimentId: number, input: PlanInput): Promise<ExperimentResults | null> {
    const exp = this.requireExperiment(experimentId);
    await sleep(350);

    const stats = [
      {
        key: "__control__",
        exposures: exp.controlExposures,
        conversions: exp.controlConversions,
      },
      ...exp.variants.map((v) => ({
        key: v.key,
        exposures: v.exposures,
        conversions: v.conversions,
      })),
    ];

    const verdict = computeVerdict(stats, "__control__");
    const controlExposures = stats[0].exposures;
    const controlConversions = stats[0].conversions;

    const variants: VariantResult[] = [
      {
        key: "__control__",
        value: exp.controlValue,
        exposures: controlExposures,
        conversions: controlConversions,
        conversionRate: controlExposures ? controlConversions / controlExposures : 0,
        probabilityBest: verdict?.probabilityBest["__control__"],
        allocation: exp.controlAllocation,
      },
      ...exp.variants.map((v) => ({
        key: v.key,
        value: v.value,
        exposures: v.exposures,
        conversions: v.conversions,
        conversionRate: v.exposures ? v.conversions / v.exposures : 0,
        probabilityBest: verdict?.probabilityBest[v.key],
        lift:
          controlExposures > 0 && controlConversions > 0 && v.exposures > 0
            ? (v.conversions / v.exposures - controlConversions / controlExposures) /
              (controlConversions / controlExposures)
            : undefined,
        allocation: v.allocation,
      })),
    ];

    const winner = verdict?.winner;
    return {
      experimentId,
      name: exp.name,
      status: exp.status,
      metricName: exp.metricName,
      updatedAt: new Date().toISOString(),
      variants,
      winner: winner === "__control__" ? "__control__" : winner,
      winProbability: verdict?.winnerProbability,
      probabilityBest: verdict?.probabilityBest,
      verdict: verdict?.verdict ?? "Not enough exposures yet - send some traffic.",
    };
  }

  async sendTraffic(
    experimentId: number,
    input: PlanInput,
    count: number,
    _opts?: { conversionRate?: number },
  ): Promise<TrafficResult> {
    const exp = this.requireExperiment(experimentId);
    if (exp.status !== "running") {
      throw new Error("Experiment is not running - start it first.");
    }

    const rng = seededRng((Date.now() ^ experimentId) >>> 0);
    let exposures = 0;
    let conversions = 0;

    // Small batches with micro-delays so the UI can animate progress.
    const batchSize = Math.max(10, Math.ceil(count / 8));
    let sent = 0;
    while (sent < count) {
      const n = Math.min(batchSize, count - sent);
      for (let i = 0; i < n; i++) {
        sent++;
        // Bucket this identity: roll the dice on the variation split.
        // Anything above the variation weights falls into control - control
        // takes whatever the variations do not.
        const roll = rng() * 100;
        let cursor = 0;
        let chosen: DemoVariant | null = null;
        for (const v of exp.variants) {
          cursor += v.allocation;
          if (roll < cursor) {
            chosen = v;
            break;
          }
        }

        if (chosen) {
          chosen.exposures++;
          exposures++;
          if (rng() < chosen.trueRate) {
            chosen.conversions++;
            conversions++;
          }
        } else {
          exp.controlExposures++;
          exposures++;
          if (rng() < exp.controlRate) {
            exp.controlConversions++;
            conversions++;
          }
        }
      }
      await sleep(60);
    }

    if (
      exp.status === "running" &&
      exp.controlExposures >= 40 &&
      exp.variants.every((v) => v.exposures >= 40)
    ) {
      exp.status = "completed";
    }
    return { sent, exposures, conversions };
  }

  /**
   * Persisted with the engine's state.json. Without this a restart emptied
   * the simulator (every old plan then failed with "Experiment not found")
   * and the id counter restarted at 4200, handing a *new* plan an id an
   * *old* plan already owned - which silently merged their traffic totals.
   */
  exportState(): { nextId: number; experiments: DemoExperiment[] } {
    return { nextId: this.nextId, experiments: [...this.experiments.values()] };
  }

  loadState(data: unknown): void {
    if (!data || typeof data !== "object") return;
    const snap = data as { nextId?: unknown; experiments?: unknown };
    const list = Array.isArray(snap.experiments) ? (snap.experiments as DemoExperiment[]) : [];
    this.experiments = new Map(list.filter((e) => e && typeof e.id === "number").map((e) => [e.id, e]));

    // Never reissue an id that is already on record, whatever the snapshot says.
    const highest = [...this.experiments.keys()].reduce((m, id) => Math.max(m, id), BASE_ID);
    const saved = typeof snap.nextId === "number" ? snap.nextId : BASE_ID;
    this.nextId = Math.max(saved, highest + 1, BASE_ID);
    this.connected = true;
  }

  private ensureConnected(): void {
    if (!this.connected) throw new Error("Not connected. Call connect() first.");
  }

  private requireExperiment(id: number): DemoExperiment {
    const exp = this.experiments.get(id);
    if (!exp) throw new Error(`Experiment ${id} not found in the simulator.`);
    return exp;
  }
}

function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
