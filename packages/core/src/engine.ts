/**
 * The engine ties everything together:
 *   plan -> approve (human) -> apply -> start -> traffic -> results
 *
 * It owns persistence (.testpilot/state.json), the activity log and the
 * active client (real Flagsmith or the simulator). Every mutating step
 * requires the plan's approval token - the "human approves changes"
 * guarantee, enforced in one place.
 */
import { existsSync, readFileSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type {
  ActivityEntry,
  ConnectionInfo,
  ExperimentResults,
  ExperimentSummary,
  Plan,
  PlanInput,
} from "./types.js";
import { TestPilotError } from "./types.js";
import { createPlanObject, validatePlanInput } from "./planner.js";
import type { FlagsmithClient, TrafficResult } from "./clients/types.js";
import { DemoFlagsmithClient } from "./clients/demo.js";
import { RealFlagsmithClient } from "./clients/real.js";

export type ConnectionConfig =
  | { mode: "demo" }
  | { mode: "real"; baseUrl: string; apiToken: string; environmentKey: string };

interface EngineState {
  connection: ConnectionConfig;
  plans: Record<string, Plan>;
  activity: ActivityEntry[];
  /** Simulated users sent per experiment (demo + real), for the UI. */
  traffic: Record<string, { sent: number; exposures: number; conversions: number }>;
  /** Simulator memory (experiments, id sequence) so restarts keep history. */
  demo?: unknown;
}

const MAX_ACTIVITY = 300;

/**
 * State must live in the same file no matter which surface opens it - the
 * API (`npm run start` runs with apps/api as cwd), the CLI, the MCP server
 * and `npm test` all have different working directories. Walk up to the
 * workspace root so every one of them shares `.testpilot/state.json`.
 */
function defaultStateDir(): string {
  let dir = process.cwd();
  let root: string | null = null;
  for (;;) {
    const pkgPath = join(dir, "package.json");
    if (existsSync(pkgPath)) {
      try {
        const pkg = JSON.parse(readFileSync(pkgPath, "utf8")) as { name?: string; workspaces?: unknown };
        if (pkg.name === "testpilot" || Array.isArray(pkg.workspaces)) {
          root = dir;
          break;
        }
      } catch {
        // unreadable package.json - keep walking
      }
    }
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  // Always inside `.testpilot/` - that folder is gitignored, so a real
  // Flagsmith token in state.json can never be committed by accident.
  return join(root ?? process.cwd(), ".testpilot");
}

export interface StatusView {
  connected: boolean;
  mode: "real" | "demo";
  info?: ConnectionInfo;
}

export class Engine {
  private state: EngineState;
  private client: FlagsmithClient | null = null;
  private info: ConnectionInfo | null = null;
  private readonly stateFile: string;
  private writing: Promise<void> = Promise.resolve();

  constructor(stateDir = defaultStateDir()) {
    this.stateFile = join(stateDir, "state.json");
    this.state = {
      connection: { mode: "demo" },
      plans: {},
      activity: [],
      traffic: {},
    };
  }

  async init(): Promise<void> {
    await mkdir(dirname(this.stateFile), { recursive: true });
    try {
      const raw = await readFile(this.stateFile, "utf8");
      const parsed = JSON.parse(raw) as EngineState;
      this.state = { ...this.state, ...parsed };
    } catch {
      // Fresh start - fine.
    }
    // Always boot into a usable state: demo if nothing configured.
    await this.ensureClient();
    this.log("info", "TestPilot ready", `Mode: ${this.state.connection.mode}`);
  }

  private async ensureClient(): Promise<FlagsmithClient> {
    if (this.client) return this.client;
    const conn = this.state.connection;
    this.client =
      conn.mode === "real"
        ? new RealFlagsmithClient({
            baseUrl: conn.baseUrl,
            apiToken: conn.apiToken,
            environmentKey: conn.environmentKey,
          })
        : new DemoFlagsmithClient();
    // Restore simulator memory (experiments + id sequence) before use.
    try {
      this.client.loadState?.(this.state.demo);
    } catch {
      // Corrupt snapshot - the simulator starts empty rather than refusing to boot.
    }
    try {
      this.info = await this.client.connect();
    } catch (err) {
      // Keep the config so a later connect() can retry; status() reports
      // connected: false and every call site surfaces the real error.
      this.log("error", "Connection failed", (err as Error).message);
      this.info = null;
    }
    return this.client;
  }

  /* ---------------- connection ---------------- */

  async connect(config: ConnectionConfig): Promise<ConnectionInfo> {
    this.state.connection = config;
    this.client = null;
    await this.ensureClient();
    const info = this.status().info;
    if (!info) {
      // ensureClient already logged the failure
      throw new TestPilotError(
        config.mode === "real"
          ? "Could not reach Flagsmith with those details. Check the URL, token and environment key."
          : "Simulator failed to start.",
        502,
      );
    }
    await this.save();
    this.log("info", `Connected (${config.mode})`, info.projectName ?? "");
    return info;
  }

  status(): StatusView {
    return {
      connected: Boolean(this.info),
      mode: this.state.connection.mode,
      info: this.info ?? undefined,
    };
  }

  /** Never expose the token outside the process. */
  configSummary(): { mode: "real" | "demo"; baseUrl?: string; environmentKey?: string; hasToken: boolean } {
    const c = this.state.connection;
    if (c.mode === "real") {
      return { mode: "real", baseUrl: c.baseUrl, environmentKey: c.environmentKey, hasToken: Boolean(c.apiToken) };
    }
    return { mode: "demo", hasToken: false };
  }

  /* ---------------- plans ---------------- */

  async createPlan(input: PlanInput): Promise<Plan> {
    const issues = validatePlanInput(input);
    if (issues.length) {
      throw new TestPilotError(issues.map((i) => `${i.field}: ${i.message}`).join("\n"));
    }
    await this.ensureClient();
    const plan = createPlanObject(input, this.state.connection.mode);
    this.state.plans[plan.id] = plan;
    this.log("plan", `Plan created: ${input.experiment.name}`, `${plan.steps.length} steps awaiting approval`);
    await this.save();
    return plan;
  }

  getPlan(id: string): Plan {
    const plan = this.state.plans[id];
    if (!plan) throw new TestPilotError(`Plan ${id} not found.`, 404);
    return plan;
  }

  listPlans(): Plan[] {
    return Object.values(this.state.plans).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async approvePlan(id: string, token: string): Promise<Plan> {
    const plan = this.requireToken(id, token);
    if (plan.status !== "draft") {
      throw new TestPilotError(`Plan is already ${plan.status}.`);
    }
    plan.status = "approved";
    this.log("approve", `Approved: ${plan.input.experiment.name}`, "A human said yes - applying next.");
    await this.save();
    return plan;
  }

  async rejectPlan(id: string, token: string): Promise<Plan> {
    const plan = this.requireToken(id, token);
    plan.status = "rejected";
    this.log("info", `Rejected: ${plan.input.experiment.name}`, "Nothing was changed in Flagsmith.");
    await this.save();
    return plan;
  }

  async applyPlan(id: string, token: string): Promise<Plan> {
    const plan = this.requireToken(id, token);
    if (plan.status !== "approved") {
      throw new TestPilotError("Approve the plan first - TestPilot never applies an unapproved plan.");
    }
    const client = await this.ensureClient();
    this.log("apply", `Applying: ${plan.input.experiment.name}`, "flag → variations → metric → experiment");
    try {
      const result = await client.applyPlan(plan.input);
      plan.resources = {
        ...plan.resources,
        flagId: result.flagId,
        variantIds: result.variantIds,
        metricId: result.metricId,
        experimentId: result.experimentId,
      };
      plan.status = "applied";
      this.log(
        "apply",
        `Created in Flagsmith: ${plan.input.flag.name}`,
        `flag #${result.flagId}, metric #${result.metricId}, experiment #${result.experimentId}`,
      );
    } catch (err) {
      plan.error = (err as Error).message;
      this.log("error", "Apply failed", plan.error);
      await this.save();
      throw err;
    }
    await this.save();
    return plan;
  }

  async startExperiment(id: string, token: string): Promise<Plan> {
    const plan = this.requireToken(id, token);
    if (plan.status !== "applied" && plan.status !== "started") {
      throw new TestPilotError("Apply the plan before starting the experiment.");
    }
    const experimentId = plan.resources?.experimentId;
    if (!experimentId) throw new TestPilotError("This plan has no experiment id.");
    const client = await this.ensureClient();
    try {
      await client.startExperiment(experimentId);
    } catch (err) {
      this.log("error", "Start failed", (err as Error).message);
      throw err;
    }
    plan.status = "started";
    this.log("start", `Running: ${plan.input.experiment.name}`, `experiment #${experimentId} is live`);
    await this.save();
    return plan;
  }

  async sendTraffic(
    id: string,
    token: string,
    count: number,
    conversionRate?: number,
  ): Promise<TrafficResult> {
    const plan = this.requireToken(id, token);
    if (plan.status !== "started") {
      throw new TestPilotError("Start the experiment before sending traffic.");
    }
    const experimentId = plan.resources?.experimentId;
    if (!experimentId) throw new TestPilotError("This plan has no experiment id.");
    if (!(count >= 1 && count <= 20000)) {
      throw new TestPilotError("Send between 1 and 20,000 simulated users.");
    }
    const client = await this.ensureClient();
    this.log("traffic", `Sending ${count} simulated users`, `experiment #${experimentId}`);
    try {
      const result = await client.sendTraffic(
        experimentId,
        plan.input,
        count,
        conversionRate !== undefined ? { conversionRate } : undefined,
      );
      const key = String(experimentId);
      const prev = this.state.traffic[key] ?? { sent: 0, exposures: 0, conversions: 0 };
      this.state.traffic[key] = {
        sent: prev.sent + result.sent,
        exposures: prev.exposures + result.exposures,
        conversions: prev.conversions + result.conversions,
      };
      this.log(
        "traffic",
        `${result.exposures} exposures, ${result.conversions} conversions recorded`,
        plan.input.metric.event,
      );
      await this.save();
      return result;
    } catch (err) {
      this.log("error", "Traffic failed", (err as Error).message);
      throw err;
    }
  }

  async getResults(id: string): Promise<ExperimentResults | null> {
    const plan = this.getPlan(id);
    const experimentId = plan.resources?.experimentId;
    if (!experimentId) return null;
    const client = await this.ensureClient();
    try {
      const results = await client.getResults(experimentId, plan.input);
      if (results) {
        this.log(
          "results",
          `Results: ${results.verdict ?? "updated"}`,
          results.winProbability !== undefined
            ? `chance to be best ${Math.round(results.winProbability * 100)}%`
            : undefined,
        );
        await this.save();
      }
      return results;
    } catch (err) {
      this.log("error", "Results failed", (err as Error).message);
      throw err;
    }
  }

  async refreshResults(id: string): Promise<void> {
    const plan = this.getPlan(id);
    const experimentId = plan.resources?.experimentId;
    if (!experimentId) throw new TestPilotError("This plan has no experiment id.");
    const client = await this.ensureClient();
    await client.refreshResults(experimentId);
    this.log("results", "Refreshed from the warehouse", plan.input.experiment.name);
    await this.save();
  }

  async listExperiments(): Promise<ExperimentSummary[]> {
    const client = await this.ensureClient();
    return client.listExperiments();
  }

  trafficFor(experimentId: number | string): { sent: number; exposures: number; conversions: number } {
    return this.state.traffic[String(experimentId)] ?? { sent: 0, exposures: 0, conversions: 0 };
  }

  /* ---------------- activity ---------------- */

  log(kind: ActivityEntry["kind"], message: string, detail?: string): void {
    this.state.activity.push({ at: new Date().toISOString(), kind, message, detail });
    if (this.state.activity.length > MAX_ACTIVITY) {
      this.state.activity.splice(0, this.state.activity.length - MAX_ACTIVITY);
    }
  }

  activity(): ActivityEntry[] {
    return [...this.state.activity].reverse();
  }

  /* ---------------- persistence ---------------- */

  private async save(): Promise<void> {
    // Fold the simulator's memory into the snapshot so a restart restores it.
    const exported = this.client?.exportState?.();
    if (exported !== undefined) this.state.demo = exported;

    this.writing = this.writing.then(async () => {
      try {
        // Re-create the folder every write: if it is deleted while the
        // process is alive the old code failed silently forever after.
        await mkdir(dirname(this.stateFile), { recursive: true });
        await writeFile(this.stateFile, JSON.stringify(this.state, null, 2), "utf8");
      } catch {
        // Non-fatal: the in-memory state is still authoritative.
      }
    });
    return this.writing;
  }

  private requireToken(id: string, token: string | undefined): Plan {
    const plan = this.getPlan(id);
    if (!token || token !== plan.approvalToken) {
      throw new TestPilotError("Missing or wrong approval token - a human must approve this change.", 403);
    }
    return plan;
  }
}
