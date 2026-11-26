/**
 * End-to-end smoke test against the demo simulator.
 * Run: npx tsx scripts/smoke.ts
 */
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Engine, generateSnippet, type PlanInput } from "../packages/core/src/index.js";

const input: PlanInput = {
  flag: {
    name: "checkout_cta_test",
    controlValue: "orange",
    variants: [
      { key: "green", value: "green", allocation: 50 },
      { key: "blue", value: "blue", allocation: 30 },
    ],
  },
  metric: { name: "Purchase completed", event: "purchase_completed", direction: "up" },
  experiment: {
    name: "Green vs Orange CTA",
    hypothesis: "A greener checkout CTA will lift purchases by at least 10% within 7 days.",
    rolloutPercentage: 100,
  },
};

function assert(cond: unknown, msg: string): void {
  if (!cond) throw new Error(`ASSERT FAILED: ${msg}`);
  console.log(`  ✓ ${msg}`);
}

async function main(): Promise<void> {
const dir = await mkdtemp(join(tmpdir(), "testpilot-"));
const engine = new Engine(dir);
console.log("1. init + status");
await engine.init();
assert(engine.status().mode === "demo", "boots into demo mode");

console.log("2. create plan");
const plan = await engine.createPlan(input);
assert(plan.status === "draft", "plan starts as draft");
assert(plan.steps.length === 6, `six steps planned (flag + 2 variants + metric + experiment + start), got ${plan.steps.length}`);
assert(plan.steps[0].body && (plan.steps[0].body as any).type === "MULTIVARIATE", "flag step creates MULTIVARIATE flag");

console.log("3. approval gate");
let rejected = false;
try {
  await engine.applyPlan(plan.id, "wrong-token");
} catch (err) {
  rejected = /approval token/i.test((err as Error).message);
}
assert(rejected, "apply without the right token is refused");

let notApproved = false;
try {
  await engine.applyPlan(plan.id, plan.approvalToken);
} catch (err) {
  notApproved = /Approve the plan first/.test((err as Error).message);
}
assert(notApproved, "apply before approve is refused");

console.log("4. approve + apply");
await engine.approvePlan(plan.id, plan.approvalToken);
const applied = await engine.applyPlan(plan.id, plan.approvalToken);
assert(applied.status === "applied", "plan is applied");
assert(typeof applied.resources?.flagId === "number", "flag id recorded");
assert(Object.keys(applied.resources?.variantIds ?? {}).length === 2, "both variant ids recorded");
assert(typeof applied.resources?.experimentId === "number", "experiment id recorded");

console.log("5. start + traffic");
await engine.startExperiment(plan.id, plan.approvalToken);
const traffic = await engine.sendTraffic(plan.id, plan.approvalToken, 900);
assert(traffic.exposures === 900, `all 900 identities exposed, got ${traffic.exposures}`);
assert(traffic.conversions > 0, `some conversions happened (${traffic.conversions})`);

console.log("6. results + verdict");
const results = await engine.getResults(plan.id);
assert(results !== null, "results returned");
assert(results!.variants.length === 3, "control + 2 variations in results");
assert(typeof results!.winProbability === "number", "win probability computed");
assert(Boolean(results!.verdict), `verdict: "${results!.verdict}"`);
const sum = Object.values(results!.probabilityBest ?? {}).reduce((a, b) => a + b, 0);
assert(Math.abs(sum - 1) < 0.02, `probabilityBest sums to ~1 (${sum.toFixed(3)})`);

console.log("7. snippets");
const snippet = generateSnippet("python", {
  flagName: input.flag.name,
  eventName: input.metric.event,
  controlValue: input.flag.controlValue,
  variantValues: ["green", "blue"],
});
assert(snippet.code.includes("get_experiment_flag"), "python snippet records exposure");
assert(snippet.code.includes("purchase_completed"), "python snippet uses the plan's event");

console.log("8. list + activity");
const experiments = await engine.listExperiments();
assert(experiments.length === 1, "one experiment listed");
assert(engine.activity().length >= 8, "activity log captured the whole run");

console.log("\nSMOKE TEST PASSED ✅");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
