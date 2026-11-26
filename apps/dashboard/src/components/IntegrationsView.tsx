import React, { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  Bot,
  Check,
  ChevronRight,
  Clipboard,
  Code2,
  Terminal,
  Webhook,
} from "lucide-react";
import { api } from "../api";
import { useStore } from "../store";
import type { Snippet } from "../types";
import { Button, Chip, EmptyState, Kicker, Spinner, cx, inputCls } from "./ui";

const MCP_TOOLS = [
  "testpilot_status",
  "connect_flagsmith",
  "propose_experiment",
  "approve_and_apply",
  "start_experiment",
  "send_test_traffic",
  "get_experiment_results",
  "generate_sdk_snippets",
  "list_experiments",
];

/* ------------------------------------------------------------------ */
/* Integrations view                                                   */
/* ------------------------------------------------------------------ */

export function IntegrationsView() {
  const { plans, activePlan, status } = useStore();
  const snippetPlan = activePlan ?? plans.find((p) => p.status !== "rejected") ?? null;

  return (
    <div className="space-y-6">
      <div>
        <Kicker>vibe-coding setup</Kicker>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">Integrations</h1>
        <p className="mt-1 max-w-2xl text-[13.5px] leading-relaxed text-mist">
          TestPilot speaks three ways: an MCP server for your coding agent, a CLI for your terminal,
          and ready-to-paste SDK code for the app under test.
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        {/* MCP */}
        <section className="glass overflow-hidden rounded-2xl">
          <header className="flex items-center justify-between border-b border-white/[0.08] px-5 py-4">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet/15 text-violet">
                <Bot size={15} />
              </span>
              <div>
                <div className="text-sm font-semibold">MCP server</div>
                <div className="font-mono text-[10.5px] text-mist">for Claude, Cursor, Codex…</div>
              </div>
            </div>
            <Chip tone="violet">9 tools</Chip>
          </header>

          <div className="space-y-4 p-5">
            <div>
              <div className="mb-1.5 font-mono text-[10.5px] uppercase tracking-widest text-mist">
                add to your agent
              </div>
              <CopyLine code="claude mcp add testpilot -- npx tsx packages/mcp-server/src/index.ts" />
            </div>

            <div>
              <div className="mb-1.5 font-mono text-[10.5px] uppercase tracking-widest text-mist">
                or point it at a real Flagsmith
              </div>
              <CopyLine code="TESTPILOT_FLAGSMITH_URL=https://api.flagsmith.com TESTPILOT_FLAGSMITH_TOKEN=ser.xxx TESTPILOT_FLAGSMITH_ENV=d34f... claude mcp add testpilot -- npx tsx packages/mcp-server/src/index.ts" />
            </div>

            <div>
              <div className="mb-1.5 font-mono text-[10.5px] uppercase tracking-widest text-mist">
                the lifecycle it exposes
              </div>
              <div className="flex flex-wrap gap-1.5">
                {MCP_TOOLS.map((t, i) => (
                  <span
                    key={t}
                    className={cx(
                      "rounded-lg border px-2 py-1 font-mono text-[10.5px]",
                      i >= 2 && i <= 5
                        ? "border-signal/35 bg-signal/[0.07] text-signal"
                        : "border-white/10 text-mist",
                    )}
                  >
                    {t}
                  </span>
                ))}
              </div>
              <p className="mt-2.5 text-[12px] leading-relaxed text-mist">
                <span className="text-signal">propose_experiment</span> issues an approval token;
                every mutating tool refuses to run without it. The agent literally cannot change
                Flagsmith until a human says yes.
              </p>
            </div>
          </div>
        </section>

        {/* CLI */}
        <section className="glass overflow-hidden rounded-2xl">
          <header className="flex items-center justify-between border-b border-white/[0.08] px-5 py-4">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-signal/15 text-signal">
                <Terminal size={15} />
              </span>
              <div>
                <div className="text-sm font-semibold">CLI</div>
                <div className="font-mono text-[10.5px] text-mist">the same lifecycle, in a shell</div>
              </div>
            </div>
            <Chip tone="signal">npm run cli</Chip>
          </header>

          <div className="space-y-3 p-5">
            <CliBlock
              lines={[
                { cmd: "npm run cli -- status" },
                { cmd: "npm run cli -- plan --flag checkout_cta_test --control orange \\",
                  out: "    --variant green=green:50 --event purchase_completed \\" },
                { cmd: "    --metric-name \"Purchase completed\" --direction up \\", out: "" },
                { cmd: "    --name \"Green CTA\" --hypothesis \"A greener CTA lifts purchases 10%+.\"",
                  out: "→ plan_9f3c… approval token issued (nothing created yet)" },
                { cmd: "npm run cli -- apply plan_9f3c --token <approvalToken>",
                  out: "→ flag #4211 · metric #87 · experiment #553 created" },
                { cmd: "npm run cli -- start plan_9f3c --token <approvalToken>" },
                { cmd: "npm run cli -- traffic plan_9f3c --token <approvalToken> --count 500",
                  out: "→ 500 exposures · 27 conversions" },
                { cmd: "npm run cli -- results plan_9f3c", out: "→ verdict + chance-to-be-best JSON" },
              ]}
            />
            <p className="text-[12px] leading-relaxed text-mist">
              Same engine as the MCP server and this dashboard - state lives in{" "}
              <code className="font-mono text-white/70">.testpilot/state.json</code>, so all three
              surfaces see the same plans.
            </p>
          </div>
        </section>
      </div>

      {/* SDK snippets */}
      {snippetPlan ? (
        <SnippetPanel planId={snippetPlan.id} />
      ) : (
        <EmptyState
          title="No plan to instrument yet"
          body="Generate a plan first and TestPilot will produce copy-paste SDK code wired to that plan's exact flag and event names."
        />
      )}

      {/* quick reference */}
      <section className="glass rounded-2xl p-5">
        <div className="mb-3 flex items-center gap-2">
          <Webhook size={15} className="text-amber" />
          <h3 className="text-sm font-semibold">What the SDK code must do</h3>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ["1 · identify", "Same user id for flags AND events, or conversions never join to exposures."],
            ["2 · exposure", "getExperimentFlag / useExperiment records who saw which variation."],
            ["3 · conversion", "trackEvent with the exact event name from your metric - case-sensitive."],
            ["4 · flush", "flushEvents before unload/exit, or the last conversions are lost."],
          ].map(([t, d]) => (
            <div key={t} className="rounded-xl border border-white/[0.09] bg-white/[0.03] p-3.5">
              <div className="font-mono text-[10.5px] uppercase tracking-widest text-signal">{t}</div>
              <div className="mt-1.5 text-[12px] leading-relaxed text-mist">{d}</div>
            </div>
          ))}
        </div>
        <div className="mt-3 text-[11.5px] text-mist">
          {status?.mode === "real"
            ? `Environment key wired in: ${status.info?.environmentKey?.slice(0, 10)}…`
            : "Simulator mode: snippets use a placeholder environment key until you connect Flagsmith."}
        </div>
      </section>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Snippet panel                                                       */
