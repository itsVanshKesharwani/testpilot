# TestPilot

**From hypothesis to winner, in one prompt.**

An MCP server + CLI + dashboard that runs the entire Flagsmith experiment lifecycle: plan → human approval → apply → start → simulated traffic → Bayesian verdict. Built for **Toggle Wars: The Flagsmith Experimentation Hackathon**, Track 02 (AI Agents and Feature Flags).

> The official docs warn: *"Don't use the Flagsmith MCP server: it can't start experiments."* TestPilot fills that gap — and adds a human approval gate that is enforced by the engine, not just the UI.

## Quick start (30 seconds)

```bash
npm install
npm run dev          # API on :8787, dashboard on http://localhost:5173
```

The dashboard boots into **simulator mode** — no Flagsmith account, warehouse or config needed. Open the URL, click through the four rounds, approve the plan, start the experiment, send 500 users and read the verdict.

For a single-command production-style run:

```bash
npm run build        # build dashboard into apps/dashboard/dist
npm run start        # API serves the dashboard on http://localhost:8787
```

## Verify it works

```bash
npx tsx scripts/smoke.ts       # engine lifecycle (demo simulator)
npm run start                  # in one terminal
npx tsx scripts/api-e2e.ts     # HTTP lifecycle + token checks
npx tsx scripts/visual-check.ts # real Chrome: full UI flow + screenshots
```

With the dev dashboard running (`npm run dev:dashboard`) you can also prove the
API-down experience:

```bash
# stop the API first, then:
npx tsx scripts/ui-connection-check.ts down     # actionable banner, no bare 500
npx tsx scripts/ui-connection-check.ts recover  # starts the API, expects self-heal
npx tsx scripts/ui-connection-check.ts up       # healthy, no stale banner
```

## Three ways to drive it

### 1. MCP server (your coding agent)

```bash
claude mcp add testpilot -- npx tsx packages/mcp-server/src/index.ts
```

Tools: `testpilot_status`, `connect_flagsmith`, `propose_experiment`, `approve_and_apply`, `start_experiment`, `send_test_traffic`, `get_experiment_results`, `generate_sdk_snippets`, `list_experiments`.

`propose_experiment` issues an **approval token**. Every mutating tool rejects calls without the matching token — an agent cannot change Flagsmith until a human has seen the plan and said yes.

Optional env auto-connect:

```bash
TESTPILOT_FLAGSMITH_URL=https://api.flagsmith.com \
TESTPILOT_FLAGSMITH_TOKEN=ser.xxx \
TESTPILOT_FLAGSMITH_ENV=d34f...9ab \
claude mcp add testpilot -- npx tsx packages/mcp-server/src/index.ts
```

### 2. CLI

```bash
npm run cli -- status
npm run cli -- plan --flag checkout_cta_test --control orange \
  --variant green=green:50 --event purchase_completed \
  --metric-name "Purchase completed" --direction up \
  --name "Green CTA" --hypothesis "A greener CTA lifts purchases by 10%+."
npm run cli -- apply <planId> --token <approvalToken>
npm run cli -- start <planId> --token <approvalToken>
npm run cli -- traffic <planId> --token <approvalToken> --count 500
npm run cli -- results <planId>
npm run cli -- snippet <planId> --lang python
```

### 3. Dashboard

Four guided rounds mirror the hackathon brief: **Create a flag → Pick a metric → Split the traffic → Review & ship**. Every API call is shown for review before approval; results include chance-to-be-best bars, variant scorecards and Bayesian posterior density curves.

## Real Flagsmith mode

Use the connection chip in the header (or `connect_flagsmith` / `npm run cli -- connect`). You need:

- **Management API base** — `https://api.flagsmith.com` (Cloud) or `http://localhost:8000` (Docker)
- **Organisation API token** — Organisation → Settings → API tokens
- **Environment key** — the public key your SDK uses

The token is stored server-side in `.testpilot/state.json` (gitignored). It is never returned to the browser and never logged. A warehouse must be connected on the environment for experiment events to count.

What TestPilot creates, in order (verified against Flagsmith's own API source):

1. `POST /api/v1/projects/{id}/features/` — MULTIVARIATE flag, control = flag's own value
2. `POST /api/v1/projects/{id}/features/{fid}/mv-options/` — keyed variations (`type: "unicode"`)
3. `POST /api/v1/environments/{key}/experiment-metrics/` — event metric
4. `POST /api/v1/environments/{key}/experiments/` — experiment draft (not started)
5. `POST /api/v1/environments/{key}/experiments/{id}/start/` — locks the flag and goes live

Traffic simulation uses the official `@flagsmith/nodejs` SDK: `getExperimentFlag` per identity (exposure), `trackEvent` for conversions, `flushEvents` before exit.

## Demo storefront (optional)

```bash
FLAGSMITH_ENVIRONMENT_KEY=d34f...9ab npm run demo   # http://localhost:3000
```

A tiny storefront that renders the CTA from the live flag and records conversions into the same experiment. Without a key it runs an offline stub so the page still works.

## Architecture

```
packages/core/      planner, validation, approval tokens, engine, persistence,
                    demo simulator, real Management API client, Bayesian verdict,
                    SDK snippet generator (JS / React / Python / Node / Go)
packages/mcp-server/ 9 MCP tools over stdio
packages/cli/       commander CLI over the same engine
apps/api/           Hono REST API (:8787), serves built dashboard
apps/dashboard/     React 18 + Vite + Tailwind v4 + framer-motion + lucide
apps/demo-app/      Flagsmith-powered storefront for real-mode demos
scripts/            smoke, api-e2e, visual-check (Chrome via playwright-core)
```

State is shared: MCP, CLI, API and dashboard all read and write `.testpilot/state.json` through the same engine, so approvals and results are consistent across surfaces.

## Notes

- Node 24+, npm 11+.
- State lives in `.testpilot/state.json` at the **workspace root** no matter
  whether you start it through the API, the CLI or the MCP server (the engine
  resolves the folder itself, so every surface shares one state file). The
  folder is gitignored, so a real Flagsmith token stored there can never be
  committed.
- Verdict: Beta(1+conversions, 1+exposures−conversions) posterior, 4,000 Monte-Carlo draws, seeded for reproducible demos. `P(best)` sums to 1; ≥95% triggers a ship recommendation.
- Flagsmith experimentation is beta; results payload shapes vary, so `normalizeResults` defensively walks the response and falls back to its own Bayesian computation.
- Flagsmith docs: [Experimentation](https://docs.flagsmith.com/experimentation), [MCP server](https://docs.flagsmith.com/integrating-with-flagsmith/mcp-server).

⭐ Bonus: star [Flagsmith on GitHub](https://github.com/Flagsmith/flagsmith) — one random stater wins AirPods.
