/**
 * End-to-end test of the HTTP API the dashboard talks to.
 * Start the API first: npm run start
 * Run: npx tsx scripts/api-e2e.ts
 */
const BASE = "http://localhost:8787";

async function req<T = any>(path: string, opts: RequestInit = {}): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { "Content-Type": "application/json" },
    ...opts,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${opts.method ?? "GET"} ${path} → ${res.status}: ${JSON.stringify(data)}`);
  return data as T;
}

const post = <T = any>(path: string, body?: unknown) =>
  req<T>(path, { method: "POST", body: JSON.stringify(body ?? {}) });

function assert(cond: unknown, msg: string): void {
  if (!cond) throw new Error(`ASSERT FAILED: ${msg}`);
  console.log(`  ✓ ${msg}`);
}

async function main(): Promise<void> {
  console.log("1. health + dashboard");
  const health = await req("/api/health");
  assert(health.ok && health.name === "testpilot", "health endpoint responds");
  const html = await fetch(BASE).then((r) => r.text());
  assert(html.includes("TestPilot") && html.includes("/assets/"), "dashboard HTML served with built assets");

  console.log("2. status");
  const status = await req("/api/status");
  assert(status.mode === "demo" && status.connected, "boots connected in demo mode");
  assert(status.snippetLanguages.length === 5, "5 snippet languages advertised");

  console.log("3. plan");
  const { plan } = await post<{ plan: any }>("/api/plan", {
    input: {
      flag: {
        name: "api_e2e_test",
        controlValue: "orange",
        variants: [{ key: "green", value: "green", allocation: 50 }],
      },
      metric: { name: "Purchase completed", event: "purchase_completed", direction: "up" },
      experiment: {
        name: "API E2E experiment",
        hypothesis: "A greener CTA will lift purchases by at least 10 percent within 7 days.",
        rolloutPercentage: 100,
      },
    },
  });
  assert(plan.status === "draft" && plan.steps.length === 5, "draft plan with 5 steps created");

  console.log("4. approval gate");
  let blocked = false;
  try {
    await post(`/api/plans/${plan.id}/traffic`, { token: "bad", count: 10 });
  } catch (err) {
    blocked = /approval token/i.test((err as Error).message);
  }
  assert(blocked, "wrong approval token rejected by the API");

  console.log("5. apply + start");
  const applied = await post<{ plan: any }>(`/api/plans/${plan.id}/apply`, { token: plan.approvalToken });
  assert(applied.plan.status === "applied", "plan applied");
  assert(typeof applied.plan.resources.experimentId === "number", "experiment id returned to browser");
  const started = await post<{ plan: any }>(`/api/plans/${plan.id}/start`, { token: plan.approvalToken });
  assert(started.plan.status === "started", "experiment started");

  console.log("6. traffic + results");
  const traffic = await post<{ sent: any; traffic: any }>(`/api/plans/${plan.id}/traffic`, {
    token: plan.approvalToken,
    count: 600,
  });
  assert(traffic.sent.exposures === 600, `600 exposures recorded (${traffic.sent.exposures})`);
  assert(traffic.traffic.exposures === 600, "traffic total returned for the UI");
  const bundle = await req<{ results: any; plan: any; traffic: any }>(`/api/plans/${plan.id}/results`);
  assert(bundle.results.variants.length === 2, "control + variation in results");
  assert(typeof bundle.results.winProbability === "number", "verdict computed");
  assert(Object.keys(bundle.results.probabilityBest).length === 2, "probabilityBest map present");
  console.log(`    verdict: ${bundle.results.verdict}`);

  console.log("7. snippets + experiments + activity");
  const snippets = await post<{ snippets: any[] }>("/api/snippets", { planId: plan.id });
  assert(snippets.snippets.length === 5, "all 5 SDK snippets generated");
  assert(snippets.snippets.every((s) => s.code.includes("api_e2e_test")), "every snippet uses the plan's flag name");
  const experiments = await req<{ experiments: any[] }>("/api/experiments");
  assert(experiments.experiments.length >= 1, "experiment listed in the environment");
  const activity = await req<{ activity: any[] }>("/api/activity");
  assert(activity.activity.length >= 8, `activity trail captured (${activity.activity.length} entries)`);

  console.log("8. token never leaks");
  const status2 = await req("/api/status");
  assert(!JSON.stringify(status2).includes(plan.approvalToken), "approval token not exposed in status");

  console.log("\nAPI E2E PASSED ✅");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