/* ------------------------------------------------------------------ */

function SnippetPanel({ planId }: { planId: string }) {
  const [snippets, setSnippets] = useState<Snippet[] | null>(null);
  const [active, setActive] = useState(0);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setSnippets(null);
    setError(null);
    api
      .snippets(planId)
      .then((r) => {
        if (!cancelled) {
          setSnippets(r.snippets);
          setActive(0);
        }
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message);
      });
    return () => {
      cancelled = true;
    };
  }, [planId]);

  const snippet = snippets?.[active] ?? null;

  const copy = async () => {
    if (!snippet) return;
    try {
      await navigator.clipboard.writeText(snippet.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setError("Clipboard blocked by the browser - select the code manually.");
    }
  };

  return (
    <section className="glass overflow-hidden rounded-2xl">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] px-5 py-4">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-signal/15 text-signal">
            <Code2 size={15} />
          </span>
          <div>
            <div className="text-sm font-semibold">Instrument your app</div>
            <div className="font-mono text-[10.5px] text-mist">
              plan {planId} · flag & event names baked in
            </div>
          </div>
        </div>
        {snippet && (
          <Button variant={copied ? "primary" : "ghost"} onClick={() => void copy()}>
            {copied ? <Check size={14} /> : <Clipboard size={14} />}
            {copied ? "Copied" : "Copy code"}
          </Button>
        )}
      </header>

      {error && <div className="px-5 py-3 text-[12.5px] text-coral">{error}</div>}

      {!snippets && !error && (
        <div className="px-5 py-6">
          <Spinner label="Generating instrumentation code…" />
        </div>
      )}

      {snippet && (
        <>
          <div className="flex flex-wrap items-center gap-1.5 border-b border-white/[0.07] px-5 py-3">
            {snippets!.map((s, i) => (
              <button
                key={s.language}
                onClick={() => setActive(i)}
                className={cx(
                  "rounded-lg px-3 py-1.5 text-[12px] font-medium transition-all",
                  i === active
                    ? "bg-signal/12 text-signal shadow-[inset_0_0_0_1px_rgba(53,240,138,0.35)]"
                    : "text-mist hover:bg-white/[0.06] hover:text-white/85",
                )}
              >
                {s.label}
              </button>
            ))}
            <span className="ml-auto font-mono text-[10.5px] text-mist">{snippet.filename}</span>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-b border-white/[0.07] bg-black/25 px-5 py-2.5">
            <span className="font-mono text-[10.5px] uppercase tracking-widest text-mist">install</span>
            <code className="codeblock rounded bg-white/[0.05] px-2 py-1 text-signal">
              {snippet.install}
            </code>
          </div>

          <motion.pre
            key={snippet.language}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="codeblock max-h-[460px] overflow-auto bg-black/45 px-5 py-4"
          >
            <code>{highlight(snippet.code)}</code>
          </motion.pre>
        </>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Tiny syntax highlighter (strings, comments, keywords, numbers)      */
/* ------------------------------------------------------------------ */

const TOKEN_RE =
  /(\/\/[^\n]*|#[^\n]*|\/\*[\s\S]*?\*\/|"""[\s\S]*?""")|('(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")|\b(const|let|var|function|return|await|async|import|from|export|def|class|new|if|else|for|while|package|type|func|nil|true|false|null|None|True|False|self|this|enum|interface|struct|match|case|default)\b|\b(\d+(?:\.\d+)?)\b|([A-Za-z_$][\w$]*)(?=\()/g;

function highlight(code: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  TOKEN_RE.lastIndex = 0;
  while ((m = TOKEN_RE.exec(code)) !== null) {
    if (m.index > last) nodes.push(code.slice(last, m.index));
    const [full, comment, str, kw, num, fn] = m;
    let cls = "";
    if (comment) cls = "tok-com";
    else if (str) cls = "tok-str";
    else if (kw) cls = "tok-key";
    else if (num) cls = "tok-num";
    else if (fn) cls = "tok-fn";
    nodes.push(
      cls ? (
        <span key={i++} className={cls}>
          {full}
        </span>
      ) : (
        full
      ),
    );
    last = m.index + full.length;
  }
  if (last < code.length) nodes.push(code.slice(last));
  return nodes;
}

/* ------------------------------------------------------------------ */
/* small helpers                                                       */
/* ------------------------------------------------------------------ */

function CopyLine({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="group flex items-center gap-2 rounded-xl border border-white/[0.09] bg-black/40 px-3.5 py-2.5">
      <ChevronRight size={13} className="shrink-0 text-signal" />
      <code className="codeblock min-w-0 flex-1 overflow-x-auto whitespace-pre text-white/80">{code}</code>
      <button
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(code);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1500);
          } catch {
            /* ignore */
          }
        }}
        className="shrink-0 rounded-lg p-1.5 text-mist opacity-70 transition-all hover:bg-white/10 hover:text-white group-hover:opacity-100"
        title="Copy"
      >
        {copied ? <Check size={13} className="text-signal" /> : <Clipboard size={13} />}
      </button>
    </div>
  );
}

function CliBlock({ lines }: { lines: { cmd: string; out?: string }[] }) {
  return (
    <div className="codeblock space-y-1 overflow-x-auto rounded-xl border border-white/[0.09] bg-black/45 p-4">
      {lines.map((l, i) => (
        <div key={i}>
          <div className="whitespace-pre text-white/85">
            <span className="text-signal">$ </span>
            {l.cmd}
          </div>
          {l.out && <div className="whitespace-pre text-mist">{l.out}</div>}
        </div>
      ))}
    </div>
  );
}
