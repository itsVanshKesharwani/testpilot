import React, { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle, Sparkles, X, Zap } from "lucide-react";
import { useStore } from "./store";
import { Header, Footer } from "./components/Header";
import { BuildView } from "./components/BuildView";
import { ExperimentsView } from "./components/ExperimentsView";
import { ActivityView } from "./components/ActivityView";
import { IntegrationsView } from "./components/IntegrationsView";
import { Chip, StatusDot, cx } from "./components/ui";

export default function App() {
  const { view, error, clearError, toast, dismissToast, status, plans, refreshAll } = useStore();
  const [showHero, setShowHero] = useState(true);

  // Connection lost / API down banner retry.
  useEffect(() => {
    if (error && /cannot reach the testpilot api/i.test(error)) {
      const t = window.setTimeout(() => void refreshAll(), 6000);
      return () => window.clearTimeout(t);
    }
  }, [error, refreshAll]);

  return (
    <div className="relative min-h-screen">
      <div className="grid-bg pointer-events-none fixed inset-0 z-0" />

      <div className="relative z-10 flex min-h-screen flex-col">
        <Header />

        {/* connection banner */}
        <AnimatePresence>
          {error && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="overflow-hidden"
            >
              <div className="mx-auto flex max-w-6xl items-start gap-3 px-5 pt-4">
                <div className="flex flex-1 items-start gap-2.5 rounded-xl border border-coral/35 bg-coral/[0.09] px-4 py-3 text-[13px] leading-relaxed text-coral">
                  <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                  <span className="min-w-0 flex-1 break-words">{error}</span>
                  <button
                    onClick={clearError}
                    className="shrink-0 rounded-lg p-1 hover:bg-white/10"
                    title="Dismiss"
                  >
                    <X size={14} />
                  </button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <main className="mx-auto w-full max-w-6xl flex-1 px-5 pb-6 pt-7">
          {view === "build" && showHero && <Hero onDismiss={() => setShowHero(false)} plans={plans.length} />}

          <motion.div
            key={view}
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.24, ease: "easeOut" }}
          >
            {view === "build" && <BuildView />}
            {view === "experiments" && <ExperimentsView />}
            {view === "activity" && <ActivityView />}
            {view === "integrations" && <IntegrationsView />}
          </motion.div>
        </main>

        <Footer />
      </div>

      {/* toast */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 28, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.97 }}
            transition={{ type: "spring", stiffness: 420, damping: 32 }}
            className="glass-strong fixed bottom-6 left-1/2 z-50 flex max-w-[92vw] -translate-x-1/2 items-center gap-3 rounded-2xl px-5 py-3.5 shadow-[0_18px_50px_rgba(0,0,0,0.5)]"
          >
            <StatusDot tone="signal" pulse />
            <span className="text-[13.5px] text-white/90">{toast}</span>
            <button onClick={dismissToast} className="ml-1 rounded-lg p-1 text-mist hover:bg-white/10 hover:text-white">
              <X size={14} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ---------------- hero (dismissible) ---------------- */

function Hero({ onDismiss, plans }: { onDismiss: () => void; plans: number }) {
  const { status } = useStore();
  const mode = status?.mode ?? "demo";

  return (
    <motion.section
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, height: 0, marginBottom: 0 }}
      className="glass sweep relative mb-7 overflow-hidden rounded-3xl px-6 py-7 sm:px-8 sm:py-9"
    >
      <div className="flex flex-wrap items-start justify-between gap-5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <Chip tone="signal">
              <Zap size={11} /> Track 02 · AI Agents & Feature Flags
            </Chip>
            <Chip tone={mode === "demo" ? "amber" : "signal"}>
              {mode === "demo" ? "simulator mode" : "connected to Flagsmith"}
            </Chip>
            {plans > 0 && <Chip tone="violet">{plans} plan{plans > 1 ? "s" : ""}</Chip>}
          </div>

          <h1 className="mt-3.5 font-display text-3xl font-bold leading-[1.08] tracking-tight sm:text-[42px]">
            From hypothesis to winner,
            <br />
            <span className="text-gradient">in one prompt.</span>
          </h1>

          <p className="mt-3 max-w-2xl text-[14.5px] leading-relaxed text-mist">
            Your agent proposes the experiment. <strong className="text-white/85">You approve it.</strong>{" "}
            TestPilot creates the multivariate flag, variations, metric and experiment in Flagsmith,
            splits real traffic and reads back a Bayesian verdict - every step visible, every change
            gated by a human.
          </p>

          <div className="mt-5 flex flex-wrap gap-x-6 gap-y-2.5 font-mono text-[11.5px] text-mist">
            {[
              "MCP server · 9 tools",
              "CLI + REST API",
              "approval-token gate",
              "Bayesian verdict",
              "copy-paste SDK snippets",
            ].map((t) => (
              <span key={t} className="flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-signal" />
                {t}
              </span>
            ))}
          </div>
        </div>

        <div className="flex shrink-0 flex-col items-end gap-3">
          <button
            onClick={onDismiss}
            className="rounded-lg border border-white/10 px-2.5 py-1 text-[11px] text-mist transition-colors hover:border-white/25 hover:text-white"
          >
            hide
          </button>
          <motion.div
            className="hidden sm:block"
            animate={{ y: [0, -7, 0] }}
            transition={{ duration: 5, repeat: Infinity, ease: "easeInOut" }}
          >
            <span className="relative inline-flex h-11 w-[74px] items-center rounded-full bg-signal px-1.5 shadow-[0_0_44px_rgba(53,240,138,0.4)]">
              <motion.span
                layout
                transition={{ type: "spring", stiffness: 380, damping: 28 }}
                className="h-8 w-8 rounded-full bg-ink"
                style={{ marginLeft: 33 }}
              />
            </span>
          </motion.div>
        </div>
      </div>
    </motion.section>
  );
}
