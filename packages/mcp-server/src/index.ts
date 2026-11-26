#!/usr/bin/env node
/**
 * TestPilot MCP server - run Flagsmith experiments from any coding agent.
 *
 *   claude mcp add testpilot -- npx tsx packages/mcp-server/src/index.ts
 *
 * Tools walk through the lifecycle the hackathon describes:
 *   propose -> (human approves) -> apply -> start -> traffic -> results
 *
 * The approval token is the contract: propose_experiment hands one out,
 * and every mutating tool refuses to run without it. An agent cannot
 * change Flagsmith unless a human has seen the plan.
 *
 * NOTE: stdout carries MCP frames only - all logging goes to stderr.
 */
import { join } from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import {
  Engine,
  SNIPPET_LANGUAGES,
  TestPilotError,
  generateSnippet,
  type PlanInput,
  type SnippetLanguage,
} from "@testpilot/core";

const stateDir = process.env.TESTPILOT_STATE_DIR ?? join(process.cwd(), ".testpilot");
const engine = new Engine(stateDir);

const variantSchema = z.object({
  key: z
    .string()
    .describe('Exposure label that attributes results, e.g. "green". Never "control" - that is reserved.'),
  value: z.string().describe('The value the flag returns for this variation, e.g. "green".'),
  allocation: z
    .number()
    .min(1)
    .max(99)
    .describe("Percentage of identities inside the rollout that see this variation. Must leave room for control."),
});

const planInputSchema = z.object({
  flag: z.object({
    name: z
      .string()
      .describe("snake_case flag name, e.g. checkout_cta_test. Must not already exist in the project."),
    controlValue: z.string().describe('What control users see, e.g. "orange".'),
    description: z.string().optional(),
    variants: z.array(variantSchema).min(1).describe("Variations to test against control."),
  }),
  metric: z.object({
    name: z.string().describe("Human name, e.g. Purchase completed."),
    event: z
      .string()
      .describe("Case-sensitive event name the app will send, e.g. purchase_completed."),
    direction: z.enum(["up", "down"]).describe("Does success mean this metric goes up or down?"),
    description: z.string().optional(),
  }),
  experiment: z.object({
    name: z.string().describe("Name shown in the Flagsmith dashboard."),
    hypothesis: z
      .string()
      .describe("What change, on which metric, by how much - e.g. 'A clearer CTA will lift purchases by at least 10%.'"),
    rolloutPercentage: z
      .number()
      .min(1)
      .max(100)
      .describe("Share of identities that enter the experiment at all (100 = everyone)."),
  }),
});

const server = new McpServer({ name: "testpilot", version: "0.1.0" });

function ok(payload: unknown): { content: { type: "text"; text: string }[] } {
  const text = typeof payload === "string" ? payload : JSON.stringify(payload, null, 2);
  return { content: [{ type: "text", text }] };
}

function fail(err: unknown): { content: { type: "text"; text: string }[]; isError: true } {
  const message = err instanceof TestPilotError ? err.message : (err as Error)?.message ?? String(err);
  return { content: [{ type: "text", text: `Error: ${message}` }], isError: true };
}

server.registerTool(
  "testpilot_status",
  {
    title: "TestPilot status",
    description:
      "Show whether TestPilot is connected to Flagsmith (or the built-in simulator), which plans exist and their state.",
  },
  async () => {
    try {
      return ok({
        connection: engine.status(),
        config: engine.configSummary(),
        plans: engine.listPlans().map((p) => ({
          id: p.id,
          name: p.input.experiment.name,
          status: p.status,
          experimentId: p.resources?.experimentId,
        })),
        recentActivity: engine.activity().slice(0, 10),
      });
    } catch (err) {
      return fail(err);
    }
  },
);

server.registerTool(
  "connect_flagsmith",
  {
    title: "Connect to Flagsmith",
    description:
      "Point TestPilot at a Flagsmith instance: Management API URL, Organisation API token and the environment key. " +
      "Skip this if TESTPILOT_FLAGSMITH_URL / TESTPILOT_FLAGSMITH_TOKEN / TESTPILOT_FLAGSMITH_ENV are already set. " +
      "Without it, TestPilot uses the built-in simulator (nothing touches a real Flagsmith).",
    inputSchema: {
      baseUrl: z.string().describe("Management API base, e.g. https://api.flagsmith.com or http://localhost:8000"),
      apiToken: z.string().describe("Organisation API token (kept server-side, never returned to the client)."),
      environmentKey: z.string().describe("Public environment key - the one your SDK uses."),
    },
  },
  async ({ baseUrl, apiToken, environmentKey }) => {
    try {
      const info = await engine.connect({ mode: "real", baseUrl, apiToken, environmentKey });
      return ok({ connected: true, info, note: "Warehouse must be connected for experiment events to count." });
    } catch (err) {
      return fail(err);
    }
  },
);

server.registerTool(
  "propose_experiment",
  {
    title: "Propose an experiment",
    description:
      "Build a complete experiment plan (flag + keyed variations + metric + experiment) and show exactly what " +
      "TestPilot will create in Flagsmith. NOTHING is changed yet. Show this plan to the user and wait for their " +
      "explicit approval before calling approve_and_apply with the returned approvalToken.",
    inputSchema: { input: planInputSchema },
  },
  async ({ input }) => {
    try {
      const plan = await engine.createPlan(input as PlanInput);
      return ok({
        approvalToken: plan.approvalToken,
        planId: plan.id,
        mode: plan.mode,
        steps: plan.steps.map((s) => ({ step: s.title, detail: s.detail, call: `${s.method} ${s.path}` })),
        reminder:
          "Show these steps to the user and WAIT. Only call approve_and_apply after the user explicitly approves.",
      });
    } catch (err) {
      return fail(err);
    }
  },
);

