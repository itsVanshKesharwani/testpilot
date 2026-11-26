/**
 * Real Flagsmith client - talks to the Management API with an
 * Organisation API token (`Authorization: Api-Key ...`).
 *
 * Endpoint shapes follow Flagsmith's own source (api/ project):
 *   POST /projects/{id}/features/                     create multivariate flag
 *   POST /projects/{id}/features/{fid}/mv-options/    add keyed variation
 *   POST /environments/{key}/experiment-metrics/      create metric
 *   POST /environments/{key}/experiments/             create experiment (draft)
 *   POST /environments/{key}/experiments/{id}/start/  start it
 *   POST /environments/{key}/experiments/{id}/results/refresh/
 *   GET  /environments/{key}/experiments/{id}/results/
 *
 * Results payloads are beta and evolve, so parsing is deliberately
 * defensive: we walk the payload for variation stats, then run our own
 * Bayesian verdict on top of whatever counts we find.
 */
import { Flagsmith } from "@flagsmith/nodejs";
import type { ConnectionInfo, ExperimentResults, ExperimentSummary, PlanInput, VariantResult } from "../types.js";
import { TestPilotError } from "../types.js";
import { computeVerdict } from "../verdict.js";
import type { ApplyResult, FlagsmithClient, TrafficResult } from "./types.js";

