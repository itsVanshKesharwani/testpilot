/**
 * TestPilot API - the backend behind the dashboard.
 *
 * Everything the browser can do goes through the engine, and the engine
 * refuses any mutating call without the plan's approval token. The
 * organisation API token never leaves this process.
 *
 * In production it also serves the built dashboard (apps/dashboard/dist).
 */
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { cors } from "hono/cors";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import {
  Engine,
  SNIPPET_LANGUAGES,
  TestPilotError,
  generateSnippet,
  type PlanInput,
  type SnippetLanguage,
} from "@testpilot/core";

const here = dirname(fileURLToPath(import.meta.url));
const distDir = resolve(here, "../../dashboard/dist");
const port = Number(process.env.PORT ?? 8787);

// Shares `.testpilot/state.json` with the CLI, MCP server and dashboard -
// the engine resolves it relative to the workspace root, not this cwd.
const engine = new Engine(process.env.TESTPILOT_STATE_DIR);
await engine.init();

const app = new Hono();
app.use("/api/*", cors());

/**
 * TestPilotError is always something the caller can act on (bad input, a
 * refused approval, Flagsmith saying no), so it must never masquerade as an
 * opaque 500. Anything genuinely unexpected still returns 500.
 */
function errorStatus(err: unknown): number {
  if (err instanceof TestPilotError) return err.status ?? 400;
  return 500;
}

app.onError((err, c) => {
  const message = err instanceof TestPilotError ? err.message : (err as Error).message;
  return c.json({ error: message }, errorStatus(err) as ContentfulStatusCode);
});

async function body<T = Record<string, any>>(c: any): Promise<T> {
  try {
    return (await c.req.json()) as T;
  } catch {
    return {} as T;
  }
}

/* ---------------- status & connection ---------------- */

app.get("/api/health", (c) => c.json({ ok: true, name: "testpilot", version: "0.1.0" }));

app.get("/api/status", (c) =>
  c.json({
    ...engine.status(),
    config: engine.configSummary(),
    snippetLanguages: SNIPPET_LANGUAGES,
  }),
);

app.post("/api/connect", async (c) => {
  const b = await body(c);
  if (b.mode === "real") {
    if (!b.baseUrl || !b.apiToken || !b.environmentKey) {
      throw new TestPilotError("baseUrl, apiToken and environmentKey are all required for real mode.", 400);
    }
    const info = await engine.connect({
      mode: "real",
      baseUrl: String(b.baseUrl),
      apiToken: String(b.apiToken),
      environmentKey: String(b.environmentKey),
    });
    return c.json({ ok: true, info, config: engine.configSummary() });
  }
  const info = await engine.connect({ mode: "demo" });
  return c.json({ ok: true, info, config: engine.configSummary() });
});

/* ---------------- plans & the approval lifecycle ---------------- */

app.post("/api/plan", async (c) => {
  const b = await body<{ input: PlanInput }>(c);
  if (!b.input) throw new TestPilotError("Missing plan input.", 400);
  const plan = await engine.createPlan(b.input);
  return c.json({ plan });
});

app.get("/api/plans", (c) => c.json({ plans: engine.listPlans() }));

app.get("/api/plans/:id", (c) => c.json({ plan: engine.getPlan(c.req.param("id")) }));

app.post("/api/plans/:id/approve", async (c) => {
  const b = await body(c);
  return c.json({ plan: await engine.approvePlan(c.req.param("id"), String(b.token ?? "")) });
});

app.post("/api/plans/:id/reject", async (c) => {
  const b = await body(c);
  return c.json({ plan: await engine.rejectPlan(c.req.param("id"), String(b.token ?? "")) });
});

app.post("/api/plans/:id/apply", async (c) => {
  const b = await body(c);
  const token = String(b.token ?? "");
  await engine.approvePlan(c.req.param("id"), token).catch((err) => {
    // Already approved is fine; anything else propagates.
    if (!(err instanceof TestPilotError && /already approved/.test(err.message))) throw err;
  });
  return c.json({ plan: await engine.applyPlan(c.req.param("id"), token) });
});

app.post("/api/plans/:id/start", async (c) => {
  const b = await body(c);
  return c.json({ plan: await engine.startExperiment(c.req.param("id"), String(b.token ?? "")) });
});

app.post("/api/plans/:id/traffic", async (c) => {
  const b = await body(c);
  const id = c.req.param("id");
  const result = await engine.sendTraffic(
    id,
    String(b.token ?? ""),
    Number(b.count ?? 0),
    b.conversionRate !== undefined ? Number(b.conversionRate) : undefined,
  );
  const plan = engine.getPlan(id);
  return c.json({ sent: result, traffic: engine.trafficFor(plan.resources?.experimentId ?? 0) });
});

app.get("/api/plans/:id/results", async (c) => {
  const results = await engine.getResults(c.req.param("id"));
  const plan = engine.getPlan(c.req.param("id"));
  return c.json({
    results,
    plan,
    traffic: engine.trafficFor(plan.resources?.experimentId ?? 0),
  });
});

app.post("/api/plans/:id/refresh", async (c) => {
  await engine.refreshResults(c.req.param("id"));
  return c.json({ ok: true });
});

app.get("/api/plans/:id/traffic", (c) => {
  const plan = engine.getPlan(c.req.param("id"));
  return c.json({ traffic: engine.trafficFor(plan.resources?.experimentId ?? 0) });
});

/* ---------------- snippets, experiments, activity ---------------- */

app.post("/api/snippets", async (c) => {
  const b = await body<{ planId?: string; language?: SnippetLanguage }>(c);
  if (!b.planId) throw new TestPilotError("planId is required.", 400);
  const plan = engine.getPlan(b.planId);
  const languages = b.language ? [b.language] : SNIPPET_LANGUAGES.map((l) => l.language);
  const snippets = languages.map((language) =>
    generateSnippet(language, {
      flagName: plan.input.flag.name,
      eventName: plan.input.metric.event,
      controlValue: plan.input.flag.controlValue,
      variantValues: plan.input.flag.variants.map((v) => v.value),
      environmentKey: engine.status().info?.environmentKey,
    }),
  );
  return c.json({ snippets });
});

app.get("/api/experiments", async (c) => c.json({ experiments: await engine.listExperiments() }));

app.get("/api/activity", (c) => c.json({ activity: engine.activity() }));

/* ---------------- dashboard ---------------- */

if (existsSync(distDir)) {
  app.use("/assets/*", serveStatic({ root: distDir }));
  app.get("*", async (c) => {
    if (c.req.path.startsWith("/api/")) return c.notFound();
    return c.html(await readFile(join(distDir, "index.html"), "utf8"));
  });
} else {
  app.get("*", (c) => {
    if (c.req.path.startsWith("/api/")) return c.notFound();
    return c.text(
      "TestPilot API is running, but the dashboard is not built yet.\n\n" +
        "Dev:  npm run dev        (dashboard on http://localhost:5173)\n" +
        "Build: npm run build     (this server will then serve it on this port)\n",
      200,
    );
  });
}

serve({ fetch: app.fetch, port }, (info) => {
  console.log(`TestPilot API  →  http://localhost:${info.port}`);
});