server.registerTool(
  "approve_and_apply",
  {
    title: "Approve and apply a plan",
    description:
      "Create the flag, variations, metric and experiment draft in Flagsmith. Call this ONLY after the user has " +
      "explicitly approved the plan from propose_experiment, passing the same approvalToken.",
    inputSchema: {
      planId: z.string().describe("Plan id from propose_experiment."),
      approvalToken: z.string().describe("Token from propose_experiment - proof a human saw the plan."),
    },
  },
  async ({ planId, approvalToken }) => {
    try {
      await engine.approvePlan(planId, approvalToken);
      const plan = await engine.applyPlan(planId, approvalToken);
      return ok({
        applied: true,
        planId: plan.id,
        status: plan.status,
        resources: plan.resources,
        next: "Call start_experiment when you are ready to begin collecting exposures.",
      });
    } catch (err) {
      return fail(err);
    }
  },
);

server.registerTool(
  "start_experiment",
  {
    title: "Start the experiment",
    description:
      "Start a created experiment: locks the flag, turns on the rollout and begins recording exposures.",
    inputSchema: {
      planId: z.string(),
      approvalToken: z.string(),
    },
  },
  async ({ planId, approvalToken }) => {
    try {
      const plan = await engine.startExperiment(planId, approvalToken);
      return ok({
        started: true,
        planId: plan.id,
        status: plan.status,
        experimentId: plan.resources?.experimentId,
        next: "Send test traffic with send_test_traffic, then read get_experiment_results.",
      });
    } catch (err) {
      return fail(err);
    }
  },
);

server.registerTool(
  "send_test_traffic",
  {
    title: "Send test traffic",
    description:
      "Simulate users against the running experiment so results appear within minutes: each identity gets its own " +
      "id, records an exposure through the experiment flag, and converts at the given rate. In simulator mode the " +
      "traffic is generated locally; in real mode it goes through the official Flagsmith Node SDK.",
    inputSchema: {
      planId: z.string(),
      approvalToken: z.string(),
      count: z.number().min(1).max(20000).describe("How many simulated users to send (500 is a good demo)."),
      conversionRate: z
        .number()
        .min(0)
        .max(1)
        .optional()
        .describe("Probability each simulated user converts (default 0.05)."),
    },
  },
  async ({ planId, approvalToken, count, conversionRate }) => {
    try {
      const result = await engine.sendTraffic(planId, approvalToken, count, conversionRate);
      return ok({ sent: result });
    } catch (err) {
      return fail(err);
    }
  },
);

server.registerTool(
  "get_experiment_results",
  {
    title: "Get experiment results",
    description:
      "Read current results: exposures, conversion rates, chance-to-be-best per variation, lift vs control and a " +
      "plain-English verdict with a ship/don't-ship recommendation.",
    inputSchema: {
      planId: z.string(),
      refresh: z
        .boolean()
        .optional()
        .describe("Also refresh from the warehouse first (Flagsmith allows this once every 5 minutes)."),
    },
  },
  async ({ planId, refresh }) => {
    try {
      if (refresh) await engine.refreshResults(planId);
      const results = await engine.getResults(planId);
      const plan = engine.getPlan(planId);
      return ok({
        planId,
        status: plan.status,
        traffic: engine.trafficFor(plan.resources?.experimentId ?? 0),
        results,
      });
    } catch (err) {
      return fail(err);
    }
  },
);

server.registerTool(
  "generate_sdk_snippets",
  {
    title: "Generate SDK snippets",
    description:
      "Get copy-paste instrumentation code (identify, exposure, conversion, flush) for the app under test, using " +
      "this plan's flag and event names so they can never drift from the metric.",
    inputSchema: {
      planId: z.string().describe("Plan to generate code for."),
      language: z
        .enum(SNIPPET_LANGUAGES.map((l) => l.language) as [SnippetLanguage, ...SnippetLanguage[]])
        .describe("Target language."),
    },
  },
  async ({ planId, language }) => {
    try {
      const plan = engine.getPlan(planId);
      const snippet = generateSnippet(language, {
        flagName: plan.input.flag.name,
        eventName: plan.input.metric.event,
        controlValue: plan.input.flag.controlValue,
        variantValues: plan.input.flag.variants.map((v) => v.value),
        environmentKey: engine.status().info?.environmentKey,
      });
      return ok(snippet);
    } catch (err) {
      return fail(err);
    }
  },
);

server.registerTool(
  "list_experiments",
  {
    title: "List experiments",
    description: "List every experiment in the connected environment, with status and hypothesis.",
  },
  async () => {
    try {
      return ok(await engine.listExperiments());
    } catch (err) {
      return fail(err);
    }
  },
);

async function main(): Promise<void> {
  await engine.init();

  // Optional auto-connect for agents that prefer env vars to a tool call.
  const baseUrl = process.env.TESTPILOT_FLAGSMITH_URL;
  const apiToken = process.env.TESTPILOT_FLAGSMITH_TOKEN;
  const environmentKey = process.env.TESTPILOT_FLAGSMITH_ENV;
  if (baseUrl && apiToken && environmentKey) {
    try {
      await engine.connect({ mode: "real", baseUrl, apiToken, environmentKey });
      console.error("[testpilot] connected to Flagsmith from environment variables");
    } catch (err) {
      console.error(`[testpilot] env-var connect failed: ${(err as Error).message}`);
    }
  } else {
    console.error("[testpilot] running against the built-in simulator (set TESTPILOT_FLAGSMITH_* to go real)");
  }

  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("[testpilot] MCP server ready on stdio");
}

main().catch((err) => {
  console.error("[testpilot] fatal:", err);
  process.exit(1);
});