export interface RealConfig {
  /** Management API base, e.g. https://api.flagsmith.com or http://localhost:8000 */
  baseUrl: string;
  /** Organisation API token (never sent to the browser, never logged). */
  apiToken: string;
  /** Public environment key - the one your SDK uses. */
  environmentKey: string;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function normalizeBaseUrl(url: string): string {
  let u = (url || "").trim().replace(/\/+$/, "");
  if (!u) return u;
  if (!/^https?:\/\//i.test(u)) u = `https://${u}`;
  u = u.replace(/\/api\/v1$/i, "");
  return u;
}

function isSaaS(base: string): boolean {
  return /(^|\.)flagsmith\.com$/i.test(new URL(base).hostname);
}

function asList(payload: unknown): unknown[] {
  if (Array.isArray(payload)) return payload;
  if (payload && typeof payload === "object" && Array.isArray((payload as any).results)) {
    return (payload as any).results;
  }
  return [];
}

export class RealFlagsmithClient implements FlagsmithClient {
  readonly mode = "real" as const;
  private projectId?: number;
  private projectName?: string;
  private environmentName?: string;

  constructor(private readonly config: RealConfig) {}

  private base(): string {
    return normalizeBaseUrl(this.config.baseUrl);
  }

  private url(path: string): string {
    return `${this.base()}/api/v1${path}`;
  }

  private async req<T = unknown>(
    path: string,
    opts: { method?: string; body?: unknown; expect?: number[] } = {},
  ): Promise<T> {
    const method = opts.method ?? "GET";
    let res: Response;
    try {
      res = await fetch(this.url(path), {
        method,
        headers: {
          Authorization: `Api-Key ${this.config.apiToken}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      });
    } catch (err) {
      throw new TestPilotError(
        `Cannot reach Flagsmith at ${this.base()} (${(err as Error).message}). Is it running and is the URL right?`,
      );
    }

    const text = await res.text();
    let parsed: unknown = undefined;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = text;
      }
    }

    const ok = opts.expect
      ? opts.expect.includes(res.status)
      : res.status >= 200 && res.status < 300;
    if (!ok) {
      const detail =
        typeof parsed === "string"
          ? parsed.slice(0, 400)
          : parsed
            ? JSON.stringify(parsed).slice(0, 400)
            : res.statusText;
      throw new TestPilotError(`${method} ${path} failed (${res.status}): ${detail}`, res.status, parsed);
    }
    return parsed as T;
  }

  async connect(): Promise<ConnectionInfo> {
    // 1. Validate the token.
    const orgs = asList(await this.req("/organisations/"));
    if (!orgs.length) {
      throw new TestPilotError("This API token can see no organisations. Check the token.");
    }

    // 2. Find the environment by its public key.
    const environments = asList(await this.req("/environments/"));
    const env = environments.find(
      (e: any) => e && (e.api_key === this.config.environmentKey || e.key === this.config.environmentKey),
    ) as any;
    if (!env) {
      throw new TestPilotError(
        `No environment with key ${this.config.environmentKey.slice(0, 8)}… found for this token.`,
      );
    }
    this.environmentName = env.name;

    // 3. Resolve its project.
    const projects = asList(await this.req("/projects/"));
    const project = projects.find((p: any) => p && p.id === env.project) as any;
    if (project) {
      this.projectId = project.id;
      this.projectName = project.name;
    }

    // 4. Check for a warehouse (required for experimentation events).
    let warehouseConnected: boolean | undefined;
    let warehouseUnknown = false;
    try {
      const conns = asList(
        await this.req(`/environments/${this.config.environmentKey}/warehouse-connections/`, {
          expect: [200, 404],
        }),
      );
      warehouseConnected = conns.length > 0;
    } catch {
      warehouseUnknown = true;
    }

    return {
      mode: "real",
      baseUrl: this.base(),
      environmentKey: this.config.environmentKey,
      environmentName: this.environmentName,
      projectName: this.projectName,
      projectId: this.projectId,
      warehouseConnected,
      warehouseUnknown,
    };
  }

  async applyPlan(input: PlanInput): Promise<ApplyResult> {
    if (this.projectId === undefined) await this.connect();
    const pid = this.projectId!;
    const envKey = this.config.environmentKey;

    // 1. Multivariate flag (control = the flag's own value).
    const flag: any = await this.req(`/projects/${pid}/features/`, {
      method: "POST",
      body: {
        name: input.flag.name,
        type: "MULTIVARIATE",
        initial_value: input.flag.controlValue,
        default_enabled: true,
        description: input.flag.description ?? `TestPilot experiment: ${input.experiment.name}`,
      },
    });
    const flagId = flag.id;
    if (!flagId) throw new TestPilotError(`Flag created but no id came back: ${JSON.stringify(flag).slice(0, 200)}`);

    // 2. Keyed variations (keys are only writable on the mv-options endpoint).
    const variantIds: Record<string, number> = {};
    for (const v of input.flag.variants) {
      const opt: any = await this.req(`/projects/${pid}/features/${flagId}/mv-options/`, {
        method: "POST",
        body: {
          type: "unicode",
          string_value: v.value,
          key: v.key,
          default_percentage_allocation: v.allocation,
          feature: flagId,
        },
      });
      if (!opt.id) throw new TestPilotError(`Variation "${v.key}" created but no id came back.`);
      variantIds[v.key] = opt.id;
    }

    // 3. Metric.
    const metric: any = await this.req(`/environments/${envKey}/experiment-metrics/`, {
      method: "POST",
      body: {
        name: input.metric.name,
        aggregation: "occurrence",
        direction: input.metric.direction,
        ...(input.metric.description ? { description: input.metric.description } : {}),
        definition: { version: 1, event: input.metric.event },
      },
    });
    if (!metric.id) throw new TestPilotError(`Metric created but no id came back.`);
    const metricId = metric.id;

    // 4. Experiment draft (not started - starting locks the flag).
    const experiment: any = await this.req(`/environments/${envKey}/experiments/`, {
      method: "POST",
      body: {
        feature: flagId,
        name: input.experiment.name,
        hypothesis: input.experiment.hypothesis,
        metrics: [
          { metric: metricId, expected_direction: input.metric.direction === "up" ? "increase" : "decrease" },
        ],
        experiment_rollout: {
          enabled: true,
          rollout_percentage: input.experiment.rolloutPercentage,
          feature_state_value: { type: "string", value: input.flag.controlValue },
          multivariate_feature_state_values: input.flag.variants.map((v) => ({
            multivariate_feature_option: variantIds[v.key],
            percentage_allocation: v.allocation,
          })),
        },
      },
    });
    if (!experiment.id) throw new TestPilotError(`Experiment created but no id came back.`);

    return { flagId, variantIds, metricId, experimentId: experiment.id };
  }

  async startExperiment(experimentId: number): Promise<void> {
    await this.req(`/environments/${this.config.environmentKey}/experiments/${experimentId}/start/`, {
      method: "POST",
      body: {},
    });
  }

  async listExperiments(): Promise<ExperimentSummary[]> {
    const raw = asList(await this.req(`/environments/${this.config.environmentKey}/experiments/`));
    return raw.map((e: any) => ({
      id: e.id,
      name: e.name ?? `Experiment ${e.id}`,
      status: (e.status ?? e.state ?? "unknown") as string,
      featureName:
        typeof e.feature === "object" && e.feature ? e.feature.name : e.feature_name ?? undefined,
      hypothesis: e.hypothesis ?? undefined,
      createdAt: e.created_at ?? e.createdAt ?? undefined,
      resultsAvailable: undefined,
    }));
  }

  async refreshResults(experimentId: number): Promise<void> {
    try {
      await this.req(`/environments/${this.config.environmentKey}/experiments/${experimentId}/results/refresh/`, {
        method: "POST",
        body: {},
        expect: [200, 201, 204],
      });
    } catch (err) {
      if (err instanceof TestPilotError && (err.status === 429 || /5 minutes|rate/i.test(err.message))) {
        throw new TestPilotError(
          "Flagsmith computes results at most once every 5 minutes - the current figures are already fresh enough.",
          429,
        );
      }
      throw err;
    }
  }

  async getResults(experimentId: number, input: PlanInput): Promise<ExperimentResults | null> {
    const raw = await this.req(`/environments/${this.config.environmentKey}/experiments/${experimentId}/results/`, {
      expect: [200, 204],
    });
    if (raw === null || raw === undefined) return null;
    return normalizeResults(raw, input, experimentId);
  }

  async sendTraffic(
    experimentId: number,
    input: PlanInput,
    count: number,
    opts: { conversionRate?: number } = {},
  ): Promise<TrafficResult> {
    const base = this.base();
    const saas = isSaaS(base);
    const client = new Flagsmith({
      environmentKey: this.config.environmentKey,
      apiUrl: saas ? "https://edge.api.flagsmith.com/api/v1/" : `${base}/api/v1/`,
      enableEvents: true,
      eventProcessorConfig: {
        eventsApiUrl: saas ? "https://events.api.flagsmith.com/" : `${base}/api/`,
        flushInterval: 0, // we flush explicitly at the end
      },
    });

    const conversionRate = opts.conversionRate ?? 0.05;
    const rng = mulberry32((Date.now() ^ experimentId) >>> 0);
    let exposures = 0;
    let conversions = 0;
    const concurrency = 16;
    let next = 0;

    async function worker(self: RealFlagsmithClient): Promise<void> {
      for (;;) {
        const i = next++;
        if (i >= count) return;
        const identifier = `tp_${experimentId}_${i}`;
        try {
          await client.getExperimentFlag(input.flag.name, identifier);
          exposures++;
          if (rng() < conversionRate) {
            client.trackEvent(input.metric.event, { identifier, value: 1 });
            conversions++;
          }
        } catch {
          // The SDK skips events silently rather than throwing; if a single
          // identity fails we keep going so one bad id cannot sink a run.
        }
        if ((i & 31) === 0) await sleep(0);
      }
    }

    try {
      await Promise.all(Array.from({ length: concurrency }, () => worker(this)));
      await client.flushEvents();
    } finally {
      await client.close(2000).catch(() => undefined);
    }

    return { sent: count, exposures, conversions };
  }
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ------------------------------------------------------------------ */
/* Results normalisation                                               */
/* ------------------------------------------------------------------ */

interface FoundStat {
  key: string;
  exposures?: number;
  conversions?: number;
  rate?: number;
  probabilityBest?: number;
  probabilityBeatsControl?: number;
  lift?: number;
  isControl?: boolean;
}

const WRAPPER_KEYS = new Set([
  "metric",
  "metrics",
  "result",
  "results",
  "experiment",
  "experiments",
  "feature",
  "options",
  "meta",
  "metadata",
  "config",
  "configuration",
]);

function pickNumber(obj: any, names: string[]): number | undefined {
  for (const n of names) {
    const v = obj?.[n];
    if (typeof v === "number" && Number.isFinite(v)) return v;
  }
  return undefined;
}

function looksLikeStat(v: any): boolean {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  const hasKey =
    typeof v.key === "string" ||
    typeof v.variant === "string" ||
    typeof v.variant_key === "string" ||
    typeof v.name === "string" ||
    typeof v.label === "string";
  const hasNumbers =
    pickNumber(v, ["exposure_count", "exposures", "users", "user_count", "count", "enrolled"]) !==
      undefined ||
    pickNumber(v, ["conversion_count", "conversions", "events"]) !== undefined ||
    pickNumber(v, ["conversion_rate", "rate", "value"]) !== undefined;
  return hasKey && hasNumbers;
}

function statKey(v: any): string {
  return String(v.key ?? v.variant ?? v.variant_key ?? v.name ?? v.label);
}

function walk(node: unknown, found: FoundStat[], depth: number): void {
  if (depth > 8 || node === null || node === undefined) return;

  if (Array.isArray(node)) {
    for (const item of node) {
      if (looksLikeStat(item)) found.push(toStat(item));
      else walk(item, found, depth + 1);
    }
    return;
  }

  if (typeof node === "object") {
    const obj = node as Record<string, unknown>;
    // Object map keyed by variation key, e.g. { control: {...}, green: {...} }
    const entries = Object.entries(obj).filter(([k, v]) => !WRAPPER_KEYS.has(k) && looksLikeStat(v));
    if (entries.length >= 2) {
      for (const [k, v] of entries) {
        const s = toStat(v);
        if (!s.key || s.key === k) s.key = k;
        found.push(s);
      }
      return;
    }
    for (const v of Object.values(obj)) walk(v, found, depth + 1);
  }
}

function toStat(v: any): FoundStat {
  const exposures = pickNumber(v, ["exposure_count", "exposures", "users", "user_count", "enrolled", "count"]);
  const conversions = pickNumber(v, ["conversion_count", "conversions", "events"]);
  const rate = pickNumber(v, ["conversion_rate", "rate"]);
  const probabilityBest = pickNumber(v, [
    "probability_best",
    "chance_to_be_best",
    "probability_of_being_best",
    "win_probability",
    "probability_beat_control",
    "probability_of_beating_control",
  ]);
  const probabilityBeatsControl = pickNumber(v, [
    "probability_beat_control",
    "probability_of_beating_control",
    "chance_to_beat_control",
  ]);
  const liftRaw = pickNumber(v, ["lift", "lift_vs_control", "delta", "relative_delta"]);
  return {
    key: statKey(v),
    exposures,
    conversions,
    rate,
    probabilityBest,
    probabilityBeatsControl,
    lift: liftRaw !== undefined && Math.abs(liftRaw) > 1.5 ? liftRaw / 100 : liftRaw,
    isControl: v.is_control === true || v.control === true,
  };
}

export function normalizeResults(raw: unknown, input: PlanInput, experimentId: number): ExperimentResults {
  const found: FoundStat[] = [];
  walk(raw, found, 0);

  // De-duplicate by key, keeping the entry with the most information.
  const byKey = new Map<string, FoundStat>();
  for (const s of found) {
    const prev = byKey.get(s.key);
    if (!prev || score(s) > score(prev)) byKey.set(s.key, s);
  }
  let stats = [...byKey.values()];

  const variantKeys = new Set(input.flag.variants.map((v) => v.key));
  // Identify control: explicit flag, else "control", else the control value,
  // else whatever is not a known variation.
  let control = stats.find((s) => s.isControl);
  if (!control) control = stats.find((s) => s.key === "control");
  if (!control) control = stats.find((s) => s.key === input.flag.controlValue);
  if (!control) control = stats.find((s) => !variantKeys.has(s.key));
  const controlKey = control?.key ?? "__control__";

  // Fill in values we could not find (rates from counts, etc.).
  const normalised: FoundStat[] = stats.map((s) => {
    const rate =
      s.rate ??
      (s.exposures && s.conversions !== undefined ? s.conversions / s.exposures : undefined);
    return { ...s, rate };
  });

  const verdict = computeVerdict(
    normalised
      .filter((s) => s.exposures !== undefined)
      .map((s) => ({
        key: s.key,
        exposures: s.exposures!,
        conversions: s.conversions ?? Math.round((s.rate ?? 0) * s.exposures!),
      })),
    controlKey,
  );

  const controlStat = normalised.find((s) => s.key === controlKey);
  const controlRate = controlStat?.rate;

  const variants: VariantResult[] = normalised.map((s) => ({
    key: s.key,
    value: s.key === controlKey ? input.flag.controlValue : (variantKeys.has(s.key) ? valueFor(input, s.key) : s.key),
    exposures: s.exposures ?? 0,
    conversions: s.conversions,
    conversionRate: s.rate,
    probabilityBest: verdict?.probabilityBest[s.key] ?? s.probabilityBest,
    lift:
      s.key !== controlKey && s.rate !== undefined && controlRate
        ? (s.rate - controlRate) / controlRate
        : s.lift,
    allocation: s.key === controlKey ? undefined : allocationFor(input, s.key),
  }));

  // Prefer Flagsmith's own probability when our engine lacks data.
  const winnerFromApi = normalised.reduce<FoundStat | null>((best, s) => {
    const p = s.probabilityBest;
    if (p === undefined) return best;
    if (!best || (best.probabilityBest ?? -1) < p) return s;
    return best;
  }, null);

  const winner = verdict?.winner ?? winnerFromApi?.key;
  const winProbability =
    verdict?.winnerProbability ??
    winnerFromApi?.probabilityBest;

  let verdictText = verdict?.verdict;
  if (!verdictText && winner && winProbability !== undefined) {
    verdictText =
      winner === controlKey
        ? `Control leads at ${Math.round(winProbability * 100)}%. No winner yet.`
        : `"${winner}" is ahead with ${Math.round(winProbability * 100)}% chance to be best.`;
  }

  return {
    experimentId,
    name: input.experiment.name,
    status: "unknown",
    metricName: input.metric.name,
    updatedAt: new Date().toISOString(),
    variants,
    winner,
    winProbability,
    probabilityBest: verdict?.probabilityBest,
    verdict: verdictText ?? "Results are still being computed - refresh in a moment.",
    raw,
  };
}

function score(s: FoundStat): number {
  return (
    (s.exposures !== undefined ? 2 : 0) +
    (s.conversions !== undefined ? 2 : 0) +
    (s.probabilityBest !== undefined ? 1 : 0) +
    (s.rate !== undefined ? 1 : 0)
  );
}

function valueFor(input: PlanInput, key: string): string {
  return input.flag.variants.find((v) => v.key === key)?.value ?? key;
}

function allocationFor(input: PlanInput, key: string): number | undefined {
  return input.flag.variants.find((v) => v.key === key)?.allocation;
}
