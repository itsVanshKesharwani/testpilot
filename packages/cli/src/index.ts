#!/usr/bin/env node
/**
 * TestPilot CLI - the same lifecycle as the MCP server, from a terminal.
 *
 *   testpilot status
 *   testpilot plan --flag checkout_cta_test --control orange \
 *       --variant green=green:50 --event purchase_completed \
 *       --metric-name "Purchase completed" --direction up \
 *       --name "Green CTA" --hypothesis "A greener CTA lifts purchases by 10%."
 *   testpilot apply <planId> --token <approvalToken>
 *   testpilot start <planId> --token <approvalToken>
 *   testpilot traffic <planId> --token <approvalToken> --count 500
 *   testpilot results <planId>
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Command } from "commander";
import { Engine, SNIPPET_LANGUAGES, generateSnippet, type PlanInput } from "@testpilot/core";

const engine = new Engine(process.env.TESTPILOT_STATE_DIR ?? join(process.cwd(), ".testpilot"));
await engine.init();

const program = new Command();
program.name("testpilot").description("From hypothesis to winner, in one prompt.").version("0.1.0");

function print(data: unknown): void {
  console.log(typeof data === "string" ? data : JSON.stringify(data, null, 2));
}

function planInputFromOpts(opts: Record<string, any>): PlanInput {
  if (opts.file) return JSON.parse(readFileSync(opts.file, "utf8")) as PlanInput;

  const variants = (opts.variant as string[] | undefined ?? []).map((raw: string) => {
    // format: key=value:allocation   e.g.  green=green:50
    const eq = raw.indexOf("=");
    const colon = raw.lastIndexOf(":");
    if (eq < 0 || colon < eq) {
      throw new Error(`--variant must look like key=value:allocation (got "${raw}")`);
    }
    return {
      key: raw.slice(0, eq),
      value: raw.slice(eq + 1, colon),
      allocation: Number(raw.slice(colon + 1)),
    };
  });

  return {
    flag: {
      name: opts.flag,
      controlValue: opts.control,
      variants,
    },
    metric: {
      name: opts.metricName,
      event: opts.event,
      direction: opts.direction,
    },
    experiment: {
      name: opts.name,
      hypothesis: opts.hypothesis,
      rolloutPercentage: opts.rollout ? Number(opts.rollout) : 100,
    },
  };
}

program
  .command("status")
  .description("Connection, config and known plans")
  .action(() => {
    print({
      connection: engine.status(),
      config: engine.configSummary(),
      plans: engine.listPlans().map((p) => ({ id: p.id, name: p.input.experiment.name, status: p.status })),
    });
  });

program
  .command("connect")
  .description("Connect to a real Flagsmith instance")
  .requiredOption("--url <url>", "Management API base URL")
  .requiredOption("--token <token>", "Organisation API token")
  .requiredOption("--env <key>", "Environment key")
  .action(async (opts) => {
    const info = await engine.connect({
      mode: "real",
      baseUrl: opts.url,
      apiToken: opts.token,
      environmentKey: opts.env,
    });
    print(info);
  });

program
  .command("demo")
  .description("Switch back to the built-in simulator")
  .action(async () => {
    print(await engine.connect({ mode: "demo" }));
  });

program
  .command("plan")
  .description("Create an experiment plan (nothing is changed yet)")
  .option("--file <path>", "JSON file holding the whole plan input")
  .option("--flag <name>", "Flag name (snake_case)")
  .option("--control <value>", "Control value")
  .option("-v, --variant <kv>", "key=value:allocation (repeatable)", collect, [])
  .option("--event <name>", "Case-sensitive conversion event")
  .option("--metric-name <name>", "Metric display name")
  .option("-d, --direction <dir>", "up | down")
  .option("--name <name>", "Experiment name")
  .option("--hypothesis <text>", "Hypothesis")
  .option("--rollout <pct>", "Rollout percentage")
  .action(async (opts) => {
    const plan = await engine.createPlan(planInputFromOpts(opts));
    print({
      planId: plan.id,
      approvalToken: plan.approvalToken,
      status: plan.status,
      steps: plan.steps.map((s) => `${s.method} ${s.path}  -  ${s.title}`),
      next: `testpilot apply ${plan.id} --token ${plan.approvalToken}`,
    });
  });

program
  .command("apply <planId>")
  .description("Approve (with token) and create everything in Flagsmith")
  .requiredOption("--token <token>", "Approval token from plan")
  .action(async (planId, opts) => {
    await engine.approvePlan(planId, opts.token);
    const plan = await engine.applyPlan(planId, opts.token);
    print({ planId: plan.id, status: plan.status, resources: plan.resources });
  });

program
  .command("start <planId>")
  .description("Start the experiment")
  .requiredOption("--token <token>", "Approval token")
  .action(async (planId, opts) => {
    const plan = await engine.startExperiment(planId, opts.token);
    print({ planId: plan.id, status: plan.status });
  });

program
  .command("traffic <planId>")
  .description("Send simulated users")
  .requiredOption("--token <token>", "Approval token")
  .option("--count <n>", "How many users", "500")
  .option("--rate <r>", "Conversion probability", "0.05")
  .action(async (planId, opts) => {
    const result = await engine.sendTraffic(planId, opts.token, Number(opts.count), Number(opts.rate));
    print(result);
  });

program
  .command("results <planId>")
  .description("Read results and the verdict")
  .option("--refresh", "Refresh from the warehouse first")
  .action(async (planId, opts) => {
    if (opts.refresh) await engine.refreshResults(planId);
    print(await engine.getResults(planId));
  });

program
  .command("snippet <planId>")
  .description("Print instrumentation code for the app under test")
  .option("--lang <language>", `One of: ${SNIPPET_LANGUAGES.map((l) => l.language).join(", ")}`, "javascript")
  .action((planId, opts) => {
    const plan = engine.getPlan(planId);
    const snippet = generateSnippet(opts.lang as any, {
      flagName: plan.input.flag.name,
      eventName: plan.input.metric.event,
      controlValue: plan.input.flag.controlValue,
      variantValues: plan.input.flag.variants.map((v) => v.value),
      environmentKey: engine.status().info?.environmentKey,
    });
    console.log(`# ${snippet.filename}   (${snippet.install})`);
    console.log(snippet.code);
  });

program
  .command("experiments")
  .description("List experiments in the connected environment")
  .action(async () => print(await engine.listExperiments()));

function collect(value: string, prev: string[]): string[] {
  return [...prev, value];
}

program.parseAsync(process.argv).catch((err) => {
  console.error(`\n✖ ${err.message}\n`);
  process.exit(1);
});
